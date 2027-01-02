import React, { useEffect, useMemo, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AdminApi, AdminCount, AdminFeature, AdminFreeAccess, AdminGuideOverview, AdminMe, AdminMember, AdminMemberMatching, AdminRole, ApiError, ClientErrorItem, ClientErrorSource, RecMetrics, errorMessage } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useLive } from '../../context/LiveContext';
import { useLoad } from '../../hooks/useAsync';
import { useLayout } from '../../hooks/useLayout';
import { colors, fonts, radius, space } from '../../theme';
import {
  Button, ButtonRow, Card, CheckRow, Chip, ConfirmDialog, EmptyState, ErrorState, FilterPills, Group, IconName, InfoNote, KeyValue,
  ListRow, Loading, PasswordField, Screen, Sheet, StatePill, TextField, Toggle, Txt, useToast,
} from '../../ui';
import { dayInWords, formatDate, timeAgo } from '../../utils/format';
import { intentLabel } from '../../content/forms';
import { CAREER_STAGES } from '../../content/career';
import { Appeals, CasualRestrictSheet, MemberSafety, Photos, Reports, Signals, SuspendSheet } from './Safety';
import { MembershipAdmin } from './Membership';
import { MailAdmin } from './Mail';
import { HandlesAdmin } from './Handles';
import { FreeAccessAdmin } from './FreeAccess';
import { IntelligenceAdmin } from './Intelligence';
import { DiscoveryAdmin } from './Discovery';
import { WorkAdmin } from './Work';
import { MatchmakingAdmin } from './Matchmaking';
import { UtsavAdmin } from './Utsav';
import { HeritageAdmin } from './Heritage';
import { ActivityAdmin } from './Activity';
import { CasesAdmin } from './Cases';

type Section = 'overview' | 'analytics' | 'verifications' | 'reports' | 'appeals' | 'photos' | 'signals' | 'cases' | 'support' | 'mail' | 'members' | 'activity' | 'membership' | 'freeaccess' | 'matchmaking' | 'utsav' | 'heritage' | 'handles' | 'roles' | 'features' | 'recommendations' | 'guide' | 'intelligence' | 'discovery' | 'work' | 'audit' | 'health';
const SECTIONS: { key: Section; label: string; icon: IconName; perms: string[] }[] = [
  { key: 'overview', label: 'Overview', icon: 'grid-outline', perms: ['overview.view'] },
  { key: 'analytics', label: 'Analytics', icon: 'stats-chart-outline', perms: ['analytics.view'] },
  { key: 'verifications', label: 'Verifications', icon: 'shield-checkmark-outline', perms: ['verifications.review'] },
  { key: 'reports', label: 'Reports', icon: 'flag-outline', perms: ['reports.review'] },
  { key: 'appeals', label: 'Requests for review', icon: 'scale-outline', perms: ['reports.review', 'members.suspend'] },
  { key: 'photos', label: 'Profile photos', icon: 'images-outline', perms: ['reports.review'] },
  { key: 'signals', label: 'Chat safety signals', icon: 'chatbubbles-outline', perms: ['reports.review'] },
  { key: 'cases', label: 'Flags & cases', icon: 'shield-half-outline', perms: ['cases.view', 'activity.audit'] },
  { key: 'support', label: 'Support', icon: 'chatbubbles-outline', perms: ['tickets.handle'] },
  { key: 'mail', label: 'Mail', icon: 'mail-outline', perms: ['mail.use', 'mail.manage'] },
  { key: 'members', label: 'Members', icon: 'people-outline', perms: ['members.view'] },
  { key: 'activity', label: 'Member activity', icon: 'time-outline', perms: ['activity.view'] },
  { key: 'membership', label: 'Membership', icon: 'card-outline', perms: ['membership.manage'] },
  { key: 'freeaccess', label: 'Free access', icon: 'gift-outline', perms: ['membership.manage'] },
  { key: 'matchmaking', label: 'Matchmaking & membership', icon: 'people-circle-outline', perms: ['matchmaking.review', 'matchmaking.manage', 'matchmaking.introduce'] },
  { key: 'utsav', label: 'Events & competitions', icon: 'ribbon-outline', perms: ['utsav.view', 'utsav.manage', 'utsav.review', 'utsav.finance', 'utsav.approve'] },
  { key: 'heritage', label: 'Knowledge & traditions', icon: 'library-outline', perms: ['heritage.view', 'heritage.edit', 'heritage.review', 'heritage.approve'] },
  { key: 'handles', label: 'Pen handles', icon: 'at-outline', perms: ['handles.manage'] },
  { key: 'roles', label: 'Roles & access', icon: 'key-outline', perms: ['roles.manage'] },
  { key: 'features', label: 'Live features', icon: 'toggle-outline', perms: ['features.manage'] },
  { key: 'recommendations', label: 'Recommendations', icon: 'sparkles-outline', perms: ['recommendations.manage', 'analytics.view'] },
  { key: 'guide', label: 'Setu Guide', icon: 'chatbubble-ellipses-outline', perms: ['analytics.view'] },
  { key: 'intelligence', label: 'Intelligence', icon: 'bulb-outline', perms: ['analytics.view'] },
  { key: 'discovery', label: 'Global Discovery Intelligence', icon: 'globe-outline', perms: ['discovery.view', 'discovery.edit', 'discovery.review'] },
  { key: 'work', label: 'Teams and work', icon: 'git-network-outline', perms: ['ops.tasks', 'ops.manage'] },
  { key: 'audit', label: 'Audit log', icon: 'document-text-outline', perms: ['audit.view'] },
  { key: 'health', label: 'App health', icon: 'pulse-outline', perms: ['audit.view', 'analytics.view'] },
];

const STATUS_LABEL: Record<string, string> = { active: 'Active', suspended: 'Suspended', deactivated: 'Deactivated' };
const DETAIL_LABEL: Record<string, string> = {
  fullName: 'Full name', dateOfBirth: 'Date of birth', idLast4: 'Last 4 digits of ID', address: 'Address', organisation: 'Organisation', role: 'Role',
  maskedConfirmed: 'Member confirmed a masked copy', domain: 'Email domain', maskedEmail: 'Email (masked)', validUntil: 'Valid until', confirmedBy: 'Confirmed by',
};
const cap = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const roleName = (key: string) => key.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

/** Team console. What you see depends on your role's permissions; the server enforces the same rules. */
export default function Admin({ route, navigation }: any) {
  const { wide } = useLayout();
  const { refresh: refreshUser } = useAuth();
  const [me, setMe] = useState<AdminMe | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'claim' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const load = async () => {
    setState('loading');
    try { setMe(await AdminApi.me()); setState('ready'); } catch (e) {
      if (e instanceof ApiError && e.status === 404) setState('claim'); else { setError(errorMessage(e)); setState('error'); }
    }
  };
  useEffect(() => { load(); }, []);

  const allowed = useMemo(() => SECTIONS.filter((s) => me && s.perms.some((p) => me.permissions.includes(p))), [me]);
  const requested = allowed.find((s) => s.key === route.params?.section)?.key;
  const section: Section = requested || allowed[0]?.key || 'overview';
  const go = (s: Section) => navigation.setParams({ section: s });
  const can = (p: string) => !!me?.permissions.includes(p);
  // Back leads to the app; for a team account that has not made a dating profile, to making one.
  const home = (navigation.getState?.()?.routeNames as string[] | undefined)?.includes('Main') ? 'Main' : 'Onboarding';

  // Open queues next to their sections, refreshed when you move between sections.
  const [queues, setQueues] = useState<{ verifications: number; reports: number; reportsUrgent?: number; appeals?: number; photos?: number; signals?: number; tickets: number } | null>(null);
  const canOverview = can('overview.view');
  useEffect(() => {
    if (canOverview) AdminApi.overview().then((d) => setQueues(d.queues)).catch(() => {});
  }, [canOverview, section]);
  const pending = (s: Section) => {
    if (s === 'reports' && queues?.reportsUrgent) return `${queues.reportsUrgent} urgent · ${queues.reports} open`;
    if (s === 'photos') return queues?.photos ? `${queues.photos} waiting` : undefined;
    const n = s === 'verifications' ? queues?.verifications : s === 'reports' ? queues?.reports : s === 'appeals' ? queues?.appeals : s === 'signals' ? queues?.signals : s === 'support' ? queues?.tickets : 0;
    return n ? `${n} open` : undefined;
  };

  if (state === 'loading') return <Screen title="Team console" back={home}><Loading /></Screen>;
  if (state === 'error') return <Screen title="Team console" back={home}><ErrorState message={error} onRetry={load} /></Screen>;
  if (state === 'claim') return <Claim home={home} onDone={async () => { await refreshUser(); load(); }} />;

  const sectionList = (
    <Group>
      {allowed.map((s, i) => <ListRow key={s.key} icon={s.icon} title={s.label} value={pending(s.key)} selected={wide && s.key === section} onPress={() => go(s.key)} last={i === allowed.length - 1 && !can('hiring.admin')} />)}
      {can('hiring.admin') ? <ListRow icon="briefcase-outline" title="Hiring console" subtitle="Careers roles, applications and the hiring team" onPress={() => navigation.navigate('ConsoleHome')} last /> : null}
    </Group>
  );

  // Phones: the console opens on its section list, like Settings.
  if (!wide && !requested) {
    return (
      <Screen title="Team console" subtitle={`${me!.roleName} · ${me!.permissions.length} permissions`} back={home}>
        {sectionList}
      </Screen>
    );
  }

  const nav = wide ? (
    <View>
      <Txt variant="overline">Team console</Txt>
      <Txt variant="title" style={{ marginTop: 4 }}>{me!.roleName}</Txt>
      <Txt variant="caption" style={{ marginBottom: space.lg }}>{me!.permissions.length} permissions</Txt>
      {sectionList}
    </View>
  ) : undefined;

  const body = {
    overview: <Overview go={go} />,
    analytics: <Analytics />,
    verifications: <Verifications />,
    reports: <Reports canSuspend={can('members.suspend')} />,
    appeals: <Appeals canSuspend={can('members.suspend')} canReview={can('reports.review')} />,
    photos: <Photos />,
    signals: <Signals />,
    cases: <CasesAdmin key={route.params?.caseRef || 'queue'} perms={me!.permissions} isSuper={me!.role === 'super_admin'} initialRef={route.params?.caseRef} onOpenMember={can('activity.view') ? (id) => navigation.setParams({ section: 'activity', memberId: id, caseRef: undefined }) : undefined} />,
    support: <Support />,
    mail: <MailAdmin />,
    members: <Members canSuspend={can('members.suspend')} canRoles={can('members.roles')} canReview={can('reports.review')} onActivity={can('activity.view') ? (id) => navigation.setParams({ section: 'activity', memberId: id }) : undefined} />,
    activity: <ActivityAdmin key={route.params?.memberId || 'directory'} perms={me!.permissions} initialMember={route.params?.memberId} onOpenCase={can('cases.view') ? (ref) => navigation.setParams({ section: 'cases', caseRef: ref, memberId: undefined }) : undefined} />,
    membership: <MembershipAdmin canSearch={can('members.view')} />,
    freeaccess: <FreeAccessAdmin />,
    matchmaking: <MatchmakingAdmin canReview={can('matchmaking.review')} canManage={can('matchmaking.manage')} canIntroduce={can('matchmaking.introduce')} canSearch={can('members.view')} isSuper={me!.role === 'super_admin'} />,
    utsav: <UtsavAdmin />,
    heritage: <HeritageAdmin />,
    handles: <HandlesAdmin />,
    roles: <Roles />,
    features: <Features />,
    recommendations: <Recommendations canEdit={can('recommendations.manage')} />,
    guide: <GuideOverview />,
    intelligence: <IntelligenceAdmin />,
    discovery: <DiscoveryAdmin canEdit={can('discovery.edit')} canReview={can('discovery.review')} />,
    work: <WorkAdmin canManage={can('ops.manage')} canTasks={can('ops.tasks')} />,
    audit: <Audit />,
    health: <Health />,
  }[section];

  return (
    <Screen title={SECTIONS.find((s) => s.key === section)?.label || 'Team console'} subtitle={wide ? undefined : 'Team console'}
      back={wide ? home : undefined} onBack={wide ? undefined : () => navigation.setParams({ section: undefined })} sidebar={nav} maxWidth={980} scrollResetKey={section}>
      {body}
    </Screen>
  );
}

