import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import {
  ActivityApi, ActivityStatus, ActAccessRow, ActEvent, ActIncidentRef, ActMemberRow, ActPairRow, ActPerson, CasePriority, CaseRow, FlagSummary, ObjectFlags, ReviewGrant,
} from '../../api/activity';
import { useLoad } from '../../hooks/useAsync';
import { useLayout } from '../../hooks/useLayout';
import { colors, space } from '../../theme';
import { Button, Card, Chip, EmptyState, ErrorState, InfoNote, Loading, Row, SelectField, Sheet, TextField, UnderlineTabs } from '../../ui';
import { CaseRowView } from './Cases';
import { Gap, ID_RE, Line, MODE_WORDS, PRIORITY_WORDS, PriorityText, ROLE_WORDS, STATE_WORDS, SwitchedOff, Vocab, day, istDay, options, s, stamp, useAct, useMore, useTopOnOpen } from './activityShared';
import { ReviewRequestSheet, TranscriptViewer } from './Transcript';

/**
 * Team console > Member activity (backend services/activity/history.js): every member, match and conversation
 * this database holds, with counts, states, dates and incident links, never message text. A conversation is
 * read only through a transcript review for an open incident. Every read here is recorded in the access log,
 * and each member's access history shows it.
 */

type Open = { kind: 'member' | 'pair' | 'chat'; id: string } | null;

export function ActivityAdmin({ perms, initialMember, onOpenCase }: { perms: string[]; initialMember?: string; onOpenCase?: (ref: string) => void }) {
  const st = useLoad(() => ActivityApi.status());
  const [open, setOpen] = useState<Open>(initialMember ? { kind: 'member', id: initialMember } : null);
  // A new initialMember remounts this screen (Admin gives it as the key), so it is read only here.
  const [trail, setTrail] = useState<Open[]>([]);
  if (st.loading && !st.data) return <Loading />;
  if (st.error && !st.data) return <ErrorState message={st.error} onRetry={st.reload} />;
  const status = st.data!;
  if (!status.switches.member_activity) {
    return <SwitchedOff title="Member activity is off" text="No member's activity is shown or recorded here while it is off. A Super admin can turn it on in Live features after the checks in docs/phase-5/ACTIVITY.md. Members and the existing safety queues work as before." />;
  }
  if (!status.named) return <SwitchedOff title="A named team account is needed" text="Member records open only for a named team account, so that every read is recorded against a person. The console key cannot open them." />;
  const go = (next: Open) => { setTrail((t) => (open ? [...t, open] : t)); setOpen(next); };
  const back = () => { setOpen(trail[trail.length - 1] || null); setTrail((t) => t.slice(0, -1)); };
  const nav = { perms, status, onMember: (id: string) => go({ kind: 'member', id }), onPair: (id: string) => go({ kind: 'pair', id }), onChat: (id: string) => go({ kind: 'chat', id }), onOpenCase };
  return (
    <View style={{ gap: space.lg }}>
      {open ? <TopOnOpen key={`${open.kind}:${open.id}`} /> : null}
      {open ? <Button title={trail.length ? 'Back' : 'Back to the directory'} variant="ghost" size="sm" full={false} icon="arrow-back" onPress={back} /> : null}
      {!open ? <Directory {...nav} /> : open.kind === 'member' ? <MemberView key={open.id} id={open.id} {...nav} />
        : open.kind === 'pair' ? <PairView key={open.id} id={open.id} {...nav} /> : <ChatView key={open.id} id={open.id} {...nav} />}
    </View>
  );
}

/** Brings the opened record's top into view (see useTopOnOpen). */
function TopOnOpen() {
  const ref = useTopOnOpen();
  return <View ref={ref} />;
}

type Nav = { perms: string[]; status: ActivityStatus; onMember: (id: string) => void; onPair: (id: string) => void; onChat: (id: string) => void; onOpenCase?: (ref: string) => void };
const vocabOf = (st: ActivityStatus): Vocab => ({ priorities: st.priorities, purposes: st.purposes, outcomes: st.outcomes, states: st.states, categories: st.categories, teams: st.teams, roles: st.roles });

function flagWords(f?: FlagSummary | ObjectFlags | null) {
  if (!f) return 'Not known';
  const parts = [f.open ? `${f.open} open incident${f.open === 1 ? '' : 's'}${f.highest ? `, highest ${PRIORITY_WORDS[f.highest as CasePriority]}` : ''}` : 'No open incident'];
  if ('earlier' in f && f.earlier) parts.push(`${f.earlier} earlier`);
  if ('support' in f && f.support) parts.push(`asked for support ${f.support} time${f.support === 1 ? '' : 's'}`);
  return parts.join(' · ');
}
const name = (p?: ActPerson | null) => (p ? p.name || (p.unavailable ? 'Account no longer available' : 'No name') : 'Unknown');
const FLAG_OPTIONS = [
  { value: 'all', label: 'Everyone' }, { value: 'flagged', label: 'With an open incident' }, { value: 'unflagged', label: 'Without an open incident' }, { value: 'history', label: 'With a closed incident' },
];
const BY_WORDS: Record<string, string> = {
  member: 'Found by member id.', pair: 'That id is a match or a conversation: both people are shown.', message: 'That id is a message: both people in its conversation are shown.',
  case: 'That is an incident number: the people linked to it are shown.', name: 'Names that contain what you typed.',
};

// ---------------- Directory ----------------

function Directory(props: Nav) {
  const [scope, setScope] = useState<'members' | 'matches' | 'conversations'>('members');
  const h = props.status.health;
  return (
    <>
      {h && h.status !== 'ok' ? <Gap text="Incident coverage is incomplete, so 'No open incident' below may be out of date. See Flags & cases > Sources and coverage." /> : null}
      <UnderlineTabs value={scope} onChange={setScope} options={[{ key: 'members', label: 'All members' }, { key: 'matches', label: 'All matches' }, { key: 'conversations', label: 'All conversations' }]} />
      {scope === 'members' ? <MemberDirectory {...props} /> : <PairDirectory key={scope} scope={scope} {...props} />}
    </>
  );
}

