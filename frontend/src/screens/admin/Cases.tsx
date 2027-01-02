import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AdminApi, errorMessage } from '../../api';
import {
  ActAccessRow, ActivityApi, ActivityStatus, CaseAction, CaseDetail, CaseHealth, CasePriority, CaseQuery, CaseRow, CatalogueRule, NoticeCheck, NoticePreview, ReviewGrant,
  RuleEvaluation, RulePreview, SafetyConfig,
} from '../../api/activity';
import { useLoad } from '../../hooks/useAsync';
import { useLayout } from '../../hooks/useLayout';
import { colors, space } from '../../theme';
import { Button, Card, CheckRow, ConfirmDialog, EmptyState, ErrorState, FilterPills, InfoNote, Loading, Row, SelectField, Sheet, TextField, UnderlineTabs, useToast } from '../../ui';
import { Gap, ID_RE, Line, NATURE_WORDS, ORIGIN_WORDS, PRIORITY_WORDS, PriorityText, REF_RE, ROLE_WORDS, SwitchedOff, Vocab, day, dueWords, istDay, options, s, stamp, useAct, useMore, useTopOnOpen } from './activityShared';
import { ReviewRequestSheet, TranscriptViewer } from './Transcript';

/**
 * Team console > Flags & cases (backend services/activity/cases.js, notices.js, grants.js): one incident per
 * flagged item, with its sources, the people in it and their roles, its owner, clock, actions and decision.
 *
 * cases.view reads the queue; cases.work acts on incidents; cases.reporters shows who reported, asked for
 * support or witnessed, and what they wrote; cases.approve approves wider transcript periods, notices and
 * backfills; activity.audit sees staff oversight. Priority is urgency, never guilt. Closing an incident
 * never changes anyone's access: warnings, removals and suspensions stay in Reports and Members.
 */

type Tab = 'queue' | 'patterns' | 'notices' | 'rules' | 'reviews' | 'legacy' | 'sources' | 'audit' | 'settings';
const VIEWS: { key: string; label: string }[] = [
  { key: 'open', label: 'Open' }, { key: 'unassigned', label: 'Unassigned' }, { key: 'mine', label: 'Mine' }, { key: 'urgent', label: 'Urgent' }, { key: 'overdue', label: 'Overdue' },
  { key: 'escalated', label: 'Escalated' }, { key: 'concerns', label: 'Safety Centre' }, { key: 'support', label: 'Support' }, { key: 'reviewed', label: 'Reviewed' },
  { key: 'appealed', label: 'Asked to look again' }, { key: 'all', label: 'All' },
];
const GUIDELINES = [
  { value: 'money', label: 'No requests for money' }, { value: 'respect', label: 'Be respectful' }, { value: 'consent', label: 'Consent and respect' },
  { value: 'privacy', label: 'Keep it safe' }, { value: 'genuine', label: 'Be genuine' }, { value: 'adults_only', label: 'Adults only' }, { value: 'content', label: 'Appropriate photos and content' },
  { value: 'spam', label: 'No spam or advertising' }, { value: 'child_safety', label: 'Protecting children' }, { value: 'friends_only', label: 'Friends means friendship' }, { value: 'original', label: 'Share your own work' },
];
const NOTICE_STATES: Record<string, string> = {
  assessed: 'Waiting for a second person', approved: 'Approved: waiting for sending to be switched on', queued: 'Queued', delivered: 'Delivered', suppressed: 'Not sent',
  cancelled: 'Cancelled', correction_due: 'Delivered: a correction is due', corrected: 'Corrected', refused: 'Refused',
};
const GRANT_STATES: Record<string, string> = { allowed: 'Open', requested: 'Waiting for approval', ended: 'Ended', expired: 'Expired', revoked: 'Ended by the system', denied: 'Refused' };
const newKey = () => `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

export function CasesAdmin({ perms, isSuper, initialRef, onOpenMember }: { perms: string[]; isSuper: boolean; initialRef?: string; onOpenMember?: (id: string) => void }) {
  const st = useLoad(() => ActivityApi.status());
  const can = (p: string) => perms.includes(p);
  const cv = can('cases.view');
  const [tab, setTab] = useState<Tab>(cv ? 'queue' : 'audit');
  // A new initialRef remounts this console (Admin gives it as the key), so it is read only here.
  const [openRef, setOpenRef] = useState<string | null>(initialRef || null);
  const { wide } = useLayout();
  if (st.loading && !st.data) return <Loading />;
  if (st.error && !st.data) return <ErrorState message={st.error} onRetry={st.reload} />;
  const status = st.data!;
  if (!status.switches.member_activity) {
    return <SwitchedOff title="Flags & cases is off" text="Nothing is collected into incidents while it is off, and no member's records are shown. A Super admin can turn on Member activity in Live features after the checks in docs/phase-5/ACTIVITY.md. The existing Reports and Chat safety signals keep working." />;
  }
  // Each tab is shown only with the permission its requests need; the server checks the same.
  const tabs: { key: Tab; label: string }[] = [
    ...(cv ? [{ key: 'queue' as Tab, label: 'Queue' }, { key: 'patterns' as Tab, label: 'Possible patterns' }, { key: 'notices' as Tab, label: 'Notices' }, { key: 'rules' as Tab, label: 'Chat rules' }] : []),
    ...(can('activity.transcripts') || can('cases.approve') ? [{ key: 'reviews' as Tab, label: 'Transcript reviews' }] : []),
    ...(cv ? [{ key: 'legacy' as Tab, label: 'Earlier signals' }, { key: 'sources' as Tab, label: 'Sources and coverage' }] : []),
    ...(can('activity.audit') ? [{ key: 'audit' as Tab, label: 'Access log' }] : []),
    ...(cv || can('activity.view') ? [{ key: 'settings' as Tab, label: 'Settings' }] : []),
  ];
  const go = (t: Tab) => { setTab(t); setOpenRef(null); };
  return (
    <View style={{ gap: space.lg }}>
      <UnderlineTabs value={tab} onChange={go} options={tabs} wrap={wide} />
      {tab === 'queue' ? (openRef
        ? <CaseView key={openRef} refId={openRef} status={status} perms={perms} onBack={() => setOpenRef(null)} onOpen={setOpenRef} onOpenMember={onOpenMember} />
        : <QueueTab status={status} perms={perms} onOpen={setOpenRef} />) : null}
      {tab === 'patterns' ? <PatternsTab on={status.switches.safety_pattern_review} onOpen={(r) => { setTab('queue'); setOpenRef(r); }} /> : null}
      {tab === 'notices' ? <NoticesTab perms={perms} status={status} onOpen={(r) => { setTab('queue'); setOpenRef(r); }} /> : null}
      {tab === 'rules' ? <RulesTab perms={perms} /> : null}
      {tab === 'reviews' ? <ReviewsTab perms={perms} isSuper={isSuper} on={status.switches.transcript_review} /> : null}
      {tab === 'legacy' ? <LegacyTab onOpen={(r) => { setTab('queue'); setOpenRef(r); }} /> : null}
      {tab === 'sources' ? <SourcesTab perms={perms} /> : null}
      {tab === 'audit' ? <AuditTab /> : null}
      {tab === 'settings' ? <SettingsTab editable={isSuper} /> : null}
    </View>
  );
}

const vocabOf = (st: ActivityStatus): Vocab => ({ priorities: st.priorities, purposes: st.purposes, outcomes: st.outcomes, states: st.states, categories: st.categories, teams: st.teams, roles: st.roles });

// ---------------- Queue ----------------

function QueueTab({ status, perms, onOpen }: { status: ActivityStatus; perms: string[]; onOpen: (ref: string) => void }) {
  const [view, setView] = useState('open');
  const [f, setF] = useState<CaseQuery>({});
  const [filters, setFilters] = useState(false);
  const [busy, setBusy] = useState(false);
  const counts = useLoad(() => ActivityApi.caseCounts(), [view]);
  // Only complete values reach the server, so typing an id or a date does not reload the queue at every letter.
  const q: CaseQuery = {
    ...f, ref: f.ref && REF_RE.test(f.ref) ? f.ref : undefined, member: f.member && ID_RE.test(f.member) ? f.member : undefined,
    chat: f.chat && ID_RE.test(f.chat) ? f.chat : undefined, from: istDay(f.from), to: istDay(f.to),
  };
  const key = JSON.stringify(q);
  const list = useLoad(() => ActivityApi.cases({ view, ...q }), [view, key]);
  const paged = useMore<CaseRow>(list.data);
  const next = paged.next;
  const toast = useToast();
  const loadMore = async () => {
    if (!next) return;
    setBusy(true);
    try { paged.add(await ActivityApi.cases({ view, ...q, cursor: next })); } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  const set = (k: keyof CaseQuery, v: string) => setF((x) => ({ ...x, [k]: v || undefined }));
  const active = Object.values(f).filter(Boolean).length;
  const c = counts.data;
  const items = paged.items;
  return (
    <>
      {c ? (
        <View style={s.counts}>
          {[['Outstanding', c.outstanding], ['New', c.new], ['Under review', c.underReview], ['Overdue', c.overdue], ['Unassigned', c.unassigned], ['Critical', c.critical], ['Members affected', c.affectedMembers], ['Detections', c.detections]].map(([label, n]) => (
            <View key={label as string} style={s.count}><Text style={[s.countNum, label === 'Critical' && Number(n) > 0 && { color: colors.dangerStrong }]}>{String(n)}</Text><Text style={s.countLabel}>{label as string}</Text></View>
          ))}
        </View>
      ) : counts.error ? <ErrorState title="Counts are not available" message={counts.error} onRetry={counts.reload} /> : null}
      {c?.oldestUnreviewedAt ? <Text style={s.small}>Oldest new incident received {stamp(c.oldestUnreviewedAt)}. Incidents, affected members and detections are counted separately: one incident can have several detections.</Text> : null}
      <FilterPills value={view} onChange={(v) => setView(v)} options={VIEWS} />
      <Row wrap>
        <Button title={filters ? 'Hide filters' : `Filters${active ? ` (${active})` : ''}`} variant="outline" size="sm" full={false} icon="options-outline" onPress={() => setFilters((x) => !x)} />
        {active ? <Button title="Reset filters" variant="ghost" size="sm" full={false} onPress={() => setF({})} /> : null}
      </Row>
      {filters ? (
        <Card>
          <View style={s.filters}>
            <View style={s.filter}><SelectField label="Priority" value={f.priority || ''} onChange={(v) => set('priority', v)} options={[{ value: '', label: 'Any' }, ...Object.entries(PRIORITY_WORDS).map(([value, label]) => ({ value, label }))]} /></View>
            <View style={s.filter}><SelectField label="State" value={f.state || ''} onChange={(v) => set('state', v)} options={options(status.states, { value: '', label: 'Any' })} /></View>
            <View style={s.filter}><SelectField label="Category" value={f.category || ''} onChange={(v) => set('category', v)} options={options(status.categories, { value: '', label: 'Any' })} /></View>
            <View style={s.filter}><SelectField label="Team" value={f.team || ''} onChange={(v) => set('team', v)} options={options(status.teams, { value: '', label: 'Any' })} /></View>
            <View style={s.filter}><SelectField label="Source" value={f.origin || ''} onChange={(v) => set('origin', v)} options={options(ORIGIN_WORDS, { value: '', label: 'Any' })} /></View>
            <View style={s.filter}><SelectField label="Outcome" value={f.outcome || ''} onChange={(v) => set('outcome', v)} options={options(status.outcomes, { value: '', label: 'Any' })} /></View>
            <View style={s.filter}><SelectField label="Owner" value={f.owner || ''} onChange={(v) => set('owner', v)} options={[{ value: '', label: 'Anyone' }, { value: 'none', label: 'Unassigned' }]} /></View>
            <View style={s.filter}><TextField label="Incident number" value={f.ref || ''} onChangeText={(v) => set('ref', v.trim().toUpperCase())} placeholder="F-XXXXXX" autoCapitalize="characters" /></View>
            <View style={s.filter}><TextField label="Member id" value={f.member || ''} onChangeText={(v) => set('member', v.trim())} placeholder="24 letters and numbers" autoCapitalize="none" /></View>
            <View style={s.filter}><TextField label="Conversation id" value={f.chat || ''} onChangeText={(v) => set('chat', v.trim())} placeholder="24 letters and numbers" autoCapitalize="none" /></View>
            <View style={s.filter}><TextField label="Received from (YYYY-MM-DD, IST)" value={f.from || ''} onChangeText={(v) => set('from', v.trim())} placeholder="2027-01-01" /></View>
            <View style={s.filter}><TextField label="Received before (YYYY-MM-DD, IST)" value={f.to || ''} onChangeText={(v) => set('to', v.trim())} placeholder="2027-01-31" /></View>
          </View>
          {f.member && !perms.includes('cases.reporters') ? <Text style={s.small}>Without Reporter identities, a member filter finds incidents where the member is the subject, a recipient or unknown, not ones they reported.</Text> : null}
        </Card>
      ) : null}
      {list.data?.criticalHidden ? <InfoNote tone="red" icon="alert-circle" text={`${list.data.criticalHidden} outstanding critical incident${list.data.criticalHidden === 1 ? '' : 's'} not in this view.`}><Button title="Show urgent" variant="text" size="sm" full={false} onPress={() => { setF({}); setView('urgent'); }} /></InfoNote> : null}
      {list.loading && !list.data ? <Loading /> : list.error && !list.data ? <ErrorState title="The queue could not be loaded" message={`${list.error} This is not an empty queue.`} onRetry={list.reload} /> : list.data ? (
        <Card>
          <Text style={s.small}>Showing {items.length} of {list.data.total} · as of {stamp(list.data.asOf)}</Text>
          {!items.length ? <EmptyState icon="checkmark-done-outline" title={active ? 'No incidents match these filters' : 'No incidents in this view'} text={active ? 'Reset the filters to see the rest.' : undefined} /> : items.map((r) => <CaseRowView key={r.ref} r={r} onPress={() => onOpen(r.ref)} />)}
          {next ? <Button title="Show more" variant="ghost" size="sm" full={false} loading={busy} onPress={loadMore} style={{ marginTop: space.md }} /> : null}
        </Card>
      ) : null}
    </>
  );
}

export function CaseRowView({ r, onPress }: { r: CaseRow; onPress: () => void }) {
  const subject = r.subject ? (r.subject.name || 'Account no longer available') : r.supportOnly ? 'Support only: nobody named' : 'Subject unknown';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${r.ref}, ${PRIORITY_WORDS[r.priority]}, ${r.stateLabel}, ${r.categoryLabel}`} style={({ hovered }: any) => [s.row, hovered && { backgroundColor: colors.bg }]}>
      <View style={s.rowHead}>
        <Text style={s.strong}>{r.ref}</Text>
        <PriorityText p={r.priority} />
        <Text style={s.small}>{r.stateLabel}</Text>
        {r.dueAt ? <Text style={[s.small, r.overdue && { color: colors.danger, fontWeight: '600' }]}>{dueWords(r.dueAt)}</Text> : null}
        {r.protected ? <Text style={[s.small, { color: colors.primaryText }]}>Staff oversight</Text> : null}
      </View>
      <Text style={s.body}>{r.categoryLabel} · {ORIGIN_WORDS[r.origin] || r.origin} · {subject}</Text>
      <Text style={s.small}>
        Received {stamp(r.receivedAt)} · first {stamp(r.occurredAt)}{r.latestAt !== r.occurredAt ? ` · latest ${stamp(r.latestAt)}` : ''} · {r.sources ?? 0} source{r.sources === 1 ? '' : 's'}, {r.triggers ?? 0} item{r.triggers === 1 ? '' : 's'} · {r.owner ? r.owner.name : 'Unassigned'} · Next: {r.nextStep}
      </Text>
    </Pressable>
  );
}