// ---------------- Claim ----------------

function Claim({ home, onDone }: { home: string; onDone: () => void }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const claim = async () => {
    setBusy(true); setError(null);
    try { await AdminApi.claim(key.trim()); onDone(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Screen title="Team console" subtitle="For the Sambandh team." back={home} maxWidth={560}>
      <Card>
        <Txt variant="section">Activate super admin access</Txt>
        <Txt variant="body" style={{ marginVertical: 8 }}>Enter the setup key (the ADMIN_API_KEY value in the Vercel project settings). The account you are signed in with becomes the super admin. You can then give team members their own roles, so the key does not need to be shared.</Txt>
        <PasswordField label="Setup key" value={key} onChangeText={setKey} placeholder="Paste the setup key" />
        {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginBottom: space.md }} /> : null}
        <Button title="Activate" onPress={claim} loading={busy} disabled={key.trim().length < 24} />
      </Card>
      <InfoNote icon="lock-closed" text="Attempts are rate limited and every activation is written to the audit log." style={{ marginTop: space.lg }} />
    </Screen>
  );
}

// ---------------- Overview ----------------

function Overview({ go }: { go: (s: Section) => void }) {
  const { data, error, loading, reload } = useLoad(() => AdminApi.overview());
  const { transport } = useLive();
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const m = data.members;
  const a = data.activity;
  const q = data.queues;
  return (
    <View style={{ gap: space.lg }}>
      <Card padded={false}>
        <QueueRow label="Verifications waiting" count={q.verifications} onPress={() => go('verifications')} />
        <QueueRow label="Urgent reports" count={q.reportsUrgent || 0} onPress={() => go('reports')} />
        <QueueRow label="Reports not yet closed" count={q.reports} onPress={() => go('reports')} />
        <QueueRow label="Requests for review" count={q.appeals || 0} onPress={() => go('appeals')} />
        <QueueRow label="Photos waiting for approval" count={q.photos || 0} onPress={() => go('photos')} />
        <QueueRow label="Chat safety signals" count={q.signals || 0} onPress={() => go('signals')} />
        <QueueRow label="Open support requests" count={q.tickets} onPress={() => go('support')} last />
      </Card>
      <View style={styles.cols}>
        <Card style={styles.col}>
          <Txt variant="section" style={{ marginBottom: 4 }}>Members</Txt>
          <KeyValue label="Total accounts" value={String(m.total)} />
          <KeyValue label="Active" value={String(m.active)} />
          <KeyValue label="Active today" value={String(m.activeToday)} />
          <KeyValue label="Joined this week" value={String(m.newThisWeek)} />
          <KeyValue label="Finished onboarding" value={String(m.onboarded)} />
          <KeyValue label="Identity verified" value={String(m.verified)} />
          <KeyValue label="Deactivated" value={String(m.deactivated)} />
          <KeyValue label="Suspended" value={String(m.suspended)} />
          <KeyValue label="Team members" value={String(m.staff)} last />
        </Card>
        <Card style={styles.col}>
          <Txt variant="section" style={{ marginBottom: 4 }}>Activity</Txt>
          <KeyValue label="Active connections" value={String(a.activeConnections)} />
          <KeyValue label="Pending requests" value={String(a.pendingRequests)} />
          <KeyValue label="Messages in 24 hours" value={String(a.messagesToday)} />
          <KeyValue label="Family members with access" value={String(a.familyMembers)} />
          <KeyValue label="Your live connection" value={transport === 'stream' ? 'Streaming' : transport === 'poll' ? 'Polling every 15 s' : 'Off'} last />
        </Card>
      </View>
    </View>
  );
}