function usePaged<T>(load: (cursor: string | null) => Promise<{ items: T[]; total: number; next: string | null; by?: string | null }>, deps: any[]) {
  const first = useLoad(() => load(null), deps);
  const paged = useMore<T>(first.data);
  const { busy, run } = useAct();
  const loadMore = async () => {
    if (!paged.next) return;
    const cursor = paged.next;
    const p = await run(() => load(cursor));
    if (p) paged.add(p);
  };
  return { ...first, items: paged.items, next: paged.next, busy, loadMore };
}

function MemberDirectory({ onMember }: Nav) {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [flag, setFlag] = useState<'all' | 'flagged' | 'unflagged' | 'history'>('all');
  const list = usePaged<ActMemberRow>((cursor) => ActivityApi.searchMembers({ q: q || undefined, status: status || undefined, flag, cursor }), [q, status, flag]);
  const submit = () => setQ(text.trim());
  return (
    <>
      <Card>
        <TextField label="Search" value={text} onChangeText={setText} onSubmitEditing={submit} returnKeyType="search" autoCapitalize="none"
          placeholder="Part of a name, or an exact member, match, conversation, message or incident id" helper="What you type is not saved or logged." />
        <Row wrap>
          <Button title="Search" size="sm" full={false} onPress={submit} />
          {q ? <Button title="Clear" variant="ghost" size="sm" full={false} onPress={() => { setText(''); setQ(''); }} /> : null}
        </Row>
        <View style={[s.filters, { marginTop: space.md }]}>
          <View style={s.filter}><SelectField label="Account" value={status} onChange={setStatus} options={[{ value: '', label: 'Any' }, { value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }, { value: 'deactivated', label: 'Deactivated' }]} /></View>
          <View style={s.filter}><SelectField label="Incidents" value={flag} onChange={(v) => setFlag(v as any)} options={FLAG_OPTIONS} /></View>
        </View>
      </Card>
      {list.loading && !list.data ? <Loading /> : list.error && !list.data ? <ErrorState title="Members could not be loaded" message={`${list.error} This is not an empty list.`} onRetry={list.reload} /> : list.data ? (
        <Card>
          <Text style={s.small}>{list.data.by ? `${BY_WORDS[list.data.by] || ''} ` : ''}Showing {list.items.length} of {list.data.total}, newest accounts first.</Text>
          {!list.items.length ? <EmptyState icon="people-outline" title={q ? 'No member matches this' : 'No members'} /> : list.items.map((m) => (
            <Pressable key={m.id} onPress={() => onMember(m.id)} accessibilityRole="button" accessibilityLabel={`Open ${m.name || 'member'}`} style={({ hovered }: any) => [s.row, hovered && { backgroundColor: colors.bg }]}>
              <View style={s.rowHead}>
                <Text style={s.strong}>{m.name || 'No name'}</Text>
                {m.status !== 'active' ? <Text style={[s.small, { color: colors.danger }]}>{m.status}</Text> : null}
                {m.team ? <Text style={s.small}>Team: {m.team.replace(/_/g, ' ')}</Text> : null}
                {m.flags?.open ? <PriorityText p={(m.flags.highest || 'P3') as CasePriority} /> : null}
              </View>
              <Text style={s.small}>Joined {day(m.joinedAt)}{m.lastActiveAt ? ` · active ${day(m.lastActiveAt)}` : ''} · {m.connections} connection{m.connections === 1 ? '' : 's'} · {m.messagesSent} message{m.messagesSent === 1 ? '' : 's'} sent · {flagWords(m.flags)}</Text>
            </Pressable>
          ))}
          {list.next ? <Button title="Show more" variant="ghost" size="sm" full={false} loading={list.busy} onPress={list.loadMore} style={{ marginTop: space.md }} /> : null}
        </Card>
      ) : null}
    </>
  );
}