// ---------------- One incident ----------------

type Form = null | 'claim' | 'assign' | 'request_info' | 'escalate' | 'priority' | 'note' | 'resolve' | 'reopen' | 'group' | 'notice';

function CaseView({ refId, status, perms, onBack, onOpen, onOpenMember }: { refId: string; status: ActivityStatus; perms: string[]; onBack: () => void; onOpen: (ref: string) => void; onOpenMember?: (id: string) => void }) {
  const d = useLoad(() => ActivityApi.caseDetail(refId), [refId]);
  const can = (p: string) => perms.includes(p);
  const { busy, run } = useAct();
  const [form, setForm] = useState<Form>(null);
  const [review, setReview] = useState<{ chatId: string } | null>(null);
  const [grant, setGrant] = useState<ReviewGrant | null>(null);
  const [shown, setShown] = useState<Record<string, { text: string; at: string; fromReporter: boolean }>>({});
  const top = useTopOnOpen();
  const vocab = vocabOf(status);
  if (d.loading && !d.data) return <View ref={top}><Loading /></View>;
  if (d.error && !d.data) return <><Button title="Back to the queue" variant="ghost" size="sm" full={false} icon="arrow-back" onPress={onBack} /><ErrorState message={d.error} onRetry={d.reload} /></>;
  const c = d.data!;
  const open = c.state !== 'resolved';
  const work = can('cases.work') && !c.partOfIt;
  const act = async (a: CaseAction, done: string) => {
    const r = await run(() => ActivityApi.act(c.ref, c.version, a, newKey()), done);
    if (r) { d.setData(r); setForm(null); } else d.reload();
  };
  const chats = c.objects.filter((o) => o.type === 'chat');
  const canReadChat = open && can('activity.transcripts') && status.switches.transcript_review && !c.partOfIt && c.sources.some((x) => ['chat_rule', 'report', 'concern'].includes(x.type));
  const showMessage = async (id: string) => {
    const m = await run(() => ActivityApi.submittedMessage(c.ref, id));
    if (m) setShown((x) => ({ ...x, [id]: { text: m.text, at: m.at, fromReporter: m.fromReporter } }));
  };
  return (
    <View style={{ gap: space.lg }} ref={top}>
      <Button title="Back to the queue" variant="ghost" size="sm" full={false} icon="arrow-back" onPress={onBack} />
      <Card>
        <View style={s.rowHead}>
          <Text style={[s.h, { marginBottom: 0 }]}>{c.ref}</Text>
          <PriorityText p={c.priority} />
          <Text style={s.small}>{c.stateLabel}{c.resolutionLabel ? `: ${c.resolutionLabel}` : ''}</Text>
        </View>
        <Text style={[s.body, { marginTop: 6 }]}>{c.summary}</Text>
        {c.partOfIt ? <InfoNote tone="amber" icon="person-outline" text="You are part of this incident, so another team member must handle it." style={{ marginTop: space.md }} /> : null}
        {c.insufficientContext ? <Gap text="The originals behind this incident are no longer available. Decide on what is recorded, or close it as insufficient evidence." /> : null}
        <View style={{ marginTop: space.md }}>
          <Line label="Category" value={`${c.categoryLabel} · ${c.teamLabel}`} />
          <Line label="Came from" value={`${ORIGIN_WORDS[c.origin] || c.origin} · ${c.channel || 'no channel'}`} />
          <Line label="Received" value={stamp(c.receivedAt)} />
          <Line label="Happened" value={c.occurredAt === c.latestAt ? stamp(c.occurredAt) : `${stamp(c.occurredAt)} to ${stamp(c.latestAt)}`} />
          <Line label={c.acknowledgedAt ? 'Follow-up due' : 'Acknowledge by'} value={c.dueAt ? `${stamp(c.dueAt)} (${dueWords(c.dueAt)})` : open ? 'No deadline' : 'Closed'} tone={c.overdue ? 'danger' : undefined} />
          {c.originalAckDueAt !== c.ackDueAt ? <Line label="First deadline" value={stamp(c.originalAckDueAt)} tone="muted" /> : null}
          <Line label="Owner" value={c.owner ? `${c.owner.name}${c.backup ? ` · backup ${c.backup.name}` : ''}` : 'Unassigned'} />
          <Line label="Next step" value={c.nextStep} />
          <Line label="If it cannot wait" value={c.escalationPath} />
          {c.resolvedAt ? <Line label="Decided" value={`${stamp(c.resolvedAt)} by ${c.resolvedBy?.name || 'a team member'}${c.guideline ? ` · guideline: ${c.guideline}` : ''}`} /> : null}
          {c.resolutionReason ? <Line label="Reason" value={c.resolutionReason} /> : null}
          {c.reviewRequestedAt ? <Line label="Asked to look again" value={stamp(c.reviewRequestedAt)} /> : null}
          <Line label="Reopened" value={c.reopenedCount ? `${c.reopenedCount} time${c.reopenedCount === 1 ? '' : 's'}` : 'Never'} last />
        </View>
        {work ? (
          <View style={s.actions}>
            {open && !c.acknowledgedAt ? <Button title="Acknowledge" size="sm" full={false} loading={busy} onPress={() => act({ action: 'acknowledge' }, 'Acknowledged')} /> : null}
            {open ? <Button title={c.owner ? 'Take over' : 'Claim'} variant="outline" size="sm" full={false} onPress={() => (c.owner ? setForm('claim') : act({ action: 'claim' }, 'You own this incident'))} /> : null}
            {open ? <Button title="Assign" variant="outline" size="sm" full={false} onPress={() => setForm('assign')} /> : null}
            {open && c.acknowledgedAt && c.state !== 'investigating' ? <Button title="Investigate" variant="outline" size="sm" full={false} onPress={() => act({ action: 'investigate' }, 'Investigating')} /> : null}
            {open && c.acknowledgedAt ? <Button title="Ask for information" variant="outline" size="sm" full={false} onPress={() => setForm('request_info')} /> : null}
            {open ? <Button title="Escalate" variant="outline" size="sm" full={false} onPress={() => setForm('escalate')} /> : null}
            {open ? <Button title="Change priority" variant="outline" size="sm" full={false} onPress={() => setForm('priority')} /> : null}
            <Button title="Add a note" variant="outline" size="sm" full={false} onPress={() => setForm('note')} />
            {open ? <Button title="Decide" size="sm" full={false} onPress={() => setForm('resolve')} /> : <Button title="Reopen" variant="outline" size="sm" full={false} onPress={() => setForm('reopen')} />}
            {open ? <Button title="Group with another" variant="ghost" size="sm" full={false} onPress={() => setForm('group')} /> : null}
            {c.caseRef !== c.ref ? <Button title="Ungroup" variant="ghost" size="sm" full={false} onPress={() => act({ action: 'ungroup' }, 'Ungrouped')} /> : null}
            {open && c.owner && c.owner.id ? <Button title="Release" variant="ghost" size="sm" full={false} onPress={() => act({ action: 'release' }, 'Released')} /> : null}
          </View>
        ) : null}
        <Text style={[s.small, { marginTop: space.md }]}>Deciding closes the incident. It does not change anyone’s access: warnings, removals and suspensions stay in Reports and Members, each with its own reason.</Text>
      </Card>

      <Card>
        <Text style={s.h}>People</Text>
        {!c.people.length ? <Text style={s.small}>Nobody is linked.</Text> : c.people.map((p, i) => (
          <View key={`${p.role}:${'id' in p ? p.id : i}`} style={s.row}>
            {'restricted' in p ? <Text style={s.body}>{ROLE_WORDS[p.role] || p.roleLabel}: shown only with Reporter identities</Text> : (
              <View style={s.rowHead}>
                <Text style={s.strong}>{p.name || 'Account no longer available'}</Text>
                <Text style={s.small}>{ROLE_WORDS[p.role] || p.roleLabel}{p.status && p.status !== 'active' ? ` · ${p.status}` : ''}</Text>
                {onOpenMember && can('activity.view') && !p.unavailable ? <Text style={s.link} onPress={() => onOpenMember(p.id)} accessibilityRole="link">Open activity</Text> : null}
              </View>
            )}
          </View>
        ))}
        <Text style={[s.small, { marginTop: space.sm }]}>The sender of a flagged message is its subject; the other person is its recipient and is never treated as the subject for it. Roles are not findings.</Text>
      </Card>

      <Card>
        <Text style={s.h}>Sources</Text>
        {c.sources.map((x, i) => (
          <View key={i} style={s.row}>
            <View style={s.rowHead}>
              <Text style={s.strong}>{x.typeLabel}</Text>
              <Text style={s.small}>{NATURE_WORDS[x.nature] || x.nature} · happened {stamp(x.occurredAt)} · added {stamp(x.ingestedAt)}{x.lagSeconds > 60 ? ` (${Math.round(x.lagSeconds / 60)} min later)` : ''}</Text>
            </View>
            {x.unavailable ? <Text style={[s.small, { color: colors.danger }]}>{x.unavailable}</Text> : null}
            {x.type === 'chat_rule' ? <Text style={s.body}>{x.why} Rule {x.rule}, version {x.ruleVersion}. Message {x.messageId}. A rule match asks for review; it is not a finding.</Text> : null}
            {x.type === 'report' ? <Text style={s.body}>“{x.reason}” · report {x.reportStatus || 'unknown'}{x.reportOutcome ? ` (${x.reportOutcome})` : ''}{x.details ? ` · ${x.details}` : ''}{x.reporterRestricted ? ' · who reported: shown only with Reporter identities' : ''}</Text> : null}
            {x.type === 'concern' ? (
              <View style={{ gap: 4 }}>
                <Text style={s.body}>{x.kindLabel || x.kind} · receipt {x.receipt || 'unavailable'} · {x.identity === 'resolved' ? 'person from the member’s own history' : 'person not linked to an account yet'}</Text>
                {x.reporterRestricted ? <Text style={s.small}>What the member wrote is shown only with Reporter identities.</Text> : (
                  <>
                    {x.wants ? <Text style={s.small}>Asked for: {[x.wants.support && 'support', x.wants.report && 'a report', x.wants.block && 'a block'].filter(Boolean).join(', ')} · contact: {x.safeContact === 'email' ? 'email' : 'in the app'}</Text> : null}
                    {x.answer ? <Text style={s.body} selectable>{x.answer}</Text> : null}
                    {x.details ? <Text style={s.body} selectable>{x.details}</Text> : null}
                    {(x.incidents || []).map((it, j) => <Text key={j} style={s.small} selectable>{it.dontRemember ? 'Does not remember when' : it.when || 'No time given'}: {it.what}</Text>)}
                    {x.hint && (x.hint.name || x.hint.when || x.hint.reference) ? <Text style={s.small}>About: {[x.hint.name, x.hint.when, x.hint.reference].filter(Boolean).join(' · ')}</Text> : null}
                    {(x.supplements || []).map((sp, j) => <Text key={`sp${j}`} style={s.small} selectable>{sp.correction ? 'Correction' : 'Added'} {stamp(sp.at)}: {sp.text}</Text>)}
                    {x.withdrawalRequestedAt ? <Text style={[s.small, { color: colors.primaryText }]}>Asked to withdraw on {stamp(x.withdrawalRequestedAt)}{x.withdrawalReason ? `: ${x.withdrawalReason}` : ''}. Keep acting on a serious risk.</Text> : null}
                    {x.reviewMessage ? <Text style={s.small}>Asked to look again: {x.reviewMessage}</Text> : null}
                    {(x.submittedMessages || []).length ? <Text style={s.small}>Messages the member chose to send with it:</Text> : null}
                    {(x.submittedMessages || []).map((id) => shown[id] ? (
                      <View key={id} style={s.message}><Text style={s.mono}>{shown[id].fromReporter ? 'The member' : 'The other person'} · {stamp(shown[id].at)}</Text><Text style={s.body} selectable>{shown[id].text}</Text></View>
                    ) : <Text key={id} style={s.link} onPress={() => showMessage(id)} accessibilityRole="button">Show message {id.slice(-6)}</Text>)}
                  </>
                )}
              </View>
            ) : null}
          </View>
        ))}
      </Card>

      {c.objects.length || c.related.length ? (
        <Card>
          <Text style={s.h}>Linked records</Text>
          {c.objects.map((o) => <Line key={`${o.type}:${o.id}`} label={o.type.replace(/_/g, ' ')} value={`${o.id}${o.episodeId ? ' · within a recorded match episode' : ''}`} />)}
          {canReadChat && chats.length ? (
            <View style={s.actions}>{chats.map((o) => <Button key={o.id} title={chats.length > 1 ? `Read conversation ${o.id.slice(-6)}` : 'Read the conversation'} variant="outline" size="sm" full={false} icon="lock-open-outline" onPress={() => setReview({ chatId: o.id })} />)}</View>
          ) : null}
          {c.related.length ? <Text style={s.h2}>Related incidents</Text> : null}
          {c.related.map((r) => <Text key={r.ref} style={[s.link, { paddingVertical: 4 }]} onPress={() => onOpen(r.ref)} accessibilityRole="link">{r.ref} · {PRIORITY_WORDS[r.priority]} · {status.states[r.state] || r.state} · {status.categories[r.category] || r.category}</Text>)}
        </Card>
      ) : null}

      {grant ? <TranscriptViewer grantId={grant.id} onClose={() => { setGrant(null); d.reload(); }} /> : null}

      {c.notes ? (
        <Card>
          <Text style={s.h}>Notes</Text>
          {!c.notes.length ? <Text style={s.small}>No notes yet.</Text> : c.notes.map((n) => <View key={n.id} style={s.row}><Text style={s.small}>{n.author} · {stamp(n.at)}</Text><Text style={s.body} selectable>{n.body}</Text></View>)}
        </Card>
      ) : null}

      <Card>
        <Text style={s.h}>Transcript reviews</Text>
        {!c.grants.length ? <Text style={s.small}>No conversation of this incident has been read.</Text> : c.grants.map((g) => (
          <View key={g.id} style={s.row}>
            <Text style={s.body}>{g.reviewer} · {status.purposes[g.purpose] || g.purpose} · {GRANT_STATES[g.state] || g.state}{g.expanded ? ' · wider period' : ''}</Text>
            <Text style={s.small}>Period {stamp(g.from)} to {stamp(g.to)}{g.approvedBy ? ` · approved by ${g.approvedBy}` : ''}{g.endedAt ? ` · ended ${stamp(g.endedAt)} (${(g.endReason || '').replace(/_/g, ' ')})` : ''}</Text>
          </View>
        ))}
      </Card>

      <Card>
        <Text style={s.h}>Private notices</Text>
        {!c.notices.length ? <Text style={s.small}>None. A notice needs a confirmed violation, a reason for each recipient and a second person’s approval. There is no way to send one to everyone.</Text> : c.notices.map((n) => (
          <View key={n.id} style={s.row}>
            <Text style={s.body}>{n.recipient || 'Account no longer available'} · {NOTICE_STATES[n.state] || n.state}</Text>
            <Text style={s.small}>Drafted by {n.draftedBy || 'a team member'}{n.approvedBy ? ` · approved by ${n.approvedBy}` : ''} · decision version {n.decisionVersion}{n.deliveredAt ? ` · delivered ${stamp(n.deliveredAt)}` : ''}{n.suppression ? ` · ${n.suppression.replace(/_/g, ' ')}` : ''}</Text>
          </View>
        ))}
        {work && c.resolution === 'violation_confirmed' && !c.protected && !c.supportOnly ? <Button title="Assess a notice" variant="outline" size="sm" full={false} onPress={() => setForm('notice')} style={{ marginTop: space.md }} /> : null}
      </Card>

      <Card>
        <Text style={s.h}>Decision log</Text>
        {c.actions.map((a, i) => (
          <View key={i} style={s.row}>
            <Text style={s.body}>{a.action.replace(/_/g, ' ')}{a.from && a.to && a.from !== a.to ? ` · ${status.states[a.from] || a.from} to ${status.states[a.to] || a.to}` : ''}{a.reason ? ` · ${a.reason.replace(/_/g, ' ')}` : ''}</Text>
            <Text style={s.small}>{a.actor || 'Unknown'} · {stamp(a.at)}{a.detail ? ` · ${a.detail}` : ''}</Text>
          </View>
        ))}
      </Card>

      {review ? <ReviewRequestSheet visible onClose={() => setReview(null)} chatId={review.chatId} vocab={vocab} incidents={[{ ref: c.ref, label: `${c.ref} · ${c.categoryLabel}` }]} onGranted={(g) => setGrant(g)} /> : null}
      <ActionSheet key={form || 'closed'} form={form} c={c} vocab={vocab} busy={busy} onClose={() => setForm(null)} onAct={act} onNotice={async (b) => {
        const r = await run(() => ActivityApi.assessNotice(c.ref, b), 'Notice assessed. Someone else must approve it.');
        if (r) { setForm(null); d.reload(); }
      }} />
    </View>
  );
}