function QueueRow({ label, count, onPress, last }: { label: string; count: number; onPress: () => void; last?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${count}`} style={({ hovered }: any) => [styles.queue, !last && styles.border, hovered && { backgroundColor: colors.bg }]}>
      <Text style={styles.queueLabel}>{label}</Text>
      <Text style={[styles.queueCount, count > 0 && { color: colors.primary }]}>{count}</Text>
      <Ionicons name="chevron-forward" size={18} color={colors.faint} />
    </Pressable>
  );
}

// ---------------- Analytics ----------------

function Analytics() {
  const [days, setDays] = useState<'7' | '14' | '30'>('14');
  const { data, error, loading, reload } = useLoad(() => AdminApi.analytics(Number(days)), [days]);
  return (
    <View style={{ gap: space.lg }}>
      <FilterPills value={days} onChange={setDays} options={[{ key: '7', label: '7 days' }, { key: '14', label: '14 days' }, { key: '30', label: '30 days' }]} />
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : data ? (
        <>
          <RecFunnel m={data.recommendations} />
          <Card padded={false}>
            <ScrollView horizontal contentContainerStyle={{ flexGrow: 1 }}>
              <View style={{ flexGrow: 1 }}>
                <View style={[styles.tr, styles.th]}>
                  {['Day', 'Sign-ups', 'Requests', 'Accepted', 'Messages', 'Impressions'].map((h, i) => <Text key={h} style={[styles.td, i === 0 && styles.tdDay, styles.thText]}>{h}</Text>)}
                </View>
                {[...data.rows].reverse().map((r) => (
                  <View key={r.day} style={styles.tr}>
                    <Text style={[styles.td, styles.tdDay]}>{formatDate(`${r.day}T12:00:00`)}</Text>
                    {[r.signups, r.requests, r.accepted, r.messages, r.impressions].map((n, i) => <Text key={i} style={styles.td}>{n}</Text>)}
                  </View>
                ))}
              </View>
            </ScrollView>
          </Card>
        </>
      ) : null}
    </View>
  );
}

function RecFunnel({ m }: { m: RecMetrics }) {
  const pct = (v: number | null) => (v === null ? '—' : `${v}%`);
  // Date and Friends separately: interest in Date, friend requests in Friends.
  const modes = (['date', 'friends'] as const).filter((k) => m.byMode?.[k]);
  const line = (c: Record<string, number>, sent: string) => `${c.impressions ?? 0} shown, ${c.views ?? 0} opened, ${c.interests ?? 0} ${sent}, ${c.skips ?? 0} skipped, ${c.accepted ?? 0} accepted`;
  return (
    <Card>
      <Txt variant="section">Recommendations, last {m.days} days</Txt>
      <KeyValue label="Profiles shown" value={String(m.counts.impressions)} />
      <KeyValue label="Profiles opened" value={`${m.counts.views} (${pct(m.rates.viewRate)} of shown)`} />
      <KeyValue label="Interest sent" value={`${m.counts.interests} (${pct(m.rates.interestRate)} of shown)`} />
      <KeyValue label="Skipped" value={`${m.counts.skips} (${pct(m.rates.skipRate)} of shown)`} />
      <KeyValue label="Requests accepted" value={`${m.counts.accepted} (${pct(m.rates.acceptanceRate)} of answered)`} last={!modes.length} />
      {modes.length ? <Text style={styles.label}>By mode</Text> : null}
      {modes.map((k, i) => <KeyValue key={k} label={k === 'date' ? 'Date' : 'Friends'} value={line(m.byMode![k]!, k === 'date' ? 'interest sent' : 'friend requests')} last={i === modes.length - 1} />)}
    </Card>
  );
}

const LOOKING_FOR_ORDER = ['marriage', 'serious', 'long_open', 'short_open', 'getting_to_know', 'exploring', 'friendship', 'casual', 'none'];

/**
 * How members use Date and Friends (GET /admin/matching): counts only, for active members who
 * finished their profile. A count from 1 to 4 arrives as "fewer than 5", so nobody can be singled out.
 */
function MatchingOverview() {
  const { data, error, loading, reload } = useLoad(() => AdminApi.matching());
  const n = (v?: AdminCount | null) => (v === undefined || v === null ? '—' : String(v));
  if (loading && !data) return <Card><Loading /></Card>;
  if (error && !data) return <Card><ErrorState title="Matching numbers are not available" message={error} onRetry={reload} /></Card>;
  if (!data) return null;
  const types = [...LOOKING_FOR_ORDER.filter((k) => k in (data.lookingFor || {})), ...Object.keys(data.lookingFor || {}).filter((k) => !LOOKING_FOR_ORDER.includes(k))];
  const kinds = data.connectionsByKind || ({} as Record<string, AdminCount>);
  return (
    <Card>
      <Txt variant="section">Matching</Txt>
      <Text style={[styles.small, { marginBottom: 6 }]}>Active members who finished their profile. Counts from 1 to 4 show as “fewer than 5”.</Text>
      <KeyValue label="Date on" value={n(data.members?.dateOn)} />
      <KeyValue label="Friends on" value={n(data.members?.friendsOn)} />
      <KeyValue label="Both on" value={n(data.members?.both)} />
      <KeyValue label="Open to casual" value={n(data.openToCasual)} />
      <KeyValue label="Free this week now on" value={n(data.freeThisWeekActive)} />
      <KeyValue label="Journey suggestions waiting" value={n(data.journeyInvites?.pending)} last />
      <Text style={styles.label}>Looking for</Text>
      {types.map((k, i) => <KeyValue key={k} label={k === 'none' ? 'Not chosen' : intentLabel(k) || k} value={n(data.lookingFor[k])} last={i === types.length - 1} />)}
      <Text style={styles.label}>Connections by kind</Text>
      <KeyValue label="Setu journey" value={n(kinds.setu)} />
      <KeyValue label="Casual" value={n(kinds.casual)} />
      <KeyValue label="Friends" value={n(kinds.friends)} last />
      {data.careerStage ? (
        <>
          <Text style={styles.label}>Career stage</Text>
          {[...CAREER_STAGES.map((c) => [c.key, c.label]), ['none', 'Not chosen']].map(([k, label], i, all) => (
            <KeyValue key={k} label={label} value={n(data.careerStage![k])} last={i === all.length - 1} />
          ))}
        </>
      ) : null}
      {data.work ? (
        <>
          <Text style={styles.label}>Work</Text>
          <KeyValue label="Work email confirmed in the last year" value={n(data.work.confirmedWorkEmail)} />
          <KeyValue label="Turned off hiding from colleagues" value={n(data.work.shownToColleagues)} />
          <KeyValue label="Chose only people with a confirmed work email" value={n(data.work.onlyConfirmed)} last />
        </>
      ) : null}
    </Card>
  );
}

// ---------------- Setu Guide ----------------

const GUIDE_GROUPS: Record<string, string> = {
  situation: 'Relationship situations', journey: 'Journey questions', definition: 'Terms explained', social: 'Greetings and small talk',
  follow_up: 'Follow-ups (why, more, an example)', writing: 'Poems and letters', app_help: 'Help with the app', safety: 'Safety replies',
  clarify: 'Asked to say it another way', out_of_scope: 'Outside what the guide covers', explicit: 'Explicit requests declined',
  scam_check: 'Messages checked for scam signs', reply_help: 'Help replying to a message',
};
const GUIDE_LANGS: Record<string, string> = { en: 'English', hinglish: 'Hinglish', hi: 'Hindi', bn: 'Bengali', as: 'Assamese' };
const GUIDE_ENGINES: Record<string, string> = { builtin: 'Built-in guide', service: 'Connected AI service' };
const words = (k: string) => k.replace(/_/g, ' ');
const guideTopic = (t: string) => {
  const i = t.indexOf(':');
  if (i < 0) return cap(words(t));
  const head = t.slice(0, i); const rest = words(t.slice(i + 1));
  return head === 'def' ? `Term: ${rest}` : `${cap(words(head))}: ${rest}`;
};
const guideRows = (o: Record<string, number>, names: Record<string, string>) =>
  Object.entries(o || {}).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, n]) => ({ k, label: names[k] || cap(words(k)), n }));

/**
 * What Setu Guide was asked about (GET /admin/guide): reply counts by engine, kind, language and topic.
 * The server keeps no message text and no member with these counts, so the console cannot show either.
 * "Asked to say it another way" are the questions the guide did not understand: the next guidance to write.
 */
function GuideOverview() {
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const { data, error, loading, reload } = useLoad(() => AdminApi.guide(Number(days)), [days]);
  const block = (title: string, rows: { k: string; label: string; n: number }[]) => rows.length ? (
    <>
      <Text style={styles.label}>{title}</Text>
      {rows.map((r, i) => <KeyValue key={r.k} label={r.label} value={String(r.n)} last={i === rows.length - 1} />)}
    </>
  ) : null;
  const d = data as AdminGuideOverview | null;
  const top = d ? d.topics.slice(0, 25) : [];
  return (
    <View style={{ gap: space.lg }}>
      <FilterPills value={days} onChange={setDays} options={[{ key: '7', label: '7 days' }, { key: '30', label: '30 days' }, { key: '90', label: '90 days' }]} />
      {loading && !d ? <Loading /> : error && !d ? <ErrorState message={error} onRetry={reload} /> : d ? (
        d.total === 0 ? <EmptyState icon="chatbubble-ellipses-outline" title="No Setu Guide replies in this period" text="Counts appear here as members use Setu Guide." /> : (
          <>
            <Card>
              <Txt variant="section">Replies since {formatDate(`${d.since}T12:00:00`)}</Txt>
              <KeyValue label="Replies" value={String(d.total)} />
              <KeyValue label="Asked to say it another way" value={`${d.notUnderstood} of ${d.total}`} last />
              {block('Who answered', guideRows(d.byEngine, GUIDE_ENGINES))}
              {block('By language', guideRows(d.byLanguage, GUIDE_LANGS))}
            </Card>
            <Card>
              <Txt variant="section">By kind</Txt>
              {block('Kinds of question', guideRows(d.byGroup, GUIDE_GROUPS))}
            </Card>
            <Card>
              <Txt variant="section">Most asked</Txt>
              {top.map((t, i) => <KeyValue key={t.topic} label={`${guideTopic(t.topic)} · ${GUIDE_GROUPS[t.group] || cap(words(t.group))}`} value={String(t.n)} last={i === top.length - 1} />)}
              {d.topics.length > top.length ? <Text style={[styles.small, { marginTop: 8 }]}>{d.topics.length - top.length} more topics with fewer replies are not listed.</Text> : null}
            </Card>
          </>
        )
      ) : null}
      <InfoNote icon="lock-closed" text="Counts only: no message text and no member is kept with these numbers, and they are deleted after 400 days. Questions it did not understand are kept only for members who chose to help (see Intelligence). A member's own Setu Guide history stays in their account, under the retention they chose, until they delete it." />
    </View>
  );
}

/** The "Matching" lines of a member's record. Staff can see these, never change them. */
function memberMatchingLines(mt: AdminMemberMatching) {
  const consent = mt.casualConsent;
  return {
    matching: [
      `Date ${mt.dateMode ? 'on' : 'off'}, Friends ${mt.friendsMode ? 'on' : 'off'}`,
      mt.dateMode ? `Looking for: ${intentLabel(mt.lookingFor) || 'not chosen'}` : '',
      mt.openToCasual ? 'Open to casual' : '',
      `${mt.activities} ${mt.activities === 1 ? 'activity' : 'activities'}`,
      mt.freeThisWeekUntil ? `Free this week until ${dayInWords(mt.freeThisWeekUntil)}` : 'Free this week off',
      mt.work && !mt.work.hideColleagues ? 'Shown to colleagues' : '',
      mt.work?.confirmedOnly ? 'Only people with a confirmed work email' : '',
    ].filter(Boolean).join(' · '),
    casual: [
      consent ? `Consent ${consent.granted ? 'given' : 'withdrawn'} on ${formatDate(consent.at)} (${consent.version})` : 'No Casual consent on file',
      mt.casualRestricted ? 'Removed from Casual' : 'Not removed from Casual',
    ].join(' · '),
  };
}

// ---------------- Verifications ----------------

function Verifications() {
  const toast = useToast();
  const [status, setStatus] = useState<'in_review' | 'verified' | 'needs_action' | 'all'>('in_review');
  const { data, error, loading, reload } = useLoad(() => AdminApi.verifications(status), [status]);
  const [docs, setDocs] = useState<Record<string, string[]>>({});
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const decide = async (id: string, s: 'verified' | 'needs_action', n?: string) => {
    try { await AdminApi.decideVerification(id, s, n); toast.show(s === 'verified' ? 'Marked as verified' : 'Sent back to the member'); setNoteFor(null); setNote(''); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  const showDocs = async (id: string) => {
    if (docs[id]) return setDocs((d) => { const n = { ...d }; delete n[id]; return n; });
    try { const r = await AdminApi.verificationDocs(id); setDocs((d) => ({ ...d, [id]: r.docs })); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  return (
    <View style={{ gap: space.lg }}>
      <InfoNote icon="information-circle" text="There is no automatic check: your decision is the verification. Compare the document with the details the member entered (name, date of birth, last 4 digits). There is no selfie or face match, so an identity badge does not confirm that the profile photos show this person. Aadhaar is accepted only as a masked copy: if the full 12-digit number is visible, choose Needs action and ask for the masked copy. Work emails are confirmed by a code and need no review." />
      <FilterPills value={status} onChange={setStatus} options={[{ key: 'in_review', label: 'In review' }, { key: 'needs_action', label: 'Needs action' }, { key: 'verified', label: 'Verified' }, { key: 'all', label: 'All' }]} />
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data?.items.length ? <Card><EmptyState icon="shield-checkmark-outline" tint="green" title="Nothing here" text="No verification requests in this list." /></Card> : data.items.map((v) => (
        <Card key={v.id}>
          <View style={styles.rowHead}>
            <View style={{ flex: 1 }}><Text style={styles.name}>{v.name}</Text><Text style={styles.small}>{v.email}</Text></View>
            <StatePill state={v.status} />
          </View>
          <KeyValue label="Type" value={`${cap(v.type)} · ${v.docType}`} />
          {Object.entries(v.details || {}).filter(([, val]) => val).map(([k, val]) => <KeyValue key={k} label={DETAIL_LABEL[k] || k} value={String(val)} />)}
          <KeyValue label="Submitted" value={`${formatDate(v.createdAt)} (${timeAgo(v.createdAt)})`} last />
          {v.reviewerNote ? <InfoNote text={`Note: ${v.reviewerNote}`} style={{ marginTop: 8 }} /> : null}
          {v.docType === 'Aadhaar (masked copy)' && v.status === 'in_review' ? <InfoNote tone="amber" icon="eye-off-outline" text="Masked Aadhaar: only the last 4 digits may be visible. If the full number shows, choose Needs action and ask for the masked copy; the photo is deleted with your decision." style={{ marginTop: 8 }} /> : null}
          {docs[v.id] ? <View style={styles.imgs}>{docs[v.id].map((src, i) => <Image key={i} source={{ uri: src }} style={styles.doc} resizeMode="contain" accessibilityLabel={`Document ${i + 1}`} />)}</View> : null}
          {v.type === 'work_email' ? null : <View style={styles.actions}>
            <Button title={docs[v.id] ? 'Hide documents' : `View documents (${v.documents})`} variant="ghost" size="sm" full={false} onPress={() => showDocs(v.id)} />
            {v.status !== 'verified' ? <Button title="Approve" size="sm" full={false} icon="checkmark" onPress={() => decide(v.id, 'verified')} /> : null}
            {v.status === 'in_review' ? <Button title="Needs action" variant="outline" size="sm" full={false} onPress={() => setNoteFor(v.id)} /> : null}
          </View>}
        </Card>
      ))}
      <Sheet visible={!!noteFor} onClose={() => setNoteFor(null)} title="What should the member fix?">
        <TextField multiline value={note} onChangeText={(t) => setNote(t.slice(0, 300))} counter={300} placeholder="e.g. The photo is blurry. Please upload a clear photo of the front side." />
        <Button title="Send back to member" onPress={() => noteFor && decide(noteFor, 'needs_action', note)} disabled={!note.trim()} />
      </Sheet>
    </View>
  );
}

// ---------------- Reports, requests for review, photos, chat signals: see ./Safety.tsx ----------------

// ---------------- Support ----------------

function Support() {
  const toast = useToast();
  const [status, setStatus] = useState<'open' | 'closed' | 'all'>('open');
  const { data, error, loading, reload } = useLoad(() => AdminApi.tickets(status), [status]);
  const [replyFor, setReplyFor] = useState<any>(null);
  const [reply, setReply] = useState('');
  const [note, setNote] = useState('');
  const send = async () => {
    try { await AdminApi.closeTicket(replyFor.id, reply, note); toast.show('Reply sent and request closed'); setReplyFor(null); setReply(''); setNote(''); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  return (
    <View style={{ gap: space.lg }}>
      <FilterPills value={status} onChange={setStatus} options={[{ key: 'open', label: 'Open' }, { key: 'closed', label: 'Closed' }, { key: 'all', label: 'All' }]} />
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data?.items.length ? <Card><EmptyState icon="chatbubbles-outline" tint="green" title="No requests" text="No support requests in this list." /></Card> : data.items.map((t) => (
        <Card key={t.id}>
          <View style={styles.rowHead}>
            <View style={{ flex: 1 }}><Text style={styles.name}>{t.reference} · {t.category}</Text><Text style={styles.small}>{t.member.name} ({t.member.email}) · {timeAgo(t.createdAt)}</Text></View>
            <StatePill state={t.status === 'open' ? 'pending' : 'completed'} label={t.kind === 'problem' ? 'Problem' : 'Support'} />
          </View>
          {t.subject ? <Text style={styles.name}>{t.subject}</Text> : null}
          <Text style={[styles.body, { marginTop: 4 }]}>{t.message}</Text>
          {t.status === 'open' ? <View style={styles.actions}><Button title="Reply and close" size="sm" full={false} icon="send-outline" onPress={() => setReplyFor(t)} /></View> : null}
        </Card>
      ))}
      <Sheet visible={!!replyFor} onClose={() => setReplyFor(null)} title={`Reply to ${replyFor?.reference || ''}`}>
        <TextField label="Reply to the member" optional multiline value={reply} onChangeText={(t) => setReply(t.slice(0, 300))} counter={300} helper="Sent as an in-app notification." />
        <TextField label="Internal note" optional value={note} onChangeText={(t) => setNote(t.slice(0, 300))} helper="Only the team sees this, in the audit log." />
        <Button title="Send and close" onPress={send} />
      </Sheet>
    </View>
  );
}

// ---------------- Members ----------------

function Members({ canSuspend, canRoles, canReview, onActivity }: { canSuspend: boolean; canRoles: boolean; canReview: boolean; onActivity?: (id: string) => void }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'' | 'active' | 'suspended' | 'deactivated'>('');
  const [staffOnly, setStaffOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad(() => AdminApi.members({ q: query, status, role: staffOnly ? 'staff' : undefined, page }), [query, status, staffOnly, page]);
  const { data: roles } = useLoad(() => (canRoles ? AdminApi.roles() : Promise.resolve(null)), [canRoles], { onFocus: false });
  return (
    <View style={{ gap: space.lg }}>
      <View style={styles.search}>
        <Ionicons name="search" size={16} color={colors.faint} />
        <TextInput value={q} onChangeText={setQ} onSubmitEditing={() => { setPage(1); setQuery(q.trim()); }} placeholder="Search by name or email, press Enter" placeholderTextColor={colors.faint} style={[styles.searchInput, Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)]} accessibilityLabel="Search members" returnKeyType="search" />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <FilterPills value={status || 'all'} onChange={(k) => { setPage(1); setStatus(k === 'all' ? '' : (k as any)); }} options={[{ key: 'all', label: 'All' }, { key: 'active', label: 'Active' }, { key: 'suspended', label: 'Suspended' }, { key: 'deactivated', label: 'Deactivated' }]} />
        <Chip label="Team only" selected={staffOnly} onPress={() => { setPage(1); setStaffOnly((s) => !s); }} />
      </View>
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data?.items.length ? <Card><EmptyState icon="people-outline" title="No members found" /></Card> : (
        <>
          <Text style={styles.small}>{data.total} member{data.total === 1 ? '' : 's'}</Text>
          {data.items.map((m) => (
            <MemberRow key={m.id} m={m} open={open === m.id} onToggle={() => setOpen(open === m.id ? null : m.id)} canSuspend={canSuspend} canRoles={canRoles} canReview={canReview} onActivity={onActivity}
              roles={roles?.roles.filter((r) => r.grantable) || []} onChanged={() => { reload(); toast.show('Saved'); }} />
          ))}
          {data.totalPages > 1 ? (
            <ButtonRow>
              <Button title="Previous" variant="ghost" size="sm" disabled={page <= 1} onPress={() => setPage((p) => p - 1)} />
              <Button title={`Next (${page}/${data.totalPages})`} variant="ghost" size="sm" disabled={page >= data.totalPages} onPress={() => setPage((p) => p + 1)} />
            </ButtonRow>
          ) : null}
        </>
      )}
    </View>
  );
}

function MemberRow({ m, open, onToggle, canSuspend, canRoles, canReview, roles, onChanged, onActivity }: { m: AdminMember; open: boolean; onToggle: () => void; canSuspend: boolean; canRoles: boolean; canReview: boolean; roles: AdminRole[]; onChanged: () => void; onActivity?: (id: string) => void }) {
  const toast = useToast();
  const { features: live } = useLive();
  const [detail, setDetail] = useState<any>(null);
  const [confirm, setConfirm] = useState(false);
  const [emailNote, setEmailNote] = useState<string | null>(null);
  const [casual, setCasual] = useState<'restrict' | 'lift' | null>(null);
  useEffect(() => { if (open && !detail) AdminApi.member(m.id).then(setDetail).catch((e) => toast.show(errorMessage(e), 'error')); }, [open]);
  const matching = detail?.matching ? memberMatchingLines(detail.matching as AdminMemberMatching) : null;
  const act = async (fn: () => Promise<any>) => { try { await fn(); setConfirm(false); setDetail(null); onChanged(); } catch (e) { toast.show(errorMessage(e), 'error'); } };
  // A Casual decision changes only this record, so the record is loaded again in place.
  const [casualBusy, setCasualBusy] = useState(false);
  const casualAct = async (fn: () => Promise<any>, text: string) => {
    setCasualBusy(true);
    try {
      await fn();
      setCasual(null);
      toast.show(text);
      AdminApi.member(m.id).then(setDetail).catch(() => {});
    } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setCasualBusy(false); }
  };
  return (
    <Card padded={false}>
      <Pressable onPress={onToggle} accessibilityRole="button" aria-expanded={open} style={styles.memberHead}>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{m.name || '(no name)'} {m.verified ? <Ionicons name="checkmark-circle" size={14} color={colors.primary} /> : null}</Text>
          <Text style={styles.small}>{m.email} · joined {formatDate(m.createdAt)}{m.lastActiveAt ? ` · active ${timeAgo(m.lastActiveAt)}` : ''}</Text>
        </View>
        {m.role !== 'member' ? <StatePill state="x" label={roleName(m.role)} /> : null}
        <StatePill state={m.status === 'active' ? 'active' : m.status === 'suspended' ? 'closed' : 'paused'} label={STATUS_LABEL[m.status] || m.status} />
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.faint} />
      </Pressable>
      {open ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
          {!detail ? <Loading /> : (
            <>
              <KeyValue label="Phone" value={detail.phone || 'Not added'} />
              <KeyValue label="Profile" value={[detail.profile.age && `${detail.profile.age}`, detail.profile.gender, detail.profile.location, detail.profile.profession].filter(Boolean).join(' · ')} />
              <KeyValue label="Email confirmed" value={detail.emailVerified ? 'Yes' : 'No'} />
              <KeyValue label="Onboarding" value={detail.onboardingCompleted ? 'Finished' : 'Not finished'} />
              <KeyValue label="Connections" value={String(detail.counts.connections)} />
              <KeyValue label="Requests sent" value={String(detail.counts.requestsSent)} />
              <KeyValue label="Reports against" value={String(detail.counts.reportsAgainst)} />
              <KeyValue label="Blocked by" value={`${detail.counts.blockedBy} member${detail.counts.blockedBy === 1 ? '' : 's'}`} />
              {matching ? <KeyValue label="Matching" value={matching.matching} /> : null}
              {matching ? <KeyValue label="Casual" value={matching.casual} /> : null}
              <KeyValue label="Verifications" value={detail.verifications.map((v: any) => `${v.type}: ${v.status.replace('_', ' ')}`).join(', ') || 'None'} last />
              {canReview && detail.matching ? (
                <View style={styles.actions}>
                  {detail.matching.casualRestricted
                    ? <Button title="Allow Casual again" variant="outline" size="sm" full={false} icon="refresh" onPress={() => setCasual('lift')} />
                    : <Button title="Remove from Casual" variant="dangerOutline" size="sm" full={false} icon="remove-circle-outline" onPress={() => setCasual('restrict')} />}
                </View>
              ) : null}
              <MemberSafety memberId={m.id} name={m.name} detail={detail} canReview={canReview} onChanged={() => { setDetail(null); onChanged(); }} />
              {onActivity && live.member_activity ? (
                <View style={styles.actions}>
                  <Button title="View activity" variant="outline" size="sm" full={false} icon="time-outline" onPress={() => onActivity(m.id)} />
                </View>
              ) : null}
              {canRoles ? (
                <View style={{ marginTop: space.md }}>
                  <Text style={styles.label}>Role</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {roles.map((r) => <Chip key={r.key} label={r.name} selected={detail.role === r.key} onPress={() => detail.role !== r.key && act(() => AdminApi.setRole(m.id, r.key))} />)}
                  </View>
                  <Text style={[styles.small, { marginTop: 6 }]}>You can assign roles whose permissions you hold yourself.</Text>
                </View>
              ) : null}
              {canSuspend ? (
                <View style={styles.actions}>
                  {detail.status === 'active' ? <Button title="Suspend" variant="dangerOutline" size="sm" full={false} icon="ban-outline" onPress={() => setConfirm(true)} />
                    : <Button title="Reactivate" variant="outline" size="sm" full={false} icon="refresh" onPress={() => act(() => AdminApi.reactivate(m.id))} />}
                  {!detail.emailVerified ? <Button title="Mark email as confirmed" variant="outline" size="sm" full={false} icon="mail-outline" onPress={() => setEmailNote('')} /> : null}
                </View>
              ) : null}
              {emailNote !== null ? (
                <View style={{ marginTop: space.md }}>
                  <TextField label="How did you confirm this address?" value={emailNote} onChangeText={setEmailNote} placeholder="For example: the member replied from it to our support mailbox" helper="Only when the member's codes do not arrive. Saved in the audit log." />
                  <ButtonRow>
                    <Button title="Confirm email" size="sm" full={false} disabled={emailNote.trim().length < 3} onPress={() => act(async () => { await AdminApi.confirmEmail(m.id, emailNote.trim()); setEmailNote(null); toast.show('Email marked as confirmed'); })} />
                    <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => setEmailNote(null)} />
                  </ButtonRow>
                </View>
              ) : null}
            </>
          )}
        </View>
      ) : null}
      <SuspendSheet visible={confirm} name={m.name} onClose={() => setConfirm(false)} onSuspend={(guideline, note) => act(() => AdminApi.suspend(m.id, note, guideline))} />
      <CasualRestrictSheet visible={casual === 'restrict'} name={m.name} onClose={() => setCasual(null)}
        onConfirm={(note) => casualAct(() => AdminApi.restrictCasual(m.id, note), `${m.name || 'The member'} was removed from Casual`)} />
      <ConfirmDialog visible={casual === 'lift'} title={`Allow ${m.name || 'this member'} to choose Casual again?`} icon="refresh" tint="green"
        message="They can choose Casual, or Open to casual, again after agreeing to the rules. The earlier decision is marked as reversed."
        confirmLabel="Allow Casual again" onCancel={() => setCasual(null)} busy={casualBusy}
        onConfirm={() => casualAct(() => AdminApi.liftCasualRestriction(m.id), 'Casual allowed again')} />
    </Card>
  );
}

// ---------------- Roles ----------------

function Box({ checked, disabled }: { checked: boolean; disabled?: boolean }) {
  return (
    <View style={[styles.box, checked && styles.boxOn, disabled && { opacity: 0.45 }]}>
      {checked ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
    </View>
  );
}

function Roles() {
  const toast = useToast();
  const { wide } = useLayout();
  const { data, error, loading, reload } = useLoad(() => AdminApi.roles());
  const [sel, setSel] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ key: '', name: '', description: '', permissions: [] as string[] });
  const [del, setDel] = useState<AdminRole | null>(null);
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const perms = data!.permissions;
  const columns = data!.roles.filter((r) => !r.locked);
  const fixed = data!.roles.filter((r) => r.locked);
  const current = (r: AdminRole) => edits[r.key] || r.permissions;
  const toggle = (r: AdminRole, p: string) => {
    const now = current(r);
    const next = now.includes(p) ? now.filter((x) => x !== p) : [...now, p];
    setEdits((e) => {
      const n = { ...e };
      if ([...next].sort().join() === [...r.permissions].sort().join()) delete n[r.key]; else n[r.key] = next;
      return n;
    });
  };
  const dirty = Object.keys(edits);
  const saveAll = async () => {
    setSaving(true);
    try {
      for (const key of dirty) await AdminApi.updateRole(key, { permissions: edits[key] });
      setEdits({});
      toast.show(dirty.length === 1 ? 'Role updated' : `${dirty.length} roles updated`);
      reload();
    } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setSaving(false); }
  };
  const create = async () => {
    try { await AdminApi.createRole(form); setCreating(false); setForm({ key: '', name: '', description: '', permissions: [] }); toast.show('Role created'); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  return (
    <View style={{ gap: space.lg }}>
      <InfoNote icon="key-outline" text="Each account has one role. Changes apply across the platform within seconds. Nobody can grant permissions they do not hold, change their own role, or remove the last super admin." />
      {!wide && columns.length ? (() => {
        const r = columns.find((c) => c.key === sel) || columns[0];
        return (
          <>
            <View style={styles.chips}>{columns.map((c) => <Chip key={c.key} label={c.name} selected={c.key === r.key} onPress={() => setSel(c.key)} />)}</View>
            <Card padded={false}>
              {perms.map((p, i) => {
                const on = current(r).includes(p.key);
                return (
                  <Pressable key={p.key} onPress={() => toggle(r, p.key)} style={[styles.permRow, i < perms.length - 1 && styles.border, on !== r.permissions.includes(p.key) && { backgroundColor: colors.primarySoft }]}
                    accessibilityRole="checkbox" aria-checked={on} accessibilityLabel={`${r.name}: ${p.label}`}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name}>{p.label}</Text>
                      <Text style={[styles.small, { fontSize: 11.5 }]}>{p.key}</Text>
                    </View>
                    <Box checked={on} />
                  </Pressable>
                );
              })}
            </Card>
          </>
        );
      })() : null}
      {wide ? (
      <Card padded={false}>
        <ScrollView horizontal contentContainerStyle={{ flexGrow: 1 }}>
          <View style={{ flexGrow: 1 }}>
            <View style={[styles.mRow, styles.th]}>
              <Text style={[styles.mLabel, styles.thText]}>Permission</Text>
              {columns.map((r) => (
                <View key={r.key} style={styles.mCell}>
                  <Text style={[styles.thText, { textAlign: 'center' }]} numberOfLines={2}>{r.name}</Text>
                  <Text style={[styles.small, { fontSize: 11, textAlign: 'center' }]}>{r.members} {r.members === 1 ? 'account' : 'accounts'}</Text>
                </View>
              ))}
            </View>
            {perms.map((p, i) => (
              <View key={p.key} style={[styles.mRow, i < perms.length - 1 && styles.border]}>
                <View style={styles.mLabel}>
                  <Text style={styles.name}>{p.label}</Text>
                  <Text style={[styles.small, { fontSize: 11.5 }]}>{p.key}</Text>
                </View>
                {columns.map((r) => {
                  const on = current(r).includes(p.key);
                  const changed = on !== r.permissions.includes(p.key);
                  return (
                    <Pressable key={r.key} onPress={() => toggle(r, p.key)} style={[styles.mCell, changed && { backgroundColor: colors.primarySoft }]}
                      accessibilityRole="checkbox" aria-checked={on} accessibilityLabel={`${r.name}: ${p.label}`}>
                      <Box checked={on} />
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </ScrollView>
      </Card>
      ) : null}
      {dirty.length ? (
        <ButtonRow>
          <Button title="Discard" variant="ghost" onPress={() => setEdits({})} />
          <Button title={`Save changes to ${dirty.length} ${dirty.length === 1 ? 'role' : 'roles'}`} onPress={saveAll} loading={saving} />
        </ButtonRow>
      ) : null}
      <Card padded={false}>
        {[...fixed, ...columns].map((r, i, all) => (
          <View key={r.key} style={[styles.roleRow, i < all.length - 1 && styles.border]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{r.name} <Text style={styles.small}>({r.key}){r.builtIn ? '' : ' · custom'}</Text></Text>
              <Text style={styles.small}>
                {r.description || 'No description'} · {r.members} {r.members === 1 ? 'account' : 'accounts'}
                {r.locked ? '' : ` · ${r.permissions.length} of ${perms.length} permissions`}
              </Text>
            </View>
            {!r.builtIn ? <Button title="Delete" variant="dangerOutline" size="sm" full={false} onPress={() => setDel(r)} /> : null}
          </View>
        ))}
      </Card>
      <View><Button title="Create a custom role" variant="secondary" icon="add" full={false} onPress={() => setCreating(true)} /></View>
      <Sheet visible={creating} onClose={() => setCreating(false)} title="New role" maxWidth={620}>
        <ScrollView style={{ maxHeight: 520 }}>
          <TextField label="Name" required value={form.name} onChangeText={(t) => setForm((f) => ({ ...f, name: t }))} placeholder="e.g. Community lead" />
          <TextField label="Key" required value={form.key} onChangeText={(t) => setForm((f) => ({ ...f, key: t.toLowerCase().replace(/[^a-z0-9_]/g, '') }))} placeholder="e.g. community_lead" autoCapitalize="none" helper="Lowercase letters, numbers and underscores. It cannot be changed later." />
          <TextField label="Description" optional value={form.description} onChangeText={(t) => setForm((f) => ({ ...f, description: t }))} />
          <Text style={styles.label}>Permissions</Text>
          {perms.map((p) => <CheckRow key={p.key} label={p.label} description={p.key} checked={form.permissions.includes(p.key)} onPress={() => setForm((f) => ({ ...f, permissions: f.permissions.includes(p.key) ? f.permissions.filter((x) => x !== p.key) : [...f.permissions, p.key] }))} />)}
        </ScrollView>
        <Button title="Create role" onPress={create} disabled={form.key.length < 3 || !form.name.trim()} style={{ marginTop: space.md }} />
      </Sheet>
      <ConfirmDialog visible={!!del} destructive icon="trash-outline" title={`Delete ${del?.name}?`} message="Anyone with this role goes back to Member." confirmLabel="Delete"
        onCancel={() => setDel(null)} onConfirm={async () => { try { await AdminApi.deleteRole(del!.key); setDel(null); toast.show('Role deleted'); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); } }} />
    </View>
  );
}

// ---------------- Live features ----------------

function audienceText(f: { enabled: boolean; rollout: number; roles: string[] }, names: Record<string, string>) {
  if (!f.enabled) return 'Off for everyone';
  const who = f.roles.length ? f.roles.map((k) => names[k] || roleName(k)).join(', ') : '';
  if (f.rollout <= 0) return 'On, but rolled out to nobody (0%)';
  if (f.rollout >= 100) return who ? `On for ${who} only` : 'On for everyone';
  return who ? `On for ${f.rollout}% of ${who}` : `On for ${f.rollout}% of members`;
}

/**
 * What turning payments on does to free access, from the Free access settings (services/freeAccess.js):
 * paused, nothing starts; set to end while payments are off, it already counts down; otherwise it starts
 * again and every running period gets back the time it was stopped. `null`: the settings could not be read.
 */
function paymentsOnText(fa: AdminFreeAccess | null | undefined) {
  const always = 'Members will be able to pay real money through the payment provider.';
  const end = 'You can turn payments off again at any time.';
  if (fa === undefined) return `${always} Checking the free access settings.`;
  if (!fa) return `${always} The free access settings could not be loaded, so check Free access to see what happens to the countdown. ${end}`;
  if (fa.policy.paused) return `${always} Every countdown is paused in Free access, so nothing starts counting down and nothing is extended until the pause is turned off. ${end}`;
  if (fa.policy.endsWhilePaymentsOff) return `${always} Free access and memberships already count down ("Let free access end while payments are off" is on), so nothing is extended. ${end}`;
  return `${always} Free access and memberships start counting down again, and each running one is extended by the time the countdown was stopped${fa.clock.frozenAt ? ` (since ${formatDate(fa.clock.frozenAt)})` : ''}. ${end}`;
}

function Features() {
  const toast = useToast();
  const { refreshFeatures } = useLive();
  const { data, error, loading, reload, setData } = useLoad(() => AdminApi.features());
  const [drafts, setDrafts] = useState<Record<string, Partial<AdminFeature>>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [confirmPayments, setConfirmPayments] = useState(false);
  // The Free access settings, read when the payments dialog opens (undefined while reading, null if they could not be read).
  const [payFreeAccess, setPayFreeAccess] = useState<AdminFreeAccess | null | undefined>(undefined);
  const askPayments = async () => {
    setPayFreeAccess(undefined);
    setConfirmPayments(true);
    try { setPayFreeAccess(await AdminApi.freeAccess()); } catch { setPayFreeAccess(null); }
  };
  // The feature being saved: its switch waits for the answer, so a second tap cannot race the first.
  const [saving, setSaving] = useState<string | null>(null);
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const names: Record<string, string> = Object.fromEntries(data!.roles.map((r) => [r.key, r.name]));
  const clear = (key: string) => setDrafts((dr) => { const n = { ...dr }; delete n[key]; return n; });
  const save = async (key: string, patch: Partial<AdminFeature>, keepDraft = false) => {
    setSaving(key);
    try {
      const f = await AdminApi.updateFeature(key, patch as any);
      setData((d) => d && { ...d, features: d.features.map((x) => (x.key === key ? f : x)) });
      if (!keepDraft) { clear(key); setOpen(null); }
      refreshFeatures();
      toast.show(`${f.name}: ${audienceText(f, names).toLowerCase()}`);
    } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setSaving(null); }
  };
  const groups = [...new Set(data!.features.map((f) => f.group))];
  return (
    <View style={{ gap: space.lg }}>
      <InfoNote icon="flash-outline" text="Changes are live: the API enforces them at once and open apps update within seconds. Turning a feature off never deletes anyone's data." />
      <ConfirmDialog visible={confirmPayments} title="Turn payments on?" icon="card-outline"
        message={paymentsOnText(payFreeAccess)} busy={payFreeAccess === undefined}
        confirmLabel="Turn payments on" onCancel={() => setConfirmPayments(false)}
        onConfirm={() => { setConfirmPayments(false); save('membership_checkout', { enabled: true }, true); }} />
      {groups.map((g) => (
        <View key={g} style={{ gap: space.sm }}>
          <Txt variant="overline">{g}</Txt>
          <Card padded={false}>
            {data!.features.filter((f) => f.group === g).map((f, i, list) => {
              const d = { ...f, ...drafts[f.key] };
              const dirty = !!drafts[f.key];
              const set = (patch: Partial<AdminFeature>) => setDrafts((dr) => ({ ...dr, [f.key]: { ...dr[f.key], ...patch } }));
              // Payments is one switch for everyone: no share of members, no roles.
              const targetable = !['maintenance', 'announcement', 'signups', 'membership_checkout'].includes(f.key);
              const expanded = targetable && (open === f.key || (dirty && (drafts[f.key]?.rollout !== undefined || drafts[f.key]?.roles !== undefined)));
              const hasText = f.configFields.includes('text') || f.configFields.includes('message');
              return (
                <View key={f.key} style={[styles.feature, i < list.length - 1 && styles.border]}>
                  <View style={styles.rowHead}>
                    <View style={{ flex: 1, paddingRight: 12 }}>
                      <Text style={styles.name}>{f.name}</Text>
                      <Text style={styles.small}>{f.description}</Text>
                      {f.setup ? <Text style={[styles.small, { color: f.setup.ready ? colors.success : colors.danger, marginTop: 4 }]}>{f.setup.note}</Text> : null}
                      {f.superAdminOnly ? <Text style={[styles.small, { marginTop: 4 }]}>Super admin only.</Text> : null}
                    </View>
                    <Toggle value={f.enabled} disabled={saving === f.key || (f.key === 'membership_checkout' && confirmPayments)} onChange={(v) => (f.key === 'membership_checkout' && v ? askPayments() : save(f.key, { enabled: v }, true))} label={f.name} />
                  </View>
                  <View style={styles.featureMeta}>
                    <Text style={[styles.metaText, { color: f.enabled ? colors.text : colors.muted }]}>{targetable ? audienceText(f, names) : f.enabled ? 'On' : 'Off'}</Text>
                    <Text style={styles.small}>{f.updatedAt ? `Changed ${timeAgo(f.updatedAt)}` : 'Default setting'}</Text>
                    {targetable && !expanded ? <Pressable onPress={() => setOpen(f.key)} accessibilityRole="button"><Text style={styles.link}>Change rollout</Text></Pressable> : null}
                  </View>
                  {expanded ? (
                    <View style={styles.rollout}>
                      <Text style={styles.label}>Share of members</Text>
                      <View style={styles.chips}>{[0, 10, 25, 50, 100].map((n) => <Chip key={n} size="sm" label={`${n}%`} selected={d.rollout === n} onPress={() => set({ rollout: n })} />)}</View>
                      <Text style={styles.label}>Roles</Text>
                      <View style={styles.chips}>
                        <Chip size="sm" label="All roles" selected={!d.roles.length} onPress={() => set({ roles: [] })} />
                        {data!.roles.map((r) => <Chip key={r.key} size="sm" label={r.name} selected={d.roles.includes(r.key)} onPress={() => set({ roles: d.roles.includes(r.key) ? d.roles.filter((x) => x !== r.key) : [...d.roles, r.key] })} />)}
                      </View>
                      <Text style={[styles.small, { marginTop: space.sm }]}>After saving: {audienceText({ ...d, enabled: f.enabled }, names).toLowerCase()}. Members already in a rollout stay in it when you raise the share.</Text>
                      <View style={styles.actions}>
                        <Button title="Save rollout" size="sm" full={false} disabled={!dirty} onPress={() => save(f.key, { rollout: d.rollout, roles: d.roles })} />
                        <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => { clear(f.key); setOpen(null); }} />
                      </View>
                    </View>
                  ) : null}
                  {hasText ? (
                    <View style={{ marginTop: space.md }}>
                      {f.configFields.includes('text') ? <TextField label="Banner text" value={d.config.text || ''} onChangeText={(t) => set({ config: { ...d.config, text: t.slice(0, 240) } })} counter={240} placeholder="e.g. Scheduled update tonight at 11 pm." /> : null}
                      {f.configFields.includes('message') ? <TextField label="Message shown to members" value={d.config.message || ''} onChangeText={(t) => set({ config: { ...d.config, message: t.slice(0, 240) } })} counter={240} placeholder="Sambandh is being updated. You can browse, but changes are paused for a few minutes." /> : null}
                      {f.configFields.includes('tone') ? (
                        <View style={[styles.chips, { marginBottom: space.sm }]}>{(['info', 'success', 'warning'] as const).map((t) => <Chip key={t} size="sm" label={t === 'info' ? 'Information' : t === 'success' ? 'Good news' : 'Warning'} selected={(d.config.tone || 'info') === t} onPress={() => set({ config: { ...d.config, tone: t } })} />)}</View>
                      ) : null}
                      {dirty && drafts[f.key]?.config ? (
                        <View style={styles.actions}>
                          <Button title="Save message" size="sm" full={false} onPress={() => save(f.key, { config: d.config })} />
                          <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => clear(f.key)} />
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </Card>
        </View>
      ))}
    </View>
  );
}

// ---------------- Recommendations ----------------

function Recommendations({ canEdit }: { canEdit: boolean }) {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => AdminApi.recommender());
  const [w, setW] = useState<Record<string, number> | null>(null);
  const [t, setT] = useState<Record<string, number> | null>(null);
  useEffect(() => { if (data) { setW(data.weights); setT(data.tuning); } }, [data]);
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!w || !t) return null;
  const total = Object.values(w).reduce((a, x) => a + x, 0) || 1;
  const dirty = JSON.stringify(w) !== JSON.stringify(data!.weights) || JSON.stringify(t) !== JSON.stringify(data!.tuning);
  const save = async (reset = false) => {
    try { await AdminApi.updateRecommender(reset ? { reset: true } : { weights: w, tuning: t }); toast.show(reset ? 'Back to defaults' : 'Ranking updated'); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  const TUNING: Record<string, { label: string; step: number; max: number; min?: number; fmt?: (v: number) => string }> = {
    diversity: { label: 'Variety in results (0 = pure relevance)', step: 0.05, max: 0.9 },
    freshDays: { label: 'A member counts as new for (days)', step: 1, max: 60, fmt: (v) => `${v} days` },
    freshBoost: { label: 'Boost for new members', step: 0.01, max: 0.3 },
    exploreEvery: { label: 'Show a new member every N results (0 = off)', step: 1, max: 20, fmt: (v) => (v ? `every ${v}` : 'off') },
    popularityDamping: { label: 'Spread attention away from busy profiles', step: 0.05, max: 1 },
  };
  return (
    <View style={{ gap: space.lg }}>
      <InfoNote icon="sparkles-outline" text="Discover ranks people by how well both fit each other's preferences, shared values and interests, location, intent, and what each member engaged with before, then mixes in variety and new members. Members see reasons, never scores." />
      <RecFunnel m={data!.metrics} />
      <MatchingOverview />
      <Card>
        <Txt variant="section" style={{ marginBottom: 6 }}>Signals and weights</Txt>
        {Object.keys(w).map((k) => (
          <Stepper key={k} label={data!.labels[k] || k} value={w[k]} share={w[k] / total} step={0.01} max={1} disabled={!canEdit}
            onChange={(v) => setW((s) => ({ ...s!, [k]: v }))} defaultValue={data!.defaults.weights[k]} />
        ))}
      </Card>
      <Card>
        <Txt variant="section" style={{ marginBottom: 6 }}>Variety and fairness</Txt>
        {Object.keys(t).map((k) => (
          <Stepper key={k} label={TUNING[k]?.label || k} value={t[k]} step={TUNING[k]?.step || 0.01} max={TUNING[k]?.max || 1} disabled={!canEdit} format={TUNING[k]?.fmt}
            onChange={(v) => setT((s) => ({ ...s!, [k]: v }))} defaultValue={data!.defaults.tuning[k]} />
        ))}
      </Card>
      {canEdit ? (
        <ButtonRow>
          <Button title="Reset to defaults" variant="ghost" onPress={() => save(true)} />
          <Button title="Save ranking" onPress={() => save(false)} disabled={!dirty} />
        </ButtonRow>
      ) : <InfoNote text="You can view these settings. Changing them needs the Tune recommendations permission." />}
    </View>
  );
}

function Stepper({ label, value, step, max, onChange, disabled, share, defaultValue, format }: { label: string; value: number; step: number; max: number; onChange: (v: number) => void; disabled?: boolean; share?: number; defaultValue?: number; format?: (v: number) => string }) {
  const round = (v: number) => Math.round(v * 1000) / 1000;
  const set = (v: number) => onChange(round(Math.max(0, Math.min(max, v))));
  const show = (v: number) => (format ? format(v) : v.toFixed(step < 1 ? 2 : 0));
  return (
    <View style={styles.stepRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.stepLabel}>{label}</Text>
        {defaultValue !== undefined && defaultValue !== value ? <Text style={styles.small}>Default {show(defaultValue)}</Text> : null}
        {share !== undefined ? <View style={styles.shareTrack}><View style={[styles.shareFill, { width: `${Math.round(share * 100)}%` as any }]} /></View> : null}
      </View>
      <Pressable onPress={() => set(value - step)} disabled={disabled} style={[styles.stepBtn, disabled && { opacity: 0.4 }]} accessibilityRole="button" accessibilityLabel={`Decrease ${label}`}><Ionicons name="remove" size={16} color={colors.text} /></Pressable>
      <Text style={styles.stepValue}>{show(value)}</Text>
      <Pressable onPress={() => set(value + step)} disabled={disabled} style={[styles.stepBtn, disabled && { opacity: 0.4 }]} accessibilityRole="button" accessibilityLabel={`Increase ${label}`}><Ionicons name="add" size={16} color={colors.text} /></Pressable>
    </View>
  );
}

// ---------------- Audit ----------------

const ACTION: Record<string, string> = {
  claim_super_admin: 'Activated super admin access',
  set_role: 'Changed a member’s role',
  suspend_user: 'Suspended a member',
  reactivate_user: 'Reactivated a member',
  view_member: 'Opened a member’s account',
  verification_verified: 'Approved a verification',
  verification_needs_action: 'Sent a verification back',
  view_verification_docs: 'Viewed verification documents',
  close_report: 'Closed a report',
  view_report: 'Opened a report',
  view_report_images: 'Viewed report screenshots',
  view_reported_message: 'Read a reported message',
  assign_report: 'Assigned a report',
  report_note: 'Added a note to a report',
  escalate_report: 'Escalated a report',
  warn_member: 'Warned a member',
  remove_content: 'Removed profile content',
  visibility_hold_on: 'Hid a profile from new people',
  visibility_hold_off: 'Showed a hidden profile again',
  flag_repeat_reports: 'Raised the priority of repeat reports',
  appeal_submitted: 'Asked for a review',
  appeal_upheld: 'Kept a decision on review',
  appeal_overturned: 'Reversed a decision on review',
  approve_photo: 'Approved a profile photo',
  remove_photo: 'Removed a profile photo',
  view_photo: 'Viewed a profile photo',
  review_chat_signal: 'Reviewed a chat safety signal',
  close_ticket: 'Closed a support request',
  create_role: 'Created a role',
  update_role: 'Edited a role',
  delete_role: 'Deleted a role',
  update_feature: 'Changed a live feature',
  tune_recommender: 'Tuned recommendations',
  casual_restricted: 'Removed a member from Casual',
  casual_restriction_lifted: 'Allowed a member back into Casual',
};
const NAMED_REF = ['create_role', 'update_role', 'delete_role', 'update_feature'];

function Audit() {
  const { data, error, loading, reload } = useLoad(() => AdminApi.audit());
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.items.length) return <Card><EmptyState icon="document-text-outline" title="No actions yet" /></Card>;
  return (
    <Card padded={false}>
      {data.items.map((e, i) => {
        const subject = e.target || (NAMED_REF.includes(e.action) ? e.refId : null);
        return (
          <View key={e.id} style={[styles.audit, i > 0 && styles.borderTop]}>
            <Text style={styles.auditTime}>{formatDate(e.createdAt)}{'\n'}{new Date(e.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{ACTION[e.action] || e.action.replace(/_/g, ' ')}{subject ? <Text style={styles.body}>{`: ${subject}`}</Text> : null}</Text>
              <Text style={styles.small}>By {e.actor}</Text>
              {e.note ? <Text style={[styles.body, { marginTop: 2 }]}>{e.note}</Text> : null}
            </View>
          </View>
        );
      })}
    </Card>
  );
}

// ---------------- App health ----------------

const KIND_LABEL: Record<ClientErrorItem['kind'], string> = {
  error: 'Script error',
  rejection: 'Unhandled promise rejection',
  render: 'Screen failed to render',
  navigation: 'Navigation failed',
  boot: 'App did not start',
  resource: 'File failed to load',
};
const seen = (iso: string) => `${formatDate(iso)} (${timeAgo(iso)})`;
const countOf = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const reportsAndProblems = (c: { reports: number; distinct: number }) =>
  `${countOf(c.reports, 'report', 'reports')}, ${countOf(c.distinct, 'problem', 'problems')}`;

/** The groups below people's own, closed until asked for. */
const OTHER_SOURCES: { key: Exclude<ClientErrorSource, 'people'>; title: string; note: string }[] = [
  {
    key: 'unknown',
    title: 'Older reports',
    note: 'Sent before reports said whether a program was running the browser. They can include our own release checks.',
  },
  {
    key: 'automated',
    title: 'From automated browsers',
    note: 'Browsers run by a program, not a person: our own release checks and other test tools. Listed apart so they do not hide what members see.',
  },
];

/**
 * Problems browsers reported (POST /client-errors), grouped by kind of problem: people's browsers
 * first; older reports and automated browsers (our own release checks) in their own groups.
 */
function Health() {
  const [days, setDays] = useState<'1' | '7' | '30'>('7');
  const { data, error, loading, reload } = useLoad(() => AdminApi.clientErrors(Number(days)), [days]);
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState<Partial<Record<ClientErrorSource, boolean>>>({});
  const by = data?.totals.bySource;
  const itemsOf = (source: ClientErrorSource) => (data ? data.items.filter((i) => (i.source || 'unknown') === source) : []);
  const list = (items: ClientErrorItem[]) => items.map((item) => {
    const k = item.fingerprint || item.id;
    return <HealthItem key={k} item={item} open={open === k} onToggle={() => setOpen(open === k ? null : k)} />;
  });
  const people = itemsOf('people');
  return (
    <View style={{ gap: space.lg }}>
      <InfoNote icon="lock-closed-outline" text="Reports come from browsers when something fails. They hold no names, messages or profile content." />
      <FilterPills value={days} onChange={setDays} options={[{ key: '1', label: '1 day' }, { key: '7', label: '7 days' }, { key: '30', label: '30 days' }]} />
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : data && by ? (
        <>
          <Card>
            <KeyValue label="From people's browsers" value={reportsAndProblems(by.people)} />
            {by.unknown.reports ? <KeyValue label="Older reports" value={reportsAndProblems(by.unknown)} /> : null}
            <KeyValue label="From automated browsers" value={reportsAndProblems(by.automated)} last />
          </Card>
          {data.totals.distinct > data.items.length ? <Text style={styles.small}>{`Showing ${data.items.length} of the ${data.totals.distinct} problems: people's and older reports first, then the most recent.`}</Text> : null}
          <Text style={styles.sectionTitle}>{"From people's browsers"}</Text>
          {people.length ? list(people) : <Card><EmptyState icon="pulse-outline" tint="green" title="No problems were reported from people's browsers in this period." /></Card>}
          {OTHER_SOURCES.map(({ key, title, note }) => {
            const items = itemsOf(key);
            if (!items.length) return null;
            const isShown = !!shown[key];
            return (
              <View key={key} style={{ gap: space.sm }}>
                <Text style={styles.sectionTitle}>{title}</Text>
                <Text style={styles.body}>{note}</Text>
                <Pressable onPress={() => setShown((s) => ({ ...s, [key]: !isShown }))} accessibilityRole="button" aria-expanded={isShown} hitSlop={8}>
                  <Text style={styles.link}>{isShown ? 'Hide them' : `Show ${countOf(items.length, 'problem', 'problems')}`}</Text>
                </Pressable>
                {isShown ? list(items) : null}
              </View>
            );
          })}
        </>
      ) : null}
    </View>
  );
}