function PairDirectory({ scope, onPair, onChat }: Nav & { scope: 'matches' | 'conversations' }) {
  const [f, setF] = useState<{ status: string; mode: string; flag: string; from: string; to: string; member: string }>({ status: '', mode: '', flag: 'all', from: '', to: '', member: '' });
  const q = { status: f.status || undefined, mode: f.mode || undefined, flag: f.flag as any, from: istDay(f.from), to: istDay(f.to), member: ID_RE.test(f.member) ? f.member : undefined };
  const list = usePaged<ActPairRow>((cursor) => ActivityApi.searchPairs({ scope, ...q, cursor }), [scope, JSON.stringify(q)]);
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v.trim() }));
  const conversations = scope === 'conversations';
  return (
    <>
      <Card>
        <View style={s.filters}>
          <View style={s.filter}><SelectField label="State" value={f.status} onChange={set('status')} options={[{ value: '', label: 'Any' }, { value: 'active', label: 'Active' }, { value: 'paused', label: 'Paused' }, { value: 'closed', label: 'Closed' }]} /></View>
          <View style={s.filter}><SelectField label="Kind" value={f.mode} onChange={set('mode')} options={[{ value: '', label: 'Any' }, { value: 'setu', label: 'Setu journey' }, { value: 'friends', label: 'Friends' }, { value: 'casual', label: 'Casual' }]} /></View>
          <View style={s.filter}><SelectField label="Incidents" value={f.flag} onChange={set('flag')} options={FLAG_OPTIONS.filter((o) => o.value !== 'history')} /></View>
          <View style={s.filter}><TextField label={conversations ? 'Last message from (YYYY-MM-DD, IST)' : 'Connected from (YYYY-MM-DD, IST)'} value={f.from} onChangeText={set('from')} placeholder="2026-12-24" /></View>
          <View style={s.filter}><TextField label="Before (YYYY-MM-DD, IST)" value={f.to} onChangeText={set('to')} placeholder="2027-01-31" /></View>
          <View style={s.filter}><TextField label="One member's id" value={f.member} onChangeText={set('member')} autoCapitalize="none" placeholder="24 letters and numbers" /></View>
        </View>
      </Card>
      {list.loading && !list.data ? <Loading /> : list.error && !list.data ? <ErrorState title="The list could not be loaded" message={`${list.error} This is not an empty list.`} onRetry={list.reload} /> : list.data ? (
        <Card>
          <Text style={s.small}>Showing {list.items.length} of {list.data.total}, {conversations ? 'latest message first' : 'newest first'}. {conversations ? 'Only conversations with at least one message are listed.' : ''}</Text>
          {!list.items.length ? <EmptyState icon={conversations ? 'chatbubbles-outline' : 'people-outline'} title={conversations ? 'No conversations match' : 'No matches match these filters'} /> : list.items.map((p) => (
            <Pressable key={p.connectionId} onPress={() => (conversations && p.chatId ? onChat(p.chatId) : onPair(p.connectionId))} accessibilityRole="button" style={({ hovered }: any) => [s.row, hovered && { backgroundColor: colors.bg }]}>
              <View style={s.rowHead}>
                <Text style={s.strong}>{name(p.people[0])} and {name(p.people[1])}</Text>
                <Text style={s.small}>{MODE_WORDS[p.mode] || p.mode} · {STATE_WORDS[p.state] || p.state}</Text>
                {p.flags.open ? <PriorityText p={(p.flags.highest || 'P3') as CasePriority} /> : null}
              </View>
              <Text style={s.small}>
                Connected {day(p.connectedAt)}{p.closedAt ? ` · closed ${day(p.closedAt)}` : ''} · {p.messages.total ? `${p.messages.total} messages (${p.messages.a} and ${p.messages.b}), last ${stamp(p.messages.lastAt)}` : 'No messages exchanged'}
                {p.messages.flagged ? ` · ${p.messages.flagged} a safety rule matched` : ''}{p.flags.refs.length ? ` · ${p.flags.refs.join(', ')}` : ''}
              </Text>
            </Pressable>
          ))}
          {list.next ? <Button title="Show more" variant="ghost" size="sm" full={false} loading={list.busy} onPress={list.loadMore} style={{ marginTop: space.md }} /> : null}
        </Card>
      ) : null}
    </>
  );
}

// ---------------- One member ----------------

type MTab = 'summary' | 'timeline' | 'matches' | 'conversations' | 'account' | 'incidents' | 'access';

function MemberView({ id, perms, status, onPair, onChat, onOpenCase }: Nav & { id: string }) {
  const sum = useLoad(() => ActivityApi.summary(id), [id]);
  const [tab, setTab] = useState<MTab>('summary');
  const [flagging, setFlagging] = useState(false);
  const { wide } = useLayout();
  if (sum.loading && !sum.data) return <Loading />;
  if (sum.error && !sum.data) return <ErrorState message={sum.error} onRetry={sum.reload} />;
  const d = sum.data!;
  const m = d.member;
  const tabs: { key: MTab; label: string }[] = [
    { key: 'summary', label: 'Summary' }, { key: 'timeline', label: 'Timeline' }, { key: 'matches', label: 'Matches' }, { key: 'conversations', label: 'Conversations' },
    { key: 'account', label: 'Account and activity' }, ...(perms.includes('cases.view') ? [{ key: 'incidents' as MTab, label: 'Incidents' }] : []), { key: 'access', label: 'Access history' },
  ];
  return (
    <>
      <Card>
        <View style={s.rowHead}>
          <Text style={[s.h, { marginBottom: 0 }]}>{m.name || 'No name'}</Text>
          <Text style={[s.small, m.status !== 'active' && { color: colors.danger }]}>{m.status}</Text>
          {m.team ? <Text style={s.small}>Team: {m.team.replace(/_/g, ' ')}</Text> : null}
        </View>
        <Text style={[s.small, { marginTop: 4 }]}>Member id {m.id} · joined {stamp(m.joinedAt)}{m.lastActiveAt ? ` · last active ${stamp(m.lastActiveAt)}` : ''}</Text>
        <Text style={[s.body, { marginTop: 6 }]}>{flagWords(d.flags)}{d.flags.roles.length ? ` · as ${d.flags.roles.map((r) => (ROLE_WORDS[r] || r).toLowerCase()).join(', ')}` : ''}</Text>
        {d.restricted.map((r) => <Text key={r} style={s.small}>Not shown to you: {r}.</Text>)}
        {perms.includes('cases.work') ? <Button title="Flag for review" variant="outline" size="sm" full={false} icon="flag-outline" onPress={() => setFlagging(true)} style={{ marginTop: space.md }} /> : null}
      </Card>
      <UnderlineTabs value={tab} onChange={setTab} options={tabs} wrap={wide} />
      {tab === 'summary' ? <SummaryTab id={id} initial={d} /> : null}
      {tab === 'timeline' ? <TimelineTab id={id} onOpenCase={onOpenCase} onChat={onChat} onPair={onPair} /> : null}
      {tab === 'matches' ? <MatchesTab id={id} onPair={onPair} onChat={onChat} /> : null}
      {tab === 'conversations' ? <ConversationsTab id={id} onChat={onChat} /> : null}
      {tab === 'account' ? <AccountTab id={id} /> : null}
      {tab === 'incidents' ? <IncidentsTab type="member" id={id} onOpenCase={onOpenCase} /> : null}
      {tab === 'access' ? <AccessTab id={id} /> : null}
      {flagging ? <FlagSheet objectType="member" objectId={id} status={status} onClose={() => setFlagging(false)} onDone={(ref) => { setFlagging(false); sum.reload(); if (onOpenCase) onOpenCase(ref); }} /> : null}
    </>
  );
}