function ActionSheet({ form, c, vocab, busy, onClose, onAct, onNotice }: {
  form: Form; c: CaseDetail; vocab: Vocab; busy: boolean; onClose: () => void; onAct: (a: CaseAction, done: string) => void;
  onNotice: (b: { recipientId: string; template: string; reason: string; expiresDays?: number }) => void;
}) {
  const [text, setText] = useState('');
  const [text2, setText2] = useState('');
  const [pick, setPick] = useState('');
  const [pick2, setPick2] = useState('');
  const [flag, setFlag] = useState(false);
  // The parent gives each form its own key, so the fields start empty for each action.
  const staff = useLoad(() => (form === 'assign' ? AdminApi.members({ role: 'staff' }) : Promise.resolve(null)), [form], { onFocus: false });
  if (!form) return null;
  const recipients = c.people.filter((p) => !('restricted' in p) && ['recipient', 'reporter', 'witness'].includes(p.role)) as any[];
  const titles: Record<string, string> = {
    claim: 'Take over this incident', assign: 'Assign', request_info: 'Ask for information', escalate: 'Escalate', priority: 'Change the priority', note: 'Add a note',
    resolve: 'Decide this incident', reopen: 'Reopen', group: 'Group with another incident', notice: 'Assess a private notice',
  };
  const ok = (min = 3) => text.trim().length >= min;
  let body: React.ReactNode = null;
  let submit: (() => void) | null = null;
  let ready = false;
  switch (form) {
    case 'claim':
      body = <TextField label="Why you are taking it over" value={text} onChangeText={setText} multiline placeholder="The current owner is told in the decision log" />;
      ready = ok(); submit = () => onAct({ action: 'claim', takeOver: true, reason: text.trim() }, 'You own this incident');
      break;
    case 'assign':
      body = (
        <>
          <SelectField label="Owner" value={pick} onChange={setPick} options={(staff.data?.items || []).map((m: any) => ({ value: m.id, label: `${m.name} · ${m.role}` }))} placeholder={staff.loading ? 'Loading the team' : 'Choose a team member'} />
          <SelectField label="Backup" optional value={pick2} onChange={setPick2} options={[{ value: '', label: 'None' }, ...(staff.data?.items || []).map((m: any) => ({ value: m.id, label: `${m.name} · ${m.role}` }))]} />
          <TextField label="Handover note" optional value={text} onChangeText={setText} multiline />
          <Text style={s.small}>Only people whose role can work on cases, and who are not part of this incident, can be given it.</Text>
        </>
      );
      ready = !!pick; submit = () => onAct({ action: 'assign', to: pick, backup: pick2 || null, reason: text.trim() }, 'Assigned');
      break;
    case 'request_info': {
      const concern = c.sources.some((x) => x.type === 'concern');
      body = (
        <>
          <TextField label="What is needed" value={text} onChangeText={setText} multiline />
          {concern ? <CheckRow label="Ask the member who wrote to the Safety Centre" description="They see your question in the Safety Centre, with their receipt. Nobody else is contacted." checked={flag} onPress={() => setFlag((x) => !x)} /> : null}
          {flag ? <TextField label="Question for the member" value={text2} onChangeText={setText2} multiline placeholder="Plain words; do not mention anyone else's report" /> : null}
        </>
      );
      ready = ok() && (!flag || text2.trim().length >= 3); submit = () => onAct({ action: 'request_info', reason: text.trim(), askMember: flag, question: flag ? text2.trim() : undefined }, 'Waiting for information');
      break;
    }
    case 'escalate':
      body = <><SelectField label="Team" value={pick} onChange={setPick} options={options(vocab.teams)} /><TextField label="Reason" value={text} onChangeText={setText} multiline /></>;
      ready = !!pick && ok(); submit = () => onAct({ action: 'escalate', team: pick, reason: text.trim() }, 'Escalated');
      break;
    case 'priority':
      body = (
        <>
          <SelectField label="New priority" value={pick} onChange={setPick} options={Object.entries(PRIORITY_WORDS).filter(([k]) => k !== c.priority).map(([value, label]) => ({ value, label }))} />
          <TextField label="Reason" value={text} onChangeText={setText} multiline />
          <Text style={s.small}>A higher priority can bring the deadline forward. A lower one never moves it later.</Text>
        </>
      );
      ready = !!pick && ok(); submit = () => onAct({ action: 'priority', priority: pick as CasePriority, reason: text.trim() }, 'Priority changed');
      break;
    case 'note':
      body = <TextField label="Note" value={text} onChangeText={(t) => setText(t.slice(0, 4000))} multiline counter={4000} placeholder="Facts, what you checked, uncertainty and alternative explanations" />;
      ready = ok(); submit = () => onAct({ action: 'note', body: text.trim() }, 'Note added');
      break;
    case 'resolve':
      body = (
        <>
          <SelectField label="Outcome" value={pick} onChange={setPick} options={options(vocab.outcomes)} />
          {pick === 'violation_confirmed' ? <SelectField label="Guideline broken" value={pick2} onChange={setPick2} options={GUIDELINES} /> : null}
          <TextField label="Reason" value={text} onChangeText={(t) => setText(t.slice(0, 1000))} multiline counter={1000} placeholder="What you found and why this outcome" />
          <Text style={s.small}>{pick === 'violation_confirmed' ? 'A confirmed violation can lead to a private notice for people still at risk, approved by someone else. Any warning or suspension is a separate step in Reports or Members.' : 'Cleared outcomes take the badge away everywhere and stop any notice that has not gone out.'}</Text>
        </>
      );
      ready = !!pick && ok() && (pick !== 'violation_confirmed' || !!pick2);
      submit = () => onAct({ action: 'resolve', outcome: pick, reason: text.trim(), guideline: pick === 'violation_confirmed' ? pick2 : undefined }, 'Decided');
      break;
    case 'reopen':
      body = <><TextField label="Reason" value={text} onChangeText={setText} multiline /><Text style={s.small}>The reference stays the same. Delivered notices are marked for correction.</Text></>;
      ready = ok(); submit = () => onAct({ action: 'reopen', reason: text.trim() }, 'Reopened');
      break;
    case 'group':
      body = <><TextField label="The other incident" value={pick} onChangeText={(v) => setPick(v.trim().toUpperCase())} placeholder="F-XXXXXX" autoCapitalize="characters" /><TextField label="Why they belong together" value={text} onChangeText={setText} multiline /></>;
      ready = /^F-[2-9A-HJ-NP-Z]{6}$/.test(pick) && ok(); submit = () => onAct({ action: 'group', ref: pick, reason: text.trim() }, 'Grouped');
      break;
    case 'notice':
      body = (
        <>
          <Text style={[s.body, { marginBottom: space.md }]}>A notice goes to one person who is still at risk from the same conduct, with a reason for that person. It never names anyone or says who reported. Someone else must approve it, and nothing is sent while sending is switched off.</Text>
          {!recipients.length ? <InfoNote tone="amber" icon="alert-circle-outline" text="No recipient, reporter or witness is shown to you here. Reporter identities are needed to choose one." /> : (
            <SelectField label="Recipient" value={pick} onChange={setPick} options={recipients.map((p) => ({ value: p.id, label: `${p.name || 'Member'} · ${ROLE_WORDS[p.role] || p.role}` }))} />
          )}
          <SelectField label="Template" value={pick2 || 'money_concern'} onChange={setPick2} options={[{ value: 'money_concern', label: 'A concern about requests for money' }]} />
          <TextField label="Why this person" value={text} onChangeText={(t) => setText(t.slice(0, 500))} multiline counter={500} placeholder="For example: still in contact and may be asked to pay" />
          <TextField label="Days it stays active" value={text2} onChangeText={setText2} keyboardType="number-pad" placeholder="30" />
        </>
      );
      ready = !!pick && ok(10);
      submit = () => onNotice({ recipientId: pick, template: pick2 || 'money_concern', reason: text.trim(), expiresDays: text2 ? Number(text2) : undefined });
      break;
    default:
      break;
  }
  return (
    <Sheet visible onClose={onClose} title={titles[form]} maxWidth={560} focusTitle>
      <View style={{ padding: space.lg }}>
        {body}
        <Button title="Save" onPress={() => submit?.()} loading={busy} disabled={!ready} style={{ marginTop: space.md }} />
      </View>
    </Sheet>
  );
}