function HealthItem({ item, open, onToggle }: { item: ClientErrorItem; open: boolean; onToggle: () => void }) {
  const kind = KIND_LABEL[item.kind] || item.kind;
  const device = [item.browser, item.os].filter(Boolean).join(' on ');
  const times = item.count === 1 ? '1 report' : `${item.count} reports`;
  return (
    <Card padded={false}>
      <Pressable onPress={onToggle} accessibilityRole="button" aria-expanded={open} accessibilityLabel={`${item.message}. ${kind}. ${times}.`} style={styles.memberHead}>
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={open ? undefined : 2}>{item.message}</Text>
          <Text style={styles.small}>{[kind, item.screen || 'Screen not known', device].filter(Boolean).join(' · ')}</Text>
          <Text style={styles.small}>{[`Last seen ${seen(item.lastSeen)}`, item.build ? `Build ${item.build}` : ''].filter(Boolean).join(' · ')}</Text>
        </View>
        <Text style={styles.reportCount}>{times}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.faint} />
      </Pressable>
      {open ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
          <KeyValue label="Kind" value={kind} />
          <KeyValue label="Screen" value={item.screen || 'Not known'} />
          <KeyValue label="Browser" value={item.browser || 'Not known'} />
          <KeyValue label="System" value={item.os || 'Not known'} />
          <KeyValue label="Platform" value={item.platform || 'web'} />
          <KeyValue label="Build" value={item.build || 'Not known'} />
          <KeyValue label="Signed in" value={item.signedIn ? 'Yes, in at least one report' : 'No'} />
          <KeyValue label="First seen" value={seen(item.firstSeen)} />
          <KeyValue label="Last seen" value={seen(item.lastSeen)} last />
          <Text style={styles.label}>Stack</Text>
          {item.stack ? <Text selectable style={styles.stack}>{item.stack}</Text> : <Text style={styles.small}>No stack was sent with this report.</Text>}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  cols: { flexDirection: 'row', flexWrap: 'wrap', gap: space.lg },
  col: { flexGrow: 1, flexBasis: 320 },
  queue: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 56 },
  queueLabel: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  queueCount: { fontFamily: fonts.bold, fontSize: 18, color: colors.muted },
  border: { borderBottomWidth: 1, borderBottomColor: colors.border },
  borderTop: { borderTopWidth: 1, borderTopColor: colors.border },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  name: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  small: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted },
  body: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.textSoft },
  label: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.text, marginTop: space.md, marginBottom: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: space.md },
  imgs: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: space.md },
  doc: { width: 260, height: 180, borderRadius: radius.sm, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  tr: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border },
  th: { backgroundColor: colors.bg },
  td: { flex: 1, minWidth: 96, paddingVertical: 10, paddingHorizontal: 12, fontFamily: fonts.regular, fontSize: 13, color: colors.text, textAlign: 'right' },
  tdDay: { flex: 1.3, minWidth: 124, textAlign: 'left' },
  thText: { fontFamily: fonts.semibold, color: colors.muted, fontSize: 12 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, paddingHorizontal: 12, height: 46 },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: colors.text, height: 44 },
  memberHead: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 16 },
  permGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  permCell: { flexBasis: 300, flexGrow: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  stepLabel: { fontFamily: fonts.medium, fontSize: 13.5, color: colors.text },
  shareTrack: { height: 4, borderRadius: 2, backgroundColor: colors.border, marginTop: 6, maxWidth: 260 },
  shareFill: { height: 4, borderRadius: 2, backgroundColor: colors.primary },
  stepBtn: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  stepValue: { width: 64, textAlign: 'center', fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  audit: { flexDirection: 'row', gap: 14, padding: 14 },
  box: { width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  mRow: { flexDirection: 'row', alignItems: 'stretch' },
  mLabel: { flex: 1, minWidth: 250, paddingVertical: 10, paddingHorizontal: 16, justifyContent: 'center' },
  mCell: { width: 96, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 4 },
  permRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  roleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  feature: { padding: 16 },
  featureMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 4 },
  metaText: { fontFamily: fonts.semibold, fontSize: 13 },
  link: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primary },
  rollout: { marginTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
  auditTime: { width: 104, fontFamily: fonts.regular, fontSize: 12, color: colors.muted },
  reportCount: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  sectionTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text, marginTop: space.sm },
  stack: { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' }), fontSize: 12, lineHeight: 18, color: colors.textSoft, backgroundColor: colors.bg, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, padding: 12 },
});