const COUNT_WORDS: [string, string][] = [
  ['connections', 'Connections'], ['requestsSent', 'Interests sent'], ['requestsReceived', 'Interests received'], ['conversations', 'Conversations with messages'],
  ['messagesSent', 'Messages sent'], ['messagesReceived', 'Messages received'], ['blocksMade', 'People they blocked'], ['blockedBy', 'Blocked by'],
  ['reportsMade', 'Reports they made'], ['reportsAbout', 'Reports about them'], ['appeals', 'Requests for review'], ['actions', 'Team actions'],
];

function SummaryTab({ id, initial }: { id: string; initial: any }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const q = { from: istDay(from), to: istDay(to) };
  const ranged = useLoad(() => (q.from || q.to ? ActivityApi.summary(id, q) : Promise.resolve(null)), [id, q.from, q.to]);
  const d = ranged.data || initial;
  return (
    <>
      <Card>
        <Text style={s.h}>Account</Text>
        <Line label="Email confirmed" value={d.member.emailVerified ? 'Yes' : 'No'} />
        <Line label="Profile finished" value={d.member.onboardingCompleted ? 'Yes' : 'No'} />
        {Object.entries(d.verification as Record<string, { status: string; at: string }>).map(([type, v]) => <Line key={type} label={`Verification: ${type}`} value={`${v.status.replace(/_/g, ' ')} · ${day(v.at)}`} />)}
        <Line label="History here starts" value={`${stamp(d.coverage.from)}. ${d.coverage.note}`} last />
      </Card>
      <Card>
        <Text style={s.h}>Counts</Text>
        <View style={[s.filters, { marginBottom: space.md }]}>
          <View style={s.filter}><TextField label="From (YYYY-MM-DD, IST)" value={from} onChangeText={(v) => setFrom(v.trim())} placeholder="2026-12-24" /></View>
          <View style={s.filter}><TextField label="Before (YYYY-MM-DD, IST)" value={to} onChangeText={(v) => setTo(v.trim())} placeholder="2027-01-31" /></View>
        </View>
        {ranged.error ? <ErrorState title="The period could not be loaded" message={ranged.error} onRetry={ranged.reload} /> : null}
        {COUNT_WORDS.map(([k, label], i) => {
          const life = d.lifetime[k];
          const inRange = d.filtered ? d.filtered[k] : undefined;
          const value = life === null ? 'Shown only with Reporter identities' : `${life} in all${inRange !== undefined && inRange !== null ? ` · ${inRange} in the period` : ''}`;
          return <Line key={k} label={label} value={value} last={i === COUNT_WORDS.length - 1} />;
        })}
        <Text style={[s.small, { marginTop: space.md }]}>Refreshed {stamp(d.refreshedAt)}. Counts cover what this database holds; they are not a judgement of the member.</Text>
      </Card>
      <Card>
        <Text style={s.h}>Not recorded</Text>
        {d.coverage.notRecorded.map((x: string) => <Text key={x} style={s.small}>{x}</Text>)}
      </Card>
    </>
  );
}

const TIMELINE_TYPES: { key: string; label: string }[] = [
  { key: 'matches', label: 'Matches' }, { key: 'chats', label: 'Conversations' }, { key: 'safety', label: 'Safety' }, { key: 'account', label: 'Account' },
  { key: 'pen', label: 'Pen' }, { key: 'events', label: 'Events' }, { key: 'support', label: 'Support' },
];

function TimelineTab({ id, onOpenCase, onChat, onPair }: { id: string; onOpenCase?: (ref: string) => void; onChat: (id: string) => void; onPair: (id: string) => void }) {
  const [types, setTypes] = useState<string[]>(TIMELINE_TYPES.map((t) => t.key));
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const q = { from: istDay(from), to: istDay(to), types: types.length === TIMELINE_TYPES.length ? undefined : types.join(',') };
  const first = useLoad(() => ActivityApi.timeline(id, q), [id, JSON.stringify(q)]);
  const paged = useMore<ActEvent>(first.data);
  const next = paged.next;
  const { busy, run } = useAct();
  const toggle = (k: string) => setTypes((t) => (t.includes(k) ? t.filter((x) => x !== k) : [...t, k]));
  const items = paged.items;
  return (
    <>
      <Card>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{TIMELINE_TYPES.map((t) => <Chip key={t.key} label={t.label} selected={types.includes(t.key)} onPress={() => toggle(t.key)} />)}</View>
        <View style={[s.filters, { marginTop: space.md }]}>
          <View style={s.filter}><TextField label="From (YYYY-MM-DD, IST)" value={from} onChangeText={(v) => setFrom(v.trim())} placeholder="2026-12-24" /></View>
          <View style={s.filter}><TextField label="Before (YYYY-MM-DD, IST)" value={to} onChangeText={(v) => setTo(v.trim())} placeholder="2027-01-31" /></View>
        </View>
      </Card>
      {!types.length ? <Card><Text style={s.small}>Choose at least one kind of event.</Text></Card> : first.loading && !first.data ? <Loading /> : first.error && !first.data ? <ErrorState title="The timeline could not be loaded" message={`${first.error} This is not an empty history.`} onRetry={first.reload} /> : (
        <Card>
          {!items.length ? <EmptyState icon="time-outline" title="Nothing recorded in this period" text="Earlier records are unavailable before the history start shown in the summary." /> : items.map((e) => (
            <View key={e.key} style={s.row}>
              <View style={s.rowHead}>
                <Text style={s.strong}>{e.action}</Text>
                {e.priority ? <PriorityText p={e.priority} /> : null}
              </View>
              <Text style={s.small}>
                {stamp(e.at)}{e.counterpart ? ` · with ${name(e.counterpart)}` : e.counterpartRestricted ? ' · who: shown only with Reporter identities' : ''}{e.origin ? ` · ${MODE_WORDS[e.origin] || e.origin.replace(/_/g, ' ')}` : ''}{e.outcome ? ` · ${e.outcome.replace(/_/g, ' ')}` : ''}
              </Text>
              {e.objectType === 'case' && onOpenCase ? <Text style={s.link} onPress={() => onOpenCase(e.objectId)} accessibilityRole="link">Open {e.objectId}</Text> : null}
              {e.objectType === 'chat' || (e.objectType === 'message' && e.chatId) ? <Text style={s.link} onPress={() => onChat(e.chatId || e.objectId)} accessibilityRole="link">Open the conversation record</Text> : null}
              {e.objectType === 'connection' ? <Text style={s.link} onPress={() => onPair(e.objectId)} accessibilityRole="link">Open the match</Text> : null}
            </View>
          ))}
          {next ? <Button title="Older" variant="ghost" size="sm" full={false} loading={busy} onPress={async () => { const p = await run(() => ActivityApi.timeline(id, { ...q, cursor: next })); if (p) paged.add(p); }} style={{ marginTop: space.md }} /> : null}
          <Text style={s.h2}>Not in this timeline</Text>
          {(first.data?.notRecorded || []).map((x) => <Text key={x} style={s.small}>{x}</Text>)}
          {(first.data?.restricted || []).map((x) => <Text key={x} style={s.small}>Not shown to you: {x}</Text>)}
        </Card>
      )}
    </>
  );
}