// ---------------- Patterns, notices, reviews, earlier signals ----------------

function PatternsTab({ on, onOpen }: { on: boolean; onOpen: (ref: string) => void }) {
  const p = useLoad(() => (on ? ActivityApi.patterns() : Promise.resolve(null)), [on]);
  if (!on) return <SwitchedOff title="Possible pattern review is off" text="When on, it lists members who are the subject of independent incidents about similar conduct with different people in the period. It is for a person to review; nothing is automatic and nobody is told." />;
  if (p.loading && !p.data) return <Loading />;
  if (p.error && !p.data) return <ErrorState message={p.error} onRetry={p.reload} />;
  const d = p.data!;
  return (
    <Card>
      <Text style={s.small}>{d.note} Period: {d.days} days; at least {d.minimum} different people.</Text>
      {!d.items.length ? <EmptyState icon="git-compare-outline" title="No possible patterns in this period" /> : d.items.map((it) => (
        <View key={`${it.subject}:${it.category}`} style={s.row}>
          <Text style={s.strong}>{it.subjectName || 'Account no longer available'} · {it.categoryLabel}</Text>
          <Text style={s.small}>{it.independentPeople} different people · {it.incidents.length} incident{it.incidents.length === 1 ? '' : 's'}</Text>
          <View style={s.actions}>{it.incidents.map((i) => <Text key={i.ref} style={s.link} onPress={() => onOpen(i.ref)} accessibilityRole="link">{i.ref}</Text>)}</View>
        </View>
      ))}
    </Card>
  );
}

function NoticesTab({ perms, status, onOpen }: { perms: string[]; status: ActivityStatus; onOpen: (ref: string) => void }) {
  const list = useLoad(() => ActivityApi.notices());
  const [open, setOpen] = useState<string | null>(null);
  const { busy, run } = useAct();
  const deliver = async () => { const r = await run(() => ActivityApi.deliverNotices()); if (r) { list.reload(); } };
  const [check, setCheck] = useState<NoticeCheck | null>(null);
  const dry = async () => { const r = await run(() => ActivityApi.checkNotices()); if (r) setCheck(r); };
  return (
    <>
      <InfoNote icon="mail-unread-outline" text={status.switches.safety_notices && status.switches.safety_centre ? 'Sending is on: approved notices go out on the next delivery, once each.' : 'Sending is off. Notices can be assessed and approved; nothing reaches a member until a Super admin turns on Private safety notices and the Safety Centre.'} />
      {list.loading && !list.data ? <Loading /> : list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : (
        <Card>
          {!list.data?.items.length ? <EmptyState icon="mail-outline" title="No notice is waiting" /> : list.data.items.map((n) => (
            <Pressable key={n.id} onPress={() => setOpen(open === n.id ? null : n.id)} accessibilityRole="button" style={s.row}>
              <Text style={s.strong}>{n.recipient || 'Account no longer available'} · {NOTICE_STATES[n.state] || n.state}</Text>
              <Text style={s.small}>Incident {n.caseRef} · drafted by {n.mine ? 'you' : n.draftedBy || 'a team member'} · {stamp(n.createdAt)} · active until {day(n.expiresAt)}</Text>
              {open === n.id ? <NoticeView id={n.id} perms={perms} onChanged={list.reload} onOpenCase={() => onOpen(n.caseRef)} /> : null}
            </Pressable>
          ))}
          {perms.includes('cases.approve') ? (
            <Row wrap style={{ marginTop: space.sm }}>
              <Button title="Check what delivering would do" variant="outline" size="sm" full={false} loading={busy} onPress={dry} />
              <Button title="Deliver approved notices" variant="outline" size="sm" full={false} loading={busy} onPress={deliver} />
            </Row>
          ) : null}
          {check ? (
            <View style={{ marginTop: space.md }}>
              <Text style={s.h2}>Checked {stamp(check.checkedAt)}: nothing was sent or changed</Text>
              {!check.items.length ? <Text style={s.body}>No approved notice is waiting.</Text> : check.items.map((i) => (
                <Text key={i.id} style={s.small}>Incident {i.caseRef} · {i.outcome === 'deliver' ? (check.sending ? 'would be delivered' : 'would be delivered once sending is on') : `would be set aside: ${WHY_WORDS[i.why || ''] || i.why}`}</Text>
              ))}
            </View>
          ) : null}
        </Card>
      )}
    </>
  );
}