function MatchesTab({ id, onPair, onChat }: { id: string; onPair: (id: string) => void; onChat: (id: string) => void }) {
  const l = useLoad(() => ActivityApi.matches(id), [id]);
  if (l.loading && !l.data) return <Loading />;
  if (l.error && !l.data) return <ErrorState title="Matches could not be loaded" message={`${l.error} This is not an empty list.`} onRetry={l.reload} />;
  const d = l.data!;
  return (
    <Card>
      <Text style={s.small}>{d.total} person{d.total === 1 ? '' : 's'}: interests, connections, blocks and passes, latest first.{d.truncated ? ' Only the latest 500 of each kind are read; older ones are not shown.' : ''}</Text>
      {!d.items.length ? <EmptyState icon="people-outline" title="No matches yet" /> : d.items.map((x) => (
        <View key={x.personId} style={s.row}>
          <View style={s.rowHead}>
            <Text style={s.strong}>{name(x.person)}</Text>
            {x.connection ? <Text style={s.small}>{MODE_WORDS[x.connection.mode] || x.connection.mode} · {STATE_WORDS[x.connection.status] || x.connection.status}</Text> : <Text style={s.small}>Not connected</Text>}
            {x.flags.open ? <PriorityText p={(x.flags.highest || 'P3') as CasePriority} /> : null}
          </View>
          {x.requests.map((r) => <Text key={r.id} style={s.small}>Interest {r.direction} {stamp(r.at)} · {MODE_WORDS[r.mode] || r.mode} · {r.status}{r.answeredAt ? ` ${stamp(r.answeredAt)}` : ''}</Text>)}
          {x.connection ? (
            <>
              <Text style={s.small}>
                Connected {stamp(x.connection.connectedAt)}{x.connection.pausedAt ? ` · paused ${stamp(x.connection.pausedAt)}` : ''}{x.connection.closedAt ? ` · closed ${stamp(x.connection.closedAt)}` : ''}
                {' · '}{x.connection.messages.total ? `${x.connection.messages.total} messages (${x.connection.messages.mine} from them, ${x.connection.messages.theirs} to them)` : 'No messages exchanged'}
                {x.connection.messages.flagged ? ` · ${x.connection.messages.flagged} a safety rule matched` : ''}
              </Text>
              {x.connection.episodes.length ? <Text style={s.small}>Match episodes: {x.connection.episodes.map((e) => `${e.number} (${day(e.startedAt)}${e.endedAt ? ` to ${day(e.endedAt)}` : ', current'})`).join(', ')}</Text> : null}
            </>
          ) : null}
          {x.blocks.byMember || x.blocks.byCounterpart ? <Text style={s.small}>{x.blocks.byMember ? `They blocked this person ${day(x.blocks.byMember)}. ` : ''}{x.blocks.byCounterpart ? `Blocked by this person ${day(x.blocks.byCounterpart)}.` : ''}</Text> : null}
          {x.passes.byMember || x.passes.byCounterpart ? <Text style={s.small}>{x.passes.byMember ? `Passed ${day(x.passes.byMember)}. ` : ''}{x.passes.byCounterpart ? `This person passed ${day(x.passes.byCounterpart)}.` : ''}</Text> : null}
          {x.connection ? (
            <View style={s.actions}>
              <Text style={s.link} onPress={() => onPair(x.connection!.id)} accessibilityRole="link">Open the match</Text>
              {x.connection.chatId ? <Text style={s.link} onPress={() => onChat(x.connection!.chatId!)} accessibilityRole="link">Open the conversation record</Text> : null}
            </View>
          ) : null}
        </View>
      ))}
      <Text style={s.h2}>Not recorded</Text>
      {d.notRecorded.map((x) => <Text key={x} style={s.small}>{x}</Text>)}
    </Card>
  );
}