const WHY_WORDS: Record<string, string> = {
  finding_changed: 'the finding changed', template_changed: 'the wording changed since it was approved', expired: 'it expired', recipient_unavailable: 'the recipient’s account is not active',
};

function NoticeView({ id, perms, onChanged, onOpenCase }: { id: string; perms: string[]; onChanged: () => void; onOpenCase: () => void }) {
  const n = useLoad(() => ActivityApi.notice(id), [id]);
  const { busy, run } = useAct();
  if (n.loading && !n.data) return <Loading />;
  if (n.error && !n.data) return <ErrorState message={n.error} onRetry={n.reload} />;
  const p = n.data as NoticePreview;
  const decide = async (approve: boolean) => { if (await run(() => ActivityApi.decideNotice(id, approve), approve ? 'Approved' : 'Refused')) { n.reload(); onChanged(); } };
  const correct = async () => { if (await run(() => ActivityApi.correctNotice(id), 'Correction sent')) { n.reload(); onChanged(); } };
  return (
    <View style={{ marginTop: space.md, gap: 6 }}>
      <View style={s.message}><Text style={s.strong}>{p.title}</Text><Text style={s.body}>{p.text}</Text><Text style={s.mono}>Notification: “{p.push}”</Text></View>
      <Line label="Recipient" value={p.recipient?.name || 'Account no longer available'} />
      <Line label="Why this person" value={p.reason} />
      <Line label="Finding still stands" value={p.findingStands ? 'Yes' : 'No: it will not be sent'} tone={p.findingStands ? undefined : 'danger'} />
      <Line label="Template version" value={`${p.templateVersion}${p.currentTemplateVersion && p.currentTemplateVersion !== p.templateVersion ? ` (current ${p.currentTemplateVersion}: it will not be sent)` : ''}`} last />
      <View style={s.actions}>
        {p.state === 'assessed' && perms.includes('cases.approve') && !p.viewerIsDrafter ? <><Button title="Approve" size="sm" full={false} loading={busy} onPress={() => decide(true)} /><Button title="Refuse" variant="outline" size="sm" full={false} onPress={() => decide(false)} /></> : null}
        {p.state === 'assessed' && p.viewerIsDrafter ? <Text style={s.small}>You drafted this notice, so someone else must approve it.</Text> : null}
        {p.state === 'correction_due' && perms.includes('cases.work') ? <Button title="Send the correction" size="sm" full={false} loading={busy} onPress={correct} /> : null}
        <Button title="Open the incident" variant="ghost" size="sm" full={false} onPress={onOpenCase} />
      </View>
    </View>
  );
}

function ReviewsTab({ perms, isSuper, on }: { perms: string[]; isSuper: boolean; on: boolean }) {
  const r = useLoad(() => ActivityApi.reviews());
  const { busy, run } = useAct();
  const [reading, setReading] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  if (!on) return <SwitchedOff title="Transcript review is off" text="No conversation can be read. When a Super admin turns it on, a reviewer can read one conversation for one open incident at a time, with an authenticator code, for a few minutes." />;
  if (r.loading && !r.data) return <Loading />;
  if (r.error && !r.data) return <ErrorState message={r.error} onRetry={r.reload} />;
  const d = r.data!;
  return (
    <>
      {reading ? <TranscriptViewer grantId={reading} onClose={() => { setReading(null); r.reload(); }} /> : null}
      <Card>
        <Text style={s.h}>Your reviews</Text>
        {!d.own.length ? <Text style={s.small}>You have not asked to read a conversation. Start from an incident’s linked records.</Text> : d.own.map((g) => (
          <View key={g.id} style={s.row}>
            <Text style={s.body}>{g.caseRef || 'Incident'} · {g.purposeLabel} · {GRANT_STATES[g.state] || g.state}{g.expanded ? ' · wider period' : ''}</Text>
            <Text style={s.small}>Period {stamp(g.from)} to {stamp(g.to)}{g.expiresAt && g.state === 'allowed' ? ` · ends ${stamp(g.expiresAt)}` : ''}</Text>
            {g.state === 'allowed' ? <Button title="Open" variant="outline" size="sm" full={false} onPress={() => setReading(g.id)} style={{ marginTop: 6 }} /> : null}
          </View>
        ))}
      </Card>
      {perms.includes('cases.approve') ? (
        <Card>
          <Text style={s.h}>Waiting for approval</Text>
          {!d.waiting.length ? <Text style={s.small}>No request for a wider period is waiting.</Text> : d.waiting.map((g) => (
            <View key={g.id} style={s.row}>
              <Text style={s.body}>{g.reviewer} · {g.caseRef} · {g.purposeLabel}</Text>
              <Text style={s.small}>Period {stamp(g.from)} to {stamp(g.to)} · {g.reason}</Text>
              <View style={s.actions}>
                <Button title="Approve" size="sm" full={false} loading={busy} onPress={async () => { if (await run(() => ActivityApi.decideReview(g.id, true), 'Approved')) r.reload(); }} />
                <Button title="Refuse" variant="outline" size="sm" full={false} onPress={async () => { if (await run(() => ActivityApi.decideReview(g.id, false, 'refused'), 'Refused')) r.reload(); }} />
              </View>
            </View>
          ))}
        </Card>
      ) : null}
      {isSuper ? <Button title="End every open review now" variant="dangerOutline" size="sm" full={false} onPress={() => setConfirm(true)} /> : null}
      <ConfirmDialog visible={confirm} destructive title="End every review?" message="Every open or waiting transcript review ends at once. Incidents and the queue stay as they are." confirmLabel="End them" busy={busy}
        onCancel={() => setConfirm(false)} onConfirm={async () => { const x = await run(() => ActivityApi.revokeAllReviews()); if (x) { setConfirm(false); r.reload(); } }} />
    </>
  );
}

function LegacyTab({ onOpen }: { onOpen: (ref: string) => void }) {
  const [status, setStatus] = useState('all');
  const l = useLoad(() => ActivityApi.legacy({ status }), [status]);
  return (
    <>
      <FilterPills value={status} onChange={setStatus} options={[{ key: 'all', label: 'All' }, { key: 'open', label: 'Open' }, { key: 'reviewed', label: 'Reviewed' }]} />
      {l.loading && !l.data ? <Loading /> : l.error && !l.data ? <ErrorState message={l.error} onRetry={l.reload} /> : (
        <Card>
          <Text style={s.small}>{l.data?.note} {l.data?.total ?? 0} in all.</Text>
          {!l.data?.items.length ? <EmptyState icon="chatbubbles-outline" title="No earlier chat safety signals" /> : l.data.items.map((x) => (
            <View key={x.id} style={s.row}>
              <Text style={s.body}>{x.subject.name || 'Account no longer available'} · rules {x.rules.join(', ')} · {x.hits} match{x.hits === 1 ? '' : 'es'} · {x.status}</Text>
              <Text style={s.small}>First {stamp(x.firstAt)} · latest {stamp(x.lastAt)} · conversation {x.chatId}</Text>
              {x.cases.length ? <View style={s.actions}>{x.cases.map((ref) => <Text key={ref} style={s.link} onPress={() => onOpen(ref)} accessibilityRole="link">{ref}</Text>)}</View> : null}
            </View>
          ))}
        </Card>
      )}
    </>
  );
}

// ---------------- Sources and coverage, access log, settings ----------------

export function HealthCard({ h }: { h: CaseHealth }) {
  return (
    <Card>
      <Text style={s.h}>{h.status === 'ok' ? 'Sources are up to date' : 'Coverage is incomplete'}</Text>
      {h.status !== 'ok' ? <Text style={[s.body, { color: colors.danger }]}>Do not read an empty list as a clean record until this clears.</Text> : null}
      <Line label="Incidents from" value={h.coverageStart ? stamp(h.coverageStart) : 'Not started: run a sync'} />
      <Line label="Last sync" value={h.lastRunAt ? stamp(h.lastRunAt) : 'Never'} />
      <Line label="Last complete sync" value={h.lastOkAt ? stamp(h.lastOkAt) : 'Never'} tone={!h.lastOkAt ? 'danger' : undefined} />
      {h.lastError ? <Line label="Problem" value={h.lastError} tone="danger" /> : null}
      {h.delayed ? <Line label="Backlog" value="More items are waiting than one sync takes; it continues on the next run." tone="danger" /> : null}
      {h.pending ? <Line label="Not yet in an incident" value={`${h.pending.messages} flagged messages · ${h.pending.reports} reports · ${h.pending.concerns} concerns`} tone={h.pending.messages || h.pending.reports || h.pending.concerns ? 'danger' : undefined} /> : null}
      {h.alerting ? <Line label="Told about urgent incidents" value={h.alerting.urgent ? `${h.alerting.urgent} ${h.alerting.urgent === 1 ? 'person' : 'people'}${h.alerting.fallback ? `, ${h.alerting.fallback} as a fallback` : ', no fallback'}` : 'Nobody is chosen: choose people in Settings'} tone={h.alerting.urgent ? undefined : 'danger'} /> : null}
      <Line label="Chat rules version" value={h.rulesVersion} last />
      <Text style={s.h2}>Sources</Text>
      {h.sources.map((x) => <Line key={x.key} label={x.label} value={x.legacy ? 'Earlier records only (rule and count)' : x.live ? 'Live' : 'Off'} />)}
    </Card>
  );
}

function SourcesTab({ perms }: { perms: string[] }) {
  const h = useLoad(() => ActivityApi.caseHealth());
  const cov = useLoad(() => (perms.includes('activity.view') ? ActivityApi.coverage() : Promise.resolve(null)), []);
  const { busy, run } = useAct();
  const [from, setFrom] = useState('');
  const [preview, setPreview] = useState<{ messages: number; reports: number; concerns: number; until: string } | null>(null);
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(from) ? `${from}T00:00:00.000+05:30` : '';
  return (
    <>
      {h.loading && !h.data ? <Loading /> : h.error && !h.data ? <ErrorState title="Source health is not available" message={`${h.error} Coverage is unknown until it loads.`} onRetry={h.reload} /> : h.data ? <HealthCard h={h.data} /> : null}
      {perms.includes('cases.work') ? (
        <Card>
          <Text style={s.h}>Sync</Text>
          <Text style={s.body}>Adds flagged messages, reports and Safety Centre concerns that have no incident yet. It also runs with the daily member job. Running it twice adds nothing twice.</Text>
          <Button title="Sync now" variant="outline" size="sm" full={false} loading={busy} onPress={async () => { const r = await run(() => ActivityApi.sync()); if (r) h.reload(); }} style={{ marginTop: space.md }} />
        </Card>
      ) : null}
      {perms.includes('cases.approve') ? (
        <Card>
          <Text style={s.h}>Earlier records</Text>
          <Text style={s.body}>Adds incidents for flagged messages, reports and concerns from before the coverage start. Preview first; it runs in batches and never adds one twice.</Text>
          <TextField label="From (YYYY-MM-DD)" value={from} onChangeText={(v) => { setFrom(v.trim()); setPreview(null); }} placeholder="2026-12-24" containerStyle={{ marginTop: space.md }} />
          {preview ? <Text style={s.body}>Before {stamp(preview.until)}: {preview.messages} flagged messages, {preview.reports} reports, {preview.concerns} concerns.</Text> : null}
          <Row wrap>
            <Button title="Preview" variant="outline" size="sm" full={false} disabled={!iso} loading={busy} onPress={async () => { const r = await run(() => ActivityApi.backfill(iso, true)); if (r) setPreview(r); }} />
            <Button title="Add them" size="sm" full={false} disabled={!iso || !preview} loading={busy} onPress={async () => { const r = await run(() => ActivityApi.backfill(iso, false), 'Added'); if (r) { setPreview(null); h.reload(); } }} />
          </Row>
        </Card>
      ) : null}
      {cov.data ? (
        <Card>
          <Text style={s.h}>What this database holds</Text>
          <Text style={s.small}>{cov.data.note}</Text>
          {cov.data.sources.map((x) => <Line key={x.key} label={x.label} value={x.from ? `from ${day(x.from)}` : 'Nothing yet'} />)}
          <Text style={s.h2}>Not recorded at all</Text>
          {cov.data.notRecorded.map((x) => <Text key={x} style={s.small}>{x}</Text>)}
        </Card>
      ) : null}
    </>
  );
}

function AuditTab() {
  const [denied, setDenied] = useState(false);
  const a = useLoad(() => ActivityApi.audit({ result: denied ? 'denied' : undefined }), [denied]);
  const paged = useMore<ActAccessRow, number>(a.data);
  const { busy, run } = useAct();
  const [verify, setVerify] = useState<{ ok: boolean; rows: number; brokenAt?: number | null } | null>(null);
  const next = paged.next;
  const rows = paged.items;
  return (
    <>
      <Card>
        <Text style={s.h}>The access log</Text>
        <Text style={s.body}>Every read of a member’s records, every refusal and every transcript page, in order. Each entry is chained to the one before, so a change or a deletion shows. Search words are never recorded.</Text>
        <Button title="Check the chain" variant="outline" size="sm" full={false} loading={busy} onPress={async () => setVerify(await run(() => ActivityApi.verifyAudit()))} style={{ marginTop: space.md }} />
        {verify ? <Text style={[s.body, { marginTop: 6, color: verify.ok ? colors.success : colors.danger }]}>{verify.ok ? `Intact: ${verify.rows} entries.` : `Broken at entry ${verify.brokenAt}. Tell the duty lead.`}</Text> : null}
      </Card>
      {a.data?.unusual.length ? (
        <Card>
          <Text style={s.h}>Unusual in the last 24 hours</Text>
          {a.data.unusual.map((u, i) => <Line key={i} label={u.actor} value={`${u.reads} reads · ${u.denied} refused · ${u.reasons.join(', ')}`} />)}
        </Card>
      ) : null}
      <FilterPills value={denied ? 'denied' : 'all'} onChange={(k) => setDenied(k === 'denied')} options={[{ key: 'all', label: 'Everything' }, { key: 'denied', label: 'Refused only' }]} />
      {a.loading && !a.data ? <Loading /> : a.error && !a.data ? <ErrorState message={a.error} onRetry={a.reload} /> : (
        <Card>
          {!rows.length ? <Text style={s.small}>No entries.</Text> : rows.map((r) => (
            <View key={r.seq} style={s.row}>
              <Text style={s.body}>{r.actor} · {r.action.replace(/_/g, ' ')} · {r.result}</Text>
              <Text style={s.small}>#{r.seq} · {stamp(r.at)}{r.objectType ? ` · ${r.objectType} ${r.objectId || ''}` : ''}{r.memberId ? ` · member ${r.memberId}` : ''}{r.purpose ? ` · ${r.purpose.replace(/_/g, ' ')}` : ''}</Text>
            </View>
          ))}
          {next ? <Button title="Older" variant="ghost" size="sm" full={false} loading={busy} onPress={async () => { const p = await run(() => ActivityApi.audit({ before: next, result: denied ? 'denied' : undefined })); if (p) paged.add(p); }} style={{ marginTop: space.md }} /> : null}
        </Card>
      )}
    </>
  );
}

const SETTING_FIELDS: [keyof SafetyConfig, string][] = [
  ['grantMinutes', 'Minutes a transcript review lasts'], ['contextBeforeHours', 'Hours of context before the incident'], ['contextAfterHours', 'Hours of context after it'],
  ['patternDays', 'Days a possible pattern looks back'], ['patternMin', 'Different people for a possible pattern'], ['noticeDays', 'Days a notice stays active'],
];
const formOf = (d: SafetyConfig) => {
  const x: Record<string, string> = {};
  for (const [k] of SETTING_FIELDS) x[k] = String(d[k]);
  for (const p of ['P0', 'P1', 'P2', 'P3'] as CasePriority[]) { x[`${p}.ack`] = String(d.targets[p].ack); x[`${p}.followUp`] = String(d.targets[p].followUp); }
  return x;
};

function SettingsTab({ editable }: { editable: boolean }) {
  const c = useLoad(() => ActivityApi.config());
  if (c.loading && !c.data) return <Loading />;
  if (c.error && !c.data) return <ErrorState message={c.error} onRetry={c.reload} />;
  return <SettingsForm key={c.data!.updatedAt || 'defaults'} data={c.data!} editable={editable} onSaved={c.setData} />;
}