function ConversationsTab({ id, onChat }: { id: string; onChat: (id: string) => void }) {
  const l = useLoad(() => ActivityApi.conversations(id), [id]);
  if (l.loading && !l.data) return <Loading />;
  if (l.error && !l.data) return <ErrorState title="Conversations could not be loaded" message={`${l.error} This is not an empty list.`} onRetry={l.reload} />;
  const d = l.data!;
  return (
    <>
      <Card>
        <Text style={s.h}>Channels</Text>
        {d.channels.map((c) => <Line key={c.channel} label={c.label} value={`${c.conversations} conversation${c.conversations === 1 ? '' : 's'}${c.lastAt ? `, last ${stamp(c.lastAt)}` : ''}${c.note ? ` · ${c.note}` : ''}`} />)}
        <Text style={[s.small, { marginTop: space.md }]}>{d.note}</Text>
      </Card>
      <Card>
        {d.truncated ? <Text style={s.small}>Only the latest 500 are listed.</Text> : null}
        {!d.items.length ? <EmptyState icon="chatbubbles-outline" title="No conversations" text="No messages exchanged." /> : d.items.map((c) => (
          <Pressable key={c.chatId} onPress={() => onChat(c.chatId)} accessibilityRole="button" style={({ hovered }: any) => [s.row, hovered && { backgroundColor: colors.bg }]}>
            <View style={s.rowHead}>
              <Text style={s.strong}>{name(c.counterpart)}</Text>
              <Text style={s.small}>{MODE_WORDS[c.mode] || c.mode} · {STATE_WORDS[c.state] || c.state}</Text>
              {c.flags.open ? <PriorityText p={(c.flags.highest || 'P3') as CasePriority} /> : null}
            </View>
            <Text style={s.small}>
              {c.messages.total ? `${c.messages.total} messages (${c.messages.mine} from them, ${c.messages.theirs} to them) · ${stamp(c.startedAt)} to ${stamp(c.lastAt)}` : 'No messages exchanged'}
              {c.messages.flagged ? ` · ${c.messages.flagged} a safety rule matched` : ''}{c.reports === null ? '' : c.reports ? ` · ${c.reports} report${c.reports === 1 ? '' : 's'}` : ''}{c.flags.refs.length ? ` · ${c.flags.refs.join(', ')}` : ''}
            </Text>
          </Pressable>
        ))}
        {d.items.some((c) => c.reports === null) ? <Text style={[s.small, { marginTop: space.md }]}>Report counts for a conversation are shown only with Reporter identities, because they can say who reported.</Text> : null}
      </Card>
    </>
  );
}

function AccountTab({ id }: { id: string }) {
  const l = useLoad(() => ActivityApi.account(id), [id]);
  if (l.loading && !l.data) return <Loading />;
  if (l.error && !l.data) return <ErrorState message={l.error} onRetry={l.reload} />;
  const d = l.data!;
  const list = (title: string, rows: string[], empty: string) => (
    <>
      <Text style={s.h2}>{title}</Text>
      {rows.length ? rows.map((r, i) => <Text key={i} style={s.small}>{r}</Text>) : <Text style={s.small}>{empty}</Text>}
    </>
  );
  return (
    <Card>
      <Line label="Status" value={d.account.status} />
      <Line label="Authenticator" value={d.account.authenticatorSince ? `Since ${day(d.account.authenticatorSince)}` : 'Not set up'} last />
      {list('Profile photos', d.photos.map((p: any) => `${p.count} ${p.moderation.replace(/_/g, ' ')}, latest ${day(p.lastAt)}`), 'None')}
      {list('Verifications', d.verifications.map((v: any) => `${v.type}: ${v.status.replace(/_/g, ' ')} · ${day(v.at)}`), 'None')}
      {list('Discovery', d.discovery.map((x: any) => `${x.type.replace(/_/g, ' ')}: ${x.count}, latest ${day(x.lastAt)}`), 'Nothing recorded')}
      {list('Pen', [...d.pen.published.map((p: any) => `${p.kind}: ${p.title || 'Untitled'} · ${day(p.at)}`), `${d.pen.responses} visible response${d.pen.responses === 1 ? '' : 's'}`], 'Nothing published')}
      {list('Events', d.events.map((e: any) => `Registration ${e.status} · ${day(e.at)}`), 'None')}
      {list('Membership', d.membership.map((x: any) => `${x.source}: ${x.status}, ${day(x.startsAt)} to ${x.endsAt ? day(x.endsAt) : 'open'}`), 'None')}
      {list('Support', d.support.map((t: any) => `${t.kind || t.category}: ${t.status} · ${day(t.at)}`), 'None')}
      {list('Requests for review', d.appeals.map((x: any) => `${x.type}: ${x.status} · ${day(x.at)}${x.decidedAt ? `, decided ${day(x.decidedAt)}` : ''}`), 'None')}
      {list('Team actions', d.actions.map((x: any) => `${x.action}${x.guideline ? ` (${x.guideline})` : ''}: ${x.status} · ${day(x.at)}`), 'None')}
      {list('Not recorded', d.notRecorded, '')}
    </Card>
  );
}

function IncidentsTab({ type, id, onOpenCase }: { type: string; id: string; onOpenCase?: (ref: string) => void }) {
  const l = useLoad(() => ActivityApi.forObject(type, id), [type, id]);
  if (l.loading && !l.data) return <Loading />;
  if (l.error && !l.data) return <ErrorState title="Incidents could not be loaded" message={`${l.error} This does not mean there are none.`} onRetry={l.reload} />;
  const items: CaseRow[] = l.data!.items;
  return (
    <Card>
      {!items.length ? <EmptyState icon="shield-checkmark-outline" title="No incidents linked" text="A link to an incident is not a finding; a closed incident shows its decision." /> : items.map((r) => <CaseRowView key={r.ref} r={r} onPress={() => onOpenCase?.(r.ref)} />)}
    </Card>
  );
}

function AccessTab({ id }: { id: string }) {
  const first = useLoad(() => ActivityApi.access(id), [id]);
  const paged = useMore<ActAccessRow, number>(first.data);
  const next = paged.next;
  const { busy, run } = useAct();
  if (first.loading && !first.data) return <Loading />;
  if (first.error && !first.data) return <ErrorState message={first.error} onRetry={first.reload} />;
  const items = paged.items;
  return (
    <Card>
      <Text style={s.body}>Who opened this member’s records, when, why and with what result, including refusals and transcript pages. Your own reads are here too.</Text>
      {items.map((r) => (
        <View key={r.seq} style={s.row}>
          <Text style={s.body}>{r.actor} · {r.action.replace(/_/g, ' ')} · <Text style={r.result.startsWith('denied') ? { color: colors.danger } : undefined}>{r.result.replace(/_/g, ' ')}</Text></Text>
          <Text style={s.small}>{stamp(r.at)}{r.purpose ? ` · ${r.purpose.replace(/_/g, ' ')}` : ''}{r.objectType ? ` · ${r.objectType.replace(/_/g, ' ')}` : ''}</Text>
        </View>
      ))}
      {next ? <Button title="Older" variant="ghost" size="sm" full={false} loading={busy} onPress={async () => { const p = await run(() => ActivityApi.access(id, next)); if (p) paged.add(p); }} style={{ marginTop: space.md }} /> : null}
    </Card>
  );
}