function SettingsForm({ data, editable, onSaved }: { data: SafetyConfig; editable: boolean; onSaved: (d: SafetyConfig) => void }) {
  const [v, setV] = useState<Record<string, string>>(() => formOf(data));
  const [alertIds, setAlertIds] = useState<string[]>(data.alertIds || []);
  const [fallbackIds, setFallbackIds] = useState<string[]>(data.fallbackIds || []);
  const team = useLoad(() => AdminApi.members({ role: 'staff' }), [], { onFocus: false });
  const { busy, run } = useAct();
  const fields = SETTING_FIELDS;
  const toggle = (list: string[], set: (x: string[]) => void, id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id].slice(0, 5));
  const people = (team.data?.items || []) as { id: string; name: string; role: string }[];
  const save = async () => {
    const b: Record<string, any> = { targets: {}, alertIds, fallbackIds };
    for (const [k] of fields) (b as any)[k] = Number(v[k]);
    for (const p of ['P0', 'P1', 'P2', 'P3']) b.targets[p] = { ack: Number(v[`${p}.ack`]), followUp: Number(v[`${p}.followUp`]) };
    const r = await run(() => ActivityApi.saveConfig(b as Partial<SafetyConfig>), 'Saved');
    if (r) onSaved(r);
  };
  return (
    <Card>
      <Text style={s.h}>Working targets</Text>
      <Text style={s.body}>Internal targets for the team, not promises to members. They can change as staffing is confirmed.{editable ? '' : ' Only a Super admin can change them.'}</Text>
      {/* Bottom-aligned, so the boxes line up when one label takes two lines and its neighbour one. */}
      <View style={[s.filters, { marginTop: space.md, alignItems: 'flex-end' }]}>
        {(['P0', 'P1', 'P2', 'P3'] as CasePriority[]).map((p) => (
          <React.Fragment key={p}>
            <View style={s.filter}><TextField label={`${PRIORITY_WORDS[p]}: acknowledge within (minutes)`} value={v[`${p}.ack`] || ''} onChangeText={(t) => setV((x) => ({ ...x, [`${p}.ack`]: t }))} keyboardType="number-pad" editable={editable} /></View>
            <View style={s.filter}><TextField label={`${PRIORITY_WORDS[p]}: follow up within (minutes)`} value={v[`${p}.followUp`] || ''} onChangeText={(t) => setV((x) => ({ ...x, [`${p}.followUp`]: t }))} keyboardType="number-pad" editable={editable} /></View>
          </React.Fragment>
        ))}
        {fields.map(([k, label]) => <View key={k} style={s.filter}><TextField label={label} value={v[k] || ''} onChangeText={(t) => setV((x) => ({ ...x, [k]: t }))} keyboardType="number-pad" editable={editable} /></View>)}
      </View>
      <Text style={s.h2}>Urgent incidents</Text>
      <Text style={s.body}>Who is told at once when a critical or high-priority incident arrives, and who is told when a critical one is not acknowledged in time. The notification says only that an urgent incident is waiting. Choose people whose role can see Flags & cases, up to five each. The fallback is checked when the daily job runs and whenever someone opens the console, not the moment a deadline passes.</Text>
      {team.loading && !team.data ? <Loading /> : team.error && !team.data ? <ErrorState message={team.error} onRetry={team.reload} /> : (
        <View style={{ gap: space.sm, marginVertical: space.sm }}>
          <Text style={s.small}>Told at once</Text>
          {people.map((m) => <CheckRow key={`a-${m.id}`} label={m.name} description={m.role} checked={alertIds.includes(m.id)} onPress={() => toggle(alertIds, setAlertIds, m.id)} disabled={!editable} />)}
          <Text style={s.small}>Told when a critical incident is not acknowledged in time</Text>
          {people.map((m) => <CheckRow key={`f-${m.id}`} label={m.name} description={m.role} checked={fallbackIds.includes(m.id)} onPress={() => toggle(fallbackIds, setFallbackIds, m.id)} disabled={!editable} />)}
          {!alertIds.length ? <Text style={[s.small, { color: colors.danger }]}>Nobody is told about urgent incidents until you choose someone.</Text> : null}
        </View>
      )}
      {editable ? <Button title="Save" size="sm" full={false} loading={busy} onPress={save} /> : null}
    </Card>
  );
}

// ---------------- Chat rules ----------------

const LOCALE_WORDS: Record<string, string> = { en: 'English', 'hi-Latn': 'Hinglish', 'hi-Deva': 'Hindi in Devanagari' };

/** The chat rule catalogue: what each rule is for and reads, and how it does on made-up examples. */
function RulesTab({ perms }: { perms: string[] }) {
  const cat = useLoad(() => ActivityApi.rules());
  const [result, setResult] = useState<RuleEvaluation | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const { busy, run } = useAct();
  const approver = perms.includes('cases.approve');
  if (cat.loading && !cat.data) return <Loading />;
  if (cat.error && !cat.data) return <ErrorState message={cat.error} onRetry={cat.reload} />;
  const c = cat.data!;
  const last = c.lastEvaluation;
  const evaluate = async () => { const r = await run(() => ActivityApi.evaluateRules(), 'Examples checked'); if (r) { setResult(r); cat.reload(); } };
  return (
    <>
      <InfoNote icon="flask-outline" text={c.note} />
      <Card>
        <Text style={s.h}>Chat rules in use</Text>
        <Text style={s.body}>A match asks a person to review a message. It is never a finding, and it never blocks a message or restricts anyone. Rules are code: a change comes with a release, and going back to the previous release undoes it.</Text>
        <Line label="Rules version" value={c.version} />
        <Line label="Last check of the examples" value={last ? `${stamp(last.at)} · ${last.asExpected} of ${last.total} as expected${last.by ? ` · by ${last.by}` : ''}${last.current ? '' : ' · on an earlier version'}` : 'Not run yet'} />
        {last ? <Line label="By language" value={Object.entries(last.locales).map(([k, x]) => `${LOCALE_WORDS[k] || k}: ${x.asExpected} of ${x.examples}`).join(' · ')} /> : null}
        <Line label="Version to go back to" value={c.previousVersion ? `${c.previousVersion.version}, checked ${stamp(c.previousVersion.evaluatedAt)}` : 'None recorded yet'} last />
        {approver ? <Button title="Check the examples now" variant="outline" size="sm" full={false} loading={busy} onPress={evaluate} style={{ marginTop: space.md }} /> : null}
      </Card>
      {result ? <EvaluationCard run={result} names={Object.fromEntries(c.rules.map((r) => [r.code, r.name]))} /> : null}
      {approver ? <PreviewCard /> : null}
      <Card>
        {c.rules.map((r) => (
          <View key={r.code} style={s.row}>
            <Pressable onPress={() => setOpen(open === r.code ? null : r.code)} accessibilityRole="button" accessibilityState={{ expanded: open === r.code }}>
              <Text style={s.strong}>{r.name}</Text>
              <Text style={s.small}>{[r.priority ? PRIORITY_WORDS[r.priority] : null, r.categoryLabel, r.teamLabel].filter(Boolean).join(' · ')} · {r.lastResult ? `${r.lastResult.asExpected} of ${r.lastResult.examples} examples as expected` : `${r.examples.length} examples, not checked on this version`}</Text>
            </Pressable>
            {open === r.code ? <RuleView r={r} /> : null}
          </View>
        ))}
      </Card>
    </>
  );
}

function RuleView({ r }: { r: CatalogueRule }) {
  return (
    <View style={{ marginTop: space.sm }}>
      <Line label="What it is for" value={r.purpose} />
      <Line label="What it reads" value={r.input} />
      <Line label="What it never reads" value={r.notRead} />
      <Line label="What it leaves out" value={r.excludes} />
      <Line label="State" value={r.rollout === 'live' ? 'In use' : r.rollout} />
      <Line label="What a match does" value={r.effect} />
      <Line label="Reviewed by" value={`${r.teamLabel || 'Safety'}${r.owner ? `, ${r.owner}` : ', no named owner yet'}`} />
      <Line label="Languages with examples" value={r.locales.map((l) => `${l.label} (${l.examples})`).join(' · ')} />
      <Line label="Rule version" value={r.version} last />
      <Text style={s.h2}>Made-up examples</Text>
      {r.examples.map((e) => <Text key={e.text} style={s.small}>{e.expect ? 'Should ask for review' : 'Should not'} · {LOCALE_WORDS[e.locale] || e.locale} · “{e.text}” · {e.why}</Text>)}
    </View>
  );
}

function EvaluationCard({ run, names }: { run: RuleEvaluation; names: Record<string, string> }) {
  const off = run.examples.filter((e) => !e.asExpected);
  return (
    <Card>
      <Text style={s.h}>{run.asExpected} of {run.total} examples as expected</Text>
      <Text style={s.body}>Checked {stamp(run.at)} on version {run.version}, with made-up examples only.</Text>
      {off.length ? off.map((e) => (
        <View key={`${e.rule}-${e.text}`} style={s.row}>
          <Text style={s.strong}>{e.expect ? 'Missed' : 'Asked for review when it should not'} · {names[e.rule] || e.rule}</Text>
          <Text style={s.small}>{LOCALE_WORDS[e.locale] || e.locale} · “{e.text}” · {e.why}</Text>
        </View>
      )) : <Text style={s.body}>Every example behaved as written.</Text>}
    </Card>
  );
}

function PreviewCard() {
  const [text, setText] = useState('');
  const [early, setEarly] = useState(true);
  const [out, setOut] = useState<RulePreview | null>(null);
  const { busy, run } = useAct();
  const go = async () => { const r = await run(() => ActivityApi.previewRule(text, early)); if (r) setOut(r); };
  return (
    <Card>
      <Text style={s.h}>Try a made-up message</Text>
      <Text style={s.body}>Type an example you wrote yourself, never a member’s message. What you type is not saved or logged.</Text>
      <View style={{ marginTop: space.md }}>
        <TextField label="Made-up message" value={text} onChangeText={(t) => { setText(t); setOut(null); }} multiline maxLength={2000} />
      </View>
      <CheckRow label="Read it as one of the sender’s first messages in a chat" description="Two rules (another app, contact details) read only those." checked={early} onPress={() => { setEarly((x) => !x); setOut(null); }} />
      <Button title="Preview" size="sm" full={false} loading={busy} disabled={!text.trim()} onPress={go} style={{ marginTop: space.sm }} />
      {out ? (
        <View style={{ marginTop: space.md, gap: space.xs }}>
          {out.rules.map((r) => <Text key={r.code} style={s.strong}>{r.name}{r.priority ? ` · ${PRIORITY_WORDS[r.priority]}` : ''}</Text>)}
          <Text style={s.small}>{out.note}</Text>
        </View>
      ) : null}
    </Card>
  );
}