// ---------------- A match and a conversation ----------------

const side = (x: 'a' | 'b' | null | undefined, a: ActPerson, b: ActPerson) => (x === 'a' ? name(a) : x === 'b' ? name(b) : 'unknown');

function Incidents({ items, onOpenCase, status }: { items: ActIncidentRef[]; onOpenCase?: (ref: string) => void; status: ActivityStatus }) {
  if (!items.length) return <Text style={s.small}>No incident is linked.</Text>;
  return (
    <>
      {items.map((i) => (
        <Text key={i.ref} style={[s.link, { paddingVertical: 4 }]} onPress={() => onOpenCase?.(i.ref)} accessibilityRole="link">
          {i.ref} · {PRIORITY_WORDS[i.priority]} · {status.states[i.state] || i.state}{i.resolution ? ` (${status.outcomes[i.resolution] || i.resolution})` : ''} · {status.categories[i.category] || i.category}
        </Text>
      ))}
    </>
  );
}

function ReadButton({ chatId, incidents, perms, status, onGranted }: { chatId: string | null; incidents: ActIncidentRef[]; perms: string[]; status: ActivityStatus; onGranted: (g: ReviewGrant) => void }) {
  const [asking, setAsking] = useState(false);
  const open = incidents.filter((i) => i.state !== 'resolved');
  if (!chatId || !perms.includes('activity.transcripts')) return null;
  if (!status.switches.transcript_review) return <Text style={[s.small, { marginTop: space.md }]}>Transcript review is off, so this conversation cannot be read.</Text>;
  if (!open.length) return <Text style={[s.small, { marginTop: space.md }]}>Reading a conversation needs an open incident that covers it. A conversation id alone, or a flag by the team, does not open it.</Text>;
  return (
    <>
      <Button title="Read the conversation" variant="outline" size="sm" full={false} icon="lock-open-outline" onPress={() => setAsking(true)} style={{ marginTop: space.md }} />
      {asking ? <ReviewRequestSheet visible onClose={() => setAsking(false)} chatId={chatId} vocab={vocabOf(status)} incidents={open.map((i) => ({ ref: i.ref, label: `${i.ref} · ${status.categories[i.category] || i.category}` }))} onGranted={(g) => { setAsking(false); onGranted(g); }} /> : null}
    </>
  );
}

function PairView({ id, perms, status, onMember, onChat, onOpenCase }: Nav & { id: string }) {
  const l = useLoad(() => ActivityApi.pair(id), [id]);
  const [grant, setGrant] = useState<ReviewGrant | null>(null);
  const [flagging, setFlagging] = useState(false);
  if (l.loading && !l.data) return <Loading />;
  if (l.error && !l.data) return <ErrorState message={l.error} onRetry={l.reload} />;
  const p = l.data!;
  const { a, b } = p.people;
  return (
    <>
      <Card>
        <Text style={s.h}>{name(a)} and {name(b)}</Text>
        <Line label="Kind" value={`${MODE_WORDS[p.mode] || p.mode}${p.stage ? ` · stage ${p.stage}` : ''}`} />
        <Line label="State" value={STATE_WORDS[p.status] || p.status} />
        <Line label="Connected" value={stamp(p.connectedAt)} />
        {p.pausedAt ? <Line label="Paused" value={`${stamp(p.pausedAt)} by ${side(p.pausedBy, a, b)}`} /> : null}
        {p.closedAt ? <Line label="Closed" value={`${stamp(p.closedAt)} by ${side(p.closedBy, a, b)}`} /> : null}
        <Line label="Messages" value={p.messages.total ? `${p.messages.total}: ${p.messages.a} from ${name(a)}, ${p.messages.b} from ${name(b)} · ${stamp(p.messages.firstAt)} to ${stamp(p.messages.lastAt)}` : 'No messages exchanged'} />
        <Line label="A safety rule matched" value={String(p.messages.flagged)} last />
        <View style={s.actions}>
          {!a.unavailable ? <Text style={s.link} onPress={() => onMember(a.id)} accessibilityRole="link">Open {name(a)}</Text> : null}
          {!b.unavailable ? <Text style={s.link} onPress={() => onMember(b.id)} accessibilityRole="link">Open {name(b)}</Text> : null}
          {p.chatId ? <Text style={s.link} onPress={() => onChat(p.chatId!)} accessibilityRole="link">Open the conversation record</Text> : null}
        </View>
        {perms.includes('cases.work') ? <Button title="Flag for review" variant="outline" size="sm" full={false} icon="flag-outline" onPress={() => setFlagging(true)} style={{ marginTop: space.md }} /> : null}
      </Card>
      <Card>
        <Text style={s.h}>History</Text>
        {p.requests.map((r) => <Text key={r.id} style={s.small}>Interest from {side(r.from, a, b)} {stamp(r.at)} · {MODE_WORDS[r.mode] || r.mode} · {r.status}{r.answeredAt ? ` ${stamp(r.answeredAt)}` : ''}</Text>)}
        {p.episodes.map((e) => <Text key={e.number} style={s.small}>Match episode {e.number}: {stamp(e.startedAt)}{e.startedBy ? ` by ${side(e.startedBy, a, b)}` : ''}{e.endedAt ? ` to ${stamp(e.endedAt)} (${(e.endKind || 'ended').replace(/_/g, ' ')}${e.endedBy ? ` by ${side(e.endedBy, a, b)}` : ''})` : ', current'}</Text>)}
        {p.blocks.map((k, i) => <Text key={i} style={s.small}>Blocked by {side(k.by, a, b)} {stamp(k.at)}</Text>)}
        {!p.requests.length && !p.episodes.length && !p.blocks.length ? <Text style={s.small}>No other events recorded.</Text> : null}
        <Text style={s.h2}>Not recorded</Text>
        {p.notRecorded.map((x) => <Text key={x} style={s.small}>{x}</Text>)}
      </Card>
      <Card>
        <Text style={s.h}>Incidents</Text>
        <Incidents items={p.incidents} onOpenCase={onOpenCase} status={status} />
        <ReadButton chatId={p.chatId} incidents={p.incidents} perms={perms} status={status} onGranted={setGrant} />
      </Card>
      {grant ? <TranscriptViewer grantId={grant.id} onClose={() => setGrant(null)} /> : null}
      {flagging ? <FlagSheet objectType="connection" objectId={p.connectionId} status={status} onClose={() => setFlagging(false)} onDone={(ref) => { setFlagging(false); l.reload(); onOpenCase?.(ref); }} /> : null}
    </>
  );
}

function ChatView({ id, perms, status, onMember, onPair, onOpenCase }: Nav & { id: string }) {
  const l = useLoad(() => ActivityApi.conversation(id), [id]);
  const [grant, setGrant] = useState<ReviewGrant | null>(null);
  const [flagging, setFlagging] = useState(false);
  if (l.loading && !l.data) return <Loading />;
  if (l.error && !l.data) return <ErrorState message={l.error} onRetry={l.reload} />;
  const c = l.data!;
  const { a, b } = c.people;
  return (
    <>
      <Card>
        <Text style={s.h}>Conversation between {name(a)} and {name(b)}</Text>
        {c.empty ? <InfoNote icon="chatbubble-outline" text={c.empty} style={{ marginBottom: space.md }} /> : null}
        <Line label="Channel" value={c.channel} />
        <Line label="Kind" value={`${MODE_WORDS[c.mode] || c.mode} · ${STATE_WORDS[c.state] || c.state}`} />
        <Line label="Opened" value={stamp(c.createdAt)} />
        <Line label="Messages" value={c.messages.total ? `${c.messages.total}: ${c.messages.a} from ${name(a)}, ${c.messages.b} from ${name(b)} · ${stamp(c.firstMessageAt)} to ${stamp(c.lastMessageAt)}` : 'No messages exchanged'} />
        <Line label="A safety rule matched" value={String(c.messages.flagged)} />
        <Line label="Attachments" value={String(c.messages.attachments)} />
        <Line label="Reports" value={c.reports === null ? 'Shown only with Reporter identities' : c.reports.length ? c.reports.map((r) => `${r.category} (${r.status}) ${day(r.at)}`).join(' · ') : 'None'} last />
        <View style={s.actions}>
          {!a.unavailable ? <Text style={s.link} onPress={() => onMember(a.id)} accessibilityRole="link">Open {name(a)}</Text> : null}
          {!b.unavailable ? <Text style={s.link} onPress={() => onMember(b.id)} accessibilityRole="link">Open {name(b)}</Text> : null}
          <Text style={s.link} onPress={() => onPair(c.connectionId)} accessibilityRole="link">Open the match</Text>
        </View>
        <Text style={[s.small, { marginTop: space.md }]}>Message text is not shown here. It opens only through a transcript review for an open incident, for one period, with an authenticator code, and both people see the read in their access history.</Text>
        {perms.includes('cases.work') ? <Button title="Flag for review" variant="outline" size="sm" full={false} icon="flag-outline" onPress={() => setFlagging(true)} style={{ marginTop: space.md }} /> : null}
      </Card>
      <Card>
        <Text style={s.h}>Incidents</Text>
        <Incidents items={c.incidents} onOpenCase={onOpenCase} status={status} />
        <ReadButton chatId={c.chatId} incidents={c.incidents} perms={perms} status={status} onGranted={setGrant} />
      </Card>
      {grant ? <TranscriptViewer grantId={grant.id} onClose={() => setGrant(null)} /> : null}
      {flagging ? <FlagSheet objectType="chat" objectId={c.chatId} status={status} onClose={() => setFlagging(false)} onDone={(ref) => { setFlagging(false); l.reload(); onOpenCase?.(ref); }} /> : null}
    </>
  );
}

// ---------------- Flag for review ----------------

function FlagSheet({ objectType, objectId, status, onClose, onDone }: { objectType: string; objectId: string; status: ActivityStatus; onClose: () => void; onDone: (ref: string) => void }) {
  const [category, setCategory] = useState('');
  const [priority, setPriority] = useState<CasePriority>('P3');
  const [rationale, setRationale] = useState('');
  const { busy, run } = useAct();
  const cats = Object.fromEntries(Object.entries(status.categories).filter(([k]) => !['staff_access', 'monitoring'].includes(k)));
  const save = async () => {
    const r = await run(() => ActivityApi.flag({ objectType, objectId, category, rationale: rationale.trim(), priority }), 'Flagged for review');
    if (r) onDone(r.ref);
  };
  return (
    <Sheet visible onClose={onClose} title="Flag for review" maxWidth={520} focusTitle>
      <View style={{ padding: space.lg }}>
        <Text style={[s.body, { marginBottom: space.md }]}>This opens an incident for the team to look at. It is not a finding, the member is not told, and it opens nothing extra: a conversation still needs a report, a concern or a rule match before it can be read.</Text>
        <SelectField label="Reason" value={category} onChange={setCategory} options={options(cats)} />
        <SelectField label="Priority" value={priority} onChange={(v) => setPriority(v as CasePriority)} options={Object.entries(PRIORITY_WORDS).map(([value, label]) => ({ value, label }))} />
        <TextField label="What you saw" value={rationale} onChangeText={(t) => setRationale(t.slice(0, 500))} multiline counter={500} placeholder="Facts only" />
        <Button title="Flag" onPress={save} loading={busy} disabled={!category || rationale.trim().length < 3} style={{ marginTop: space.md }} />
      </View>
    </Sheet>
  );
}
