import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { errorMessage } from '../../api';
import {
  UtAdminInstance, UtAdminOverview, UtCriterion, UtDecision, UtFunding, UtInstance, UtLine, UtLineInput, UtPhase, UtTemplate, UtVocabulary, UtsavAdminApi, rupees,
} from '../../api/utsav';
import { useLoad } from '../../hooks/useAsync';
import { colors, fonts, space } from '../../theme';
import { Button, Card, CheckRow, EmptyState, ErrorState, FilterPills, InfoNote, KeyValue, Loading, RadioRow, SelectField, TextField, TextLink, Txt, UnderlineTabs, useToast } from '../../ui';
import { formatDate } from '../../utils/format';

/**
 * Team console > Events & competitions (Sambandh Utsav; backend controllers/utsavController.js).
 *
 * utsav.view reads; utsav.manage runs formats, events, institutions, hosting, reviewers and budget lines;
 * utsav.review decides held entries, appeals and the safety of words; utsav.finance records funding and
 * event ceilings; utsav.approve approves formats and rubrics, publishes events and approves results.
 * Organisation, annual and programme ceilings, Sambandh's own funds and distinction thresholds are for a
 * Super admin. The server refuses anyone else whatever this page shows, and checks readiness itself before
 * anything is published. Nothing here collects or pays money: budgets, funding and ceilings are plans and
 * recorded commitments.
 */

type Tab = 'overview' | 'formats' | 'rubrics' | 'events' | 'holds' | 'appeals' | 'institutions' | 'hosting' | 'ceilings' | 'coverage' | 'decisions';
type You = UtAdminOverview['you'];

const labelIn = (list: { key: string; label: string }[] | undefined, key: string | null | undefined) => (list || []).find((x) => x.key === key)?.label || key || '';
const words = (s: string) => s.replace(/_/g, ' ');
const cap = (s: string) => (s ? s[0].toUpperCase() + words(s.slice(1)) : s);
/** "18%" for basis points, rupees for amounts. */
const lineAmount = (l: Pick<UtLine, 'basis' | 'amount'>) => (l.basis === 'percent' ? `${l.amount / 100}%` : rupees(l.amount));
const NEXT: Record<string, string[]> = { draft: ['review', 'cancelled'], review: ['draft', 'published', 'cancelled'], published: ['postponed', 'completed', 'cancelled'], postponed: ['published', 'cancelled'], completed: [], cancelled: [] };
const STATUS_ACTION: Record<string, string> = { review: 'Send for review', draft: 'Back to draft', published: 'Publish', postponed: 'Postpone', completed: 'Complete', cancelled: 'Cancel the event' };
/** Who confirms each readiness area (same as the server's readiness.js). */
const AREA_PERMISSION: Record<string, keyof You> = { finance: 'finance', sponsorship: 'finance', safety: 'review', legal: 'approve', judging: 'manage', programme: 'manage', fulfilment: 'manage' };
const CRITERION_WORDS: Record<string, string> = { missing: 'No evidence', blocked: 'Blocked by a check', awaiting_confirmation: 'Needs a second person', not_applicable: 'Not applicable', confirmed: 'Passes' };
const RECOMMENDATION: Record<string, string> = { ready: 'Ready to publish', needs_resources: 'Needs resources', reduce_scope: 'Reduce the scope', postpone: 'Postpone' };

/** Runs a console action with a busy flag; shows the result or the server's reason. */
function useAct() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async <T,>(fn: () => Promise<T>, done?: string | ((r: T) => string)): Promise<T | null> => {
    setBusy(true);
    try {
      const r = await fn();
      if (done) toast.show(typeof done === 'function' ? done(r) : done);
      return r;
    } catch (e) {
      toast.show(errorMessage(e), 'error');
      return null;
    } finally { setBusy(false); }
  };
  return { busy, run };
}

export function UtsavAdmin() {
  const ov = useLoad(() => UtsavAdminApi.overview());
  const [tab, setTab] = useState<Tab>('overview');
  const [eventId, setEventId] = useState<string | null>(null);
  const [formatKey, setFormatKey] = useState<string | null>(null);
  if (ov.loading && !ov.data) return <Loading />;
  if (ov.error && !ov.data) return <ErrorState message={ov.error} onRetry={ov.reload} />;
  const o = ov.data!;
  const you = o.you;
  const tabs = ([
    { key: 'overview', label: 'Overview', show: true },
    { key: 'formats', label: 'Formats', show: true },
    { key: 'rubrics', label: 'Rubrics', show: true },
    { key: 'events', label: 'Events', show: true },
    { key: 'holds', label: 'Held entries', show: you.review },
    { key: 'appeals', label: 'Appeals', show: you.review },
    { key: 'institutions', label: 'Institutions', show: you.manage },
    { key: 'hosting', label: 'Hosting', show: you.manage },
    { key: 'ceilings', label: 'Ceilings and programmes', show: true },
    { key: 'coverage', label: 'Coverage', show: true },
    { key: 'decisions', label: 'Decision log', show: true },
  ] as { key: Tab; label: string; show: boolean }[]).filter((t) => t.show);
  const go = (t: Tab) => { setTab(t); if (t !== 'events') setEventId(null); if (t !== 'formats') setFormatKey(null); };
  return (
    <View style={{ gap: space.lg }}>
      <UnderlineTabs value={tab} onChange={go} options={tabs.map((t) => ({ key: t.key, label: t.label }))} />
      {tab === 'overview' ? <OverviewTab o={o} go={go} onChanged={ov.reload} /> : null}
      {tab === 'formats' ? (formatKey ? <FormatDetail key={formatKey} k={formatKey} o={o} onBack={() => setFormatKey(null)} onOpenEvent={(id) => { setEventId(id); setTab('events'); }} /> : <FormatsTab o={o} onOpen={setFormatKey} />) : null}
      {tab === 'rubrics' ? <RubricsTab you={you} /> : null}
      {tab === 'events' ? (eventId ? <EventDetail key={eventId} id={eventId} o={o} onBack={() => setEventId(null)} /> : <EventsTab o={o} onOpen={setEventId} />) : null}
      {tab === 'holds' ? <HoldsTab /> : null}
      {tab === 'appeals' ? <AppealsTab /> : null}
      {tab === 'institutions' ? <InstitutionsTab o={o} /> : null}
      {tab === 'hosting' ? <HostingTab onOpenEvent={(id) => { setEventId(id); setTab('events'); }} /> : null}
      {tab === 'ceilings' ? <CeilingsTab o={o} /> : null}
      {tab === 'coverage' ? <CoverageTab /> : null}
      {tab === 'decisions' ? <DecisionsTab /> : null}
    </View>
  );
}

// ---------------- Overview ----------------

function OverviewTab({ o, go, onChanged }: { o: UtAdminOverview; go: (t: Tab) => void; onChanged: () => void }) {
  const { busy, run } = useAct();
  const n = (r: Record<string, number>, k: string) => String(r[k] || 0);
  const you = o.you;
  return (
    <>
      <InfoNote icon="card-outline" text={o.money} />
      <Card>
        <Txt variant="section">Waiting for people</Txt>
        <KeyValue label="Entries held by the safety screen" value={String(o.held)} onPress={you.review ? () => go('holds') : undefined} />
        <KeyValue label="Appeals waiting" value={String(o.appealsOpen)} onPress={you.review ? () => go('appeals') : undefined} />
        <KeyValue label="Institutions waiting for verification" value={n(o.institutions, 'pending')} onPress={you.manage ? () => go('institutions') : undefined} />
        <KeyValue label="Applications to host waiting" value={n(o.hosting, 'pending')} onPress={you.manage ? () => go('hosting') : undefined} />
        <KeyValue label="Open tasks in Teams and work" value={String(o.tasksOpen)} last />
        {you.manage ? <Button title="Bring the tasks up to date" variant="outline" size="sm" full={false} loading={busy} style={{ marginTop: space.md }}
          onPress={async () => { await run(() => UtsavAdminApi.syncTasks(), (r) => `${r.opened} opened, ${r.refreshed} kept, ${r.closed} closed`); onChanged(); }} /> : null}
      </Card>
      <Card>
        <Txt variant="section">Catalogue</Txt>
        <KeyValue label="Formats in draft" value={n(o.formats, 'draft')} onPress={() => go('formats')} />
        <KeyValue label="Approved formats" value={n(o.formats, 'approved')} />
        <KeyValue label="Retired formats" value={n(o.formats, 'retired')} />
        <KeyValue label="First catalogue (B54)" value={String(o.firstCatalogue)} />
        <KeyValue label="Separately funded initiatives (kept in draft)" value={String(o.restricted)} />
        <KeyValue label="Coverage: rows with no format" value={`${o.coverage.gaps} of ${o.coverage.rows}`} onPress={() => go('coverage')} last />
        <Text style={[styles.small, { marginTop: space.sm }]}>Seeded formats are drafts. Nothing is published by itself: an approved format only allows events, and each event needs its own readiness and approval.</Text>
      </Card>
      <Card>
        <Txt variant="section">Events</Txt>
        {['draft', 'review', 'published', 'postponed', 'completed', 'cancelled'].map((s, i, all) => (
          <KeyValue key={s} label={words(s[0].toUpperCase() + s.slice(1))} value={n(o.events, s)} onPress={() => go('events')} last={i === all.length - 1} />
        ))}
        <KeyValue label="People registered (active)" value={n(o.registrations, 'active')} />
        <KeyValue label="Entries received" value={n(o.entries, 'submitted')} />
        <KeyValue label="Reserved for published events (maximum exposure)" value={rupees(o.reserved)} last />
      </Card>
      <Card>
        <Txt variant="section">Recent decisions</Txt>
        <DecisionList items={o.decisions} />
        <TextLink title="The whole log" onPress={() => go('decisions')} style={{ marginTop: space.md }} />
      </Card>
    </>
  );
}

const ROLE_WORDS: Record<string, string> = { member: 'a member', reviewer: 'a reviewer', organiser: 'an organiser' };

function DecisionList({ items }: { items: UtDecision[] }) {
  if (!items.length) return <Text style={styles.small}>None yet.</Text>;
  return (
    <>
      {items.map((d) => (
        <View key={d.id} style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>{words(d.subjectType)}: {words(d.action)} · {formatDate(d.at)}</Text>
            <Text style={styles.small}>{[d.actor ? `by ${d.actorName || (d.actor === 'system' ? 'the system' : d.actor)}` : `by ${ROLE_WORDS[d.actorRole] || 'a member'}`, d.actor ? `as ${d.authority}` : '', d.reason].filter(Boolean).join(' · ')}</Text>
          </View>
        </View>
      ))}
    </>
  );
}

// ---------------- Formats ----------------

function FormatsTab({ o, onOpen }: { o: UtAdminOverview; onOpen: (key: string) => void }) {
  const [status, setStatus] = useState<'all' | 'draft' | 'approved' | 'retired'>('all');
  const list = useLoad(() => UtsavAdminApi.templates(status === 'all' ? {} : { status }), [status]);
  const [creating, setCreating] = useState(false);
  const items = list.data?.items || [];
  return (
    <>
      <FilterPills value={status} onChange={setStatus} options={[{ key: 'all', label: 'All' }, { key: 'draft', label: 'Drafts' }, { key: 'approved', label: 'Approved' }, { key: 'retired', label: 'Retired' }]} />
      {o.you.manage ? (creating ? <NewFormat o={o} onDone={(key) => { setCreating(false); if (key) onOpen(key); }} /> : (
        <Button title="A new format" variant="outline" size="sm" full={false} onPress={() => setCreating(true)} style={{ alignSelf: 'flex-start' }} />
      )) : null}
      {list.loading && !list.data ? <Loading /> : list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : !items.length ? (
        <EmptyState icon="albums-outline" title="No formats here" />
      ) : o.vocabulary.groups.map((g) => {
        const inGroup = items.filter((t) => t.group === g.key);
        if (!inGroup.length) return null;
        return (
          <Card key={g.key}>
            <Txt variant="section">{g.key}. {g.label}</Txt>
            {inGroup.map((t, i) => (
              <KeyValue key={t.key} label={t.title} last={i === inGroup.length - 1} onPress={() => onOpen(t.key)}
                value={[t.status, `v${t.version}`, t.approvedVersion ? `approved v${t.approvedVersion}` : '', t.firstCatalogue ? 'first catalogue' : '', t.restricted ? 'separately funded' : '', t.gaps.length && t.status !== 'retired' ? `${t.gaps.length} to do` : ''].filter(Boolean).join(' · ')} />
            ))}
          </Card>
        );
      })}
    </>
  );
}

function NewFormat({ o, onDone }: { o: UtAdminOverview; onDone: (key: string | null) => void }) {
  const { busy, run } = useAct();
  const [group, setGroup] = useState('');
  const [title, setTitle] = useState('');
  const [purpose, setPurpose] = useState('');
  return (
    <Card>
      <Txt variant="section">A new format (a draft)</Txt>
      <SelectField label="Catalogue group" value={group} onChange={setGroup} placeholder="Choose" options={o.vocabulary.groups.filter((g) => g.key !== 'S').map((g) => ({ value: g.key, label: `${g.key}. ${g.label}` }))} />
      <TextField label="Title" value={title} onChangeText={setTitle} />
      <TextField label="Purpose" multiline value={purpose} onChangeText={setPurpose} helper="At least 20 characters: what it celebrates in human relationships." />
      <View style={styles.actions}>
        <Button title="Create the draft" size="sm" full={false} loading={busy} disabled={!group || title.trim().length < 3 || purpose.trim().length < 20}
          onPress={async () => { const t = await run(() => UtsavAdminApi.createTemplate({ group, title: title.trim(), purpose: purpose.trim() }), 'Draft created'); if (t) onDone(t.key); }} />
        <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => onDone(null)} />
      </View>
    </Card>
  );
}

function FormatDetail({ k, o, onBack, onOpenEvent }: { k: string; o: UtAdminOverview; onBack: () => void; onOpenEvent: (id: string) => void }) {
  const { data, setData, error, loading, reload } = useLoad(() => UtsavAdminApi.template(k), [k]);
  const { busy, run } = useAct();
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState('');
  const [arr, setArr] = useState({ funding: '', judging: '', fulfilment: '' });
  const [safetyNote, setSafetyNote] = useState('');
  const [retire, setRetire] = useState('');
  const v = o.vocabulary;
  const you = o.you;
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorState message={error} onRetry={reload} />;
  const t = data;
  const d = t.definition;
  const flags = t.safety.flags || [];
  const done = async (fn: () => Promise<UtTemplate>, msg: string) => { const r = await run(fn, msg); if (r) setData(r); };
  return (
    <>
      <TextLink title="All formats" onPress={onBack} />
      <Card>
        <Txt variant="section">{t.title}</Txt>
        <KeyValue label="Key" value={t.key} />
        <KeyValue label="Group" value={`${t.group}. ${labelIn(v.groups, t.group)}`} />
        <KeyValue label="Status" value={`${t.status}, version ${t.version}${t.approvedVersion ? `; approved version ${t.approvedVersion}` : ''}`} />
        <KeyValue label="First catalogue (B54)" value={t.firstCatalogue ? 'Yes' : 'No'} />
        {t.restricted ? <KeyValue label="Separately funded initiative" value={`${t.restricted}: a Super admin approves it, with funding, judging and fulfilment arrangements`} /> : null}
        <KeyValue label="Purpose" value={d.purpose} />
        <KeyValue label="Formats" value={d.formats.map((f) => labelIn(v.formats, f)).join(', ') || 'None'} />
        <KeyValue label="Participation" value={d.participation.map((p) => labelIn(v.participation, p)).join(', ')} />
        <KeyValue label="Rubric" value={d.rubric || 'None'} />
        <KeyValue label="Themes" value={d.themes.join(', ') || 'None'} />
        <KeyValue label="Frequency" value={labelIn(v.frequencies, d.frequency)} />
        <KeyValue label="Institutions can host it" value={d.hostable ? 'Yes' : 'No'} />
        <KeyValue label="This version" value={`${t.versionNote || 'No note'}${t.versionBy ? ` (by ${t.versionBy})` : ''}`} last />
        {d.brief ? <><Text style={styles.h}>Brief</Text><Text style={styles.body}>{d.brief}</Text></> : null}
        <Text style={styles.h}>Central rules</Text>
        <Text style={styles.body}>{d.rules || 'Not written yet.'}</Text>
        {flags.length ? <InfoNote tone={t.safety.clearedBy ? 'green' : 'amber'} style={{ marginTop: space.md }}
          text={`The safety screen held words in this version: ${(t.safety.labels || flags).join(', ')}.${t.safety.clearedBy ? ` Cleared by ${t.safety.clearedBy}: ${t.safety.note || ''}` : ''}`} /> : null}
      </Card>
      {t.gaps.length && t.status !== 'retired' ? <InfoNote tone="amber" title="Before this version can be approved" text={t.gaps.map((g) => `• ${g}`).join('\n')} /> : null}
      {you.manage && t.status !== 'retired' ? (editing ? <FormatEditor t={t} v={v} onSaved={(x) => { setData(x); setEditing(false); }} onCancel={() => setEditing(false)} /> : (
        <Button title="Write a new version" variant="outline" size="sm" full={false} onPress={() => setEditing(true)} style={{ alignSelf: 'flex-start' }} />
      )) : null}
      {you.approve && t.status !== 'retired' && !t.gaps.length ? (
        <Card>
          <Txt variant="section">Approve version {t.version}</Txt>
          <Text style={styles.small}>Someone other than its author approves it. Approval allows events to be made from it; it publishes nothing.</Text>
          {t.restricted ? (
            <>
              <Text style={[styles.small, { marginTop: space.sm }]}>A separately funded initiative: a Super admin only, with each arrangement described (at least 20 characters).</Text>
              <TextField label="Funding arrangements" multiline value={arr.funding} onChangeText={(x) => setArr({ ...arr, funding: x })} />
              <TextField label="Selection or judging arrangements" multiline value={arr.judging} onChangeText={(x) => setArr({ ...arr, judging: x })} />
              <TextField label="Fulfilment arrangements" multiline value={arr.fulfilment} onChangeText={(x) => setArr({ ...arr, fulfilment: x })} />
            </>
          ) : null}
          <TextField label="Note" optional value={note} onChangeText={setNote} />
          <Button title="Approve" size="sm" full={false} loading={busy} disabled={!!t.restricted && !you.superAdmin}
            onPress={() => done(() => UtsavAdminApi.approveTemplate(t.key, { note: note.trim(), ...(t.restricted ? { arrangements: arr } : {}) }), 'Approved')} />
        </Card>
      ) : null}
      {you.review && flags.length && !t.safety.clearedBy ? (
        <Card>
          <Txt variant="section">Clear the safety screen for this version</Txt>
          <Text style={styles.small}>When the words are literature, history or reflection, not encouragement of harm. Someone other than the version’s author.</Text>
          <TextField label="Why it is safe" multiline value={safetyNote} onChangeText={setSafetyNote} helper="At least 20 characters." />
          <Button title="Clear" size="sm" full={false} loading={busy} disabled={safetyNote.trim().length < 20} onPress={() => done(() => UtsavAdminApi.clearTemplateSafety(t.key, safetyNote.trim()), 'Cleared')} />
        </Card>
      ) : null}
      {t.versions?.length ? (
        <Card>
          <Txt variant="section">Versions</Txt>
          {t.versions.map((x) => <Text key={x.version} style={styles.body}>v{x.version} · {formatDate(x.at)} · {x.by} · {x.note || 'no note'}{x.safety.flags?.length ? ` · screen: ${x.safety.flags.join(', ')}` : ''}</Text>)}
        </Card>
      ) : null}
      {t.instances?.length ? (
        <Card>
          <Txt variant="section">Events made from it</Txt>
          {t.instances.map((x, i) => <KeyValue key={x.id} label={x.title} value={`${x.status} · format v${x.templateVersion}`} onPress={() => onOpenEvent(x.id)} last={i === t.instances!.length - 1} />)}
        </Card>
      ) : null}
      {you.approve && t.status !== 'retired' ? (
        <Card>
          <Txt variant="section">Retire the format</Txt>
          <Text style={styles.small}>No new events can be made from it; events already made keep their version.</Text>
          <TextField label="Reason" value={retire} onChangeText={setRetire} helper="At least 10 characters." />
          <Button title="Retire" variant="outline" size="sm" full={false} loading={busy} disabled={retire.trim().length < 10} onPress={() => done(() => UtsavAdminApi.retireTemplate(t.key, retire.trim()), 'Retired')} />
        </Card>
      ) : null}
    </>
  );
}

function FormatEditor({ t, v, onSaved, onCancel }: { t: UtTemplate; v: UtVocabulary; onSaved: (t: UtTemplate) => void; onCancel: () => void }) {
  const { busy, run } = useAct();
  const { data: rubrics } = useLoad(() => UtsavAdminApi.rubrics(), [], { onFocus: false });
  const d = t.definition;
  const [f, setF] = useState({ title: d.title || t.title, purpose: d.purpose, brief: d.brief || '', rules: d.rules || '', themes: d.themes.join(', '), frequency: d.frequency, rubric: d.rubric || '', note: '' });
  const [formats, setFormats] = useState<string[]>(d.formats);
  const [participation, setParticipation] = useState<string[]>(d.participation);
  const [hostable, setHostable] = useState(d.hostable);
  const toggle = (list: string[], set: (x: string[]) => void, key: string) => set(list.includes(key) ? list.filter((x) => x !== key) : [...list, key]);
  const save = async () => {
    const r = await run(() => UtsavAdminApi.updateTemplate(t.key, {
      title: f.title.trim(), purpose: f.purpose.trim(), brief: f.brief.trim(), rules: f.rules.trim(), frequency: f.frequency, rubric: f.rubric || null,
      themes: f.themes.split(',').map((x) => x.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_')).filter(Boolean), formats, participation, hostable, note: f.note.trim(),
    }), 'A new draft version is saved');
    if (r) onSaved(r);
  };
  return (
    <Card>
      <Txt variant="section">A new version (a draft)</Txt>
      <Text style={styles.small}>The approved version stays in use until this one is approved. Events already made keep their own version.</Text>
      <TextField label="Title" value={f.title} onChangeText={(x) => setF({ ...f, title: x })} />
      <TextField label="Purpose" multiline value={f.purpose} onChangeText={(x) => setF({ ...f, purpose: x })} />
      <TextField label="Brief" optional multiline value={f.brief} onChangeText={(x) => setF({ ...f, brief: x })} />
      <TextField label="Central rules" multiline value={f.rules} onChangeText={(x) => setF({ ...f, rules: x })} counter={6000}
        helper="Participation requirements, what is judged and what is not allowed. At least 40 characters before approval." />
      <Text style={styles.h}>Formats</Text>
      {v.formats.map((x) => <CheckRow key={x.key} boxed={false} label={x.label} description={x.text ? undefined : 'Not received online yet'} checked={formats.includes(x.key)} onPress={() => toggle(formats, setFormats, x.key)} />)}
      <Text style={styles.h}>Participation</Text>
      {v.participation.map((x) => <CheckRow key={x.key} boxed={false} label={x.label} description={x.open ? undefined : 'Not open yet'} checked={participation.includes(x.key)} onPress={() => toggle(participation, setParticipation, x.key)} />)}
      <SelectField label="Rubric" value={f.rubric} onChange={(x) => setF({ ...f, rubric: x })} placeholder="None" options={[{ value: '', label: 'None' }, ...(rubrics?.items || []).map((r) => ({ value: r.key, label: r.current.name }))]} />
      <SelectField label="Frequency" value={f.frequency} onChange={(x) => setF({ ...f, frequency: x })} options={v.frequencies.map((x) => ({ value: x.key, label: x.label }))} />
      <TextField label="Themes" value={f.themes} onChangeText={(x) => setF({ ...f, themes: x })} helper="Comma-separated, for example love, letters, memory. They connect the format to the coverage matrix." />
      <CheckRow label="Verified institutions can host it" checked={hostable} onPress={() => setHostable(!hostable)} />
      <TextField label="What changed" value={f.note} onChangeText={(x) => setF({ ...f, note: x })} containerStyle={{ marginTop: space.md }} />
      <View style={styles.actions}>
        <Button title="Save the new version" size="sm" full={false} loading={busy} onPress={save} />
        <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={onCancel} />
      </View>
    </Card>
  );
}

// ---------------- Rubrics ----------------

function RubricsTab({ you }: { you: You }) {
  const list = useLoad(() => UtsavAdminApi.rubrics());
  const { busy, run } = useAct();
  const [editing, setEditing] = useState<string | null>(null);
  const [rows, setRows] = useState<{ key: string; label: string; weight: string }[]>([]);
  const [thresholds, setThresholds] = useState<Record<string, string>>({});
  const { data: ov } = useLoad(() => UtsavAdminApi.overview(), [], { onFocus: false });
  if (list.loading && !list.data) return <Loading />;
  if (list.error && !list.data) return <ErrorState message={list.error} onRetry={list.reload} />;
  const sum = rows.reduce((a, r) => a + (Number(r.weight) || 0), 0);
  return (
    <>
      <InfoNote text="Weights are percentages that add up to 100. Distinction thresholds wait for calibration on real reviews and are set by a Super admin; until then only places are given." />
      {(list.data?.items || []).map((r) => (
        <Card key={r.key}>
          <Txt variant="section">{r.current.name}</Txt>
          <KeyValue label="Key" value={r.key} />
          <KeyValue label="Latest version" value={`v${r.current.version}, ${r.current.status}`} />
          <KeyValue label="Approved version in use" value={r.approved ? `v${r.approved.version}` : 'None yet'} />
          <KeyValue label="Calibration" value={`${r.calibration.reviews} of ${r.calibration.needs.reviews} reviews; ${r.calibration.entriesWithTwoOrMore} of ${r.calibration.needs.entriesWithTwoOrMore} entries with two or more${r.calibration.meanSpread !== null ? `; mean spread ${r.calibration.meanSpread} points` : ''}`} />
          <KeyValue label="Thresholds" value={r.approved?.thresholds?.length ? r.approved.thresholds.map((x) => `${x.label} from ${x.min}`).join('; ') : 'Not set'} last />
          <Text style={styles.h}>Criteria (v{r.current.version})</Text>
          {r.current.criteria.map((c) => <Text key={c.key} style={styles.body}>{c.label} · {c.weight}%</Text>)}
          <View style={styles.actions}>
            {you.approve && r.current.status === 'draft' ? <Button title={`Approve v${r.current.version}`} size="sm" full={false} loading={busy}
              onPress={async () => { if (await run(() => UtsavAdminApi.approveRubric(r.key, r.current.version), 'Approved')) list.reload(); }} /> : null}
            {you.manage ? <Button title="A new version" variant="outline" size="sm" full={false}
              onPress={() => { setEditing(r.key); setRows(r.current.criteria.map((c) => ({ key: c.key, label: c.label, weight: String(c.weight) }))); }} /> : null}
          </View>
          {editing === r.key ? (
            <View style={{ marginTop: space.md }}>
              {rows.map((row, i) => (
                <View key={i} style={styles.inline}>
                  <TextField value={row.key} onChangeText={(x) => setRows(rows.map((y, j) => (j === i ? { ...y, key: x } : y)))} placeholder="key" containerStyle={{ width: 130, marginBottom: 8 }} accessibilityLabel={`Criterion ${i + 1} key`} />
                  <TextField value={row.label} onChangeText={(x) => setRows(rows.map((y, j) => (j === i ? { ...y, label: x } : y)))} placeholder="Label" containerStyle={{ flex: 1, marginBottom: 8 }} accessibilityLabel={`Criterion ${i + 1} label`} />
                  <TextField value={row.weight} onChangeText={(x) => setRows(rows.map((y, j) => (j === i ? { ...y, weight: x.replace(/\D/g, '') } : y)))} placeholder="%" keyboardType="number-pad" containerStyle={{ width: 70, marginBottom: 8 }} accessibilityLabel={`Criterion ${i + 1} weight`} />
                </View>
              ))}
              <View style={styles.actions}>
                <TextLink title="Add a criterion" onPress={() => setRows([...rows, { key: '', label: '', weight: '' }])} />
                {rows.length > 2 ? <TextLink title="Remove the last" onPress={() => setRows(rows.slice(0, -1))} /> : null}
                <Text style={[styles.small, sum !== 100 && { color: colors.danger }]}>Total {sum}%</Text>
              </View>
              <View style={styles.actions}>
                <Button title="Save the draft version" size="sm" full={false} loading={busy} disabled={sum !== 100}
                  onPress={async () => { if (await run(() => UtsavAdminApi.saveRubric(r.key, { criteria: rows.map((x) => ({ key: x.key.trim(), label: x.label.trim(), weight: Number(x.weight) })) }), 'Saved as a draft')) { setEditing(null); list.reload(); } }} />
                <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => setEditing(null)} />
              </View>
            </View>
          ) : null}
          {you.superAdmin && r.approved && r.calibration.enough ? (
            <View style={{ marginTop: space.md }}>
              <Text style={styles.h}>Distinction thresholds for v{r.approved.version} (score out of 100)</Text>
              {(ov?.vocabulary.distinctions || []).map((x) => (
                <TextField key={x.key} label={x.label} optional value={thresholds[`${r.key}:${x.key}`] || ''} keyboardType="decimal-pad"
                  onChangeText={(val) => setThresholds({ ...thresholds, [`${r.key}:${x.key}`]: val.replace(/[^0-9.]/g, '') })} />
              ))}
              <Button title="Set the thresholds" size="sm" full={false} loading={busy}
                onPress={async () => {
                  const list2 = (ov?.vocabulary.distinctions || []).filter((x) => thresholds[`${r.key}:${x.key}`]).map((x) => ({ key: x.key, min: Number(thresholds[`${r.key}:${x.key}`]) }));
                  if (await run(() => UtsavAdminApi.setThresholds(r.key, r.approved!.version, list2), 'Thresholds set')) list.reload();
                }} />
            </View>
          ) : null}
        </Card>
      ))}
    </>
  );
}

// ---------------- Events ----------------

function EventsTab({ o, onOpen }: { o: UtAdminOverview; onOpen: (id: string) => void }) {
  const [status, setStatus] = useState('all');
  const list = useLoad(() => UtsavAdminApi.events(status === 'all' ? {} : { status }), [status]);
  const [creating, setCreating] = useState(false);
  const items = list.data?.items || [];
  return (
    <>
      <FilterPills value={status} onChange={setStatus} options={['all', 'draft', 'review', 'published', 'postponed', 'completed', 'cancelled'].map((s) => ({ key: s, label: s === 'all' ? 'All' : s[0].toUpperCase() + s.slice(1) }))} />
      {o.you.manage ? (creating ? <NewEvent o={o} onDone={(id) => { setCreating(false); if (id) onOpen(id); else list.reload(); }} /> : (
        <Button title="A new event from an approved format" variant="outline" size="sm" full={false} onPress={() => setCreating(true)} style={{ alignSelf: 'flex-start' }} />
      )) : null}
      {list.loading && !list.data ? <Loading /> : list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : !items.length ? (
        <EmptyState icon="calendar-outline" title="No events here" text="Events are made from approved formats, by the team or from an approved application to host." />
      ) : (
        <Card>
          {items.map((e, i) => (
            <KeyValue key={e.id} label={e.title} onPress={() => onOpen(e.id)} last={i === items.length - 1}
              value={[e.status, e.current.label, labelIn(o.vocabulary.languages, e.language), e.institutionId ? 'hosted' : '', e.resultsStatus !== 'none' ? `results ${e.resultsStatus}` : ''].filter(Boolean).join(' · ')} />
          ))}
        </Card>
      )}
    </>
  );
}

function NewEvent({ o, onDone }: { o: UtAdminOverview; onDone: (id: string | null) => void }) {
  const { busy, run } = useAct();
  const { data } = useLoad(() => UtsavAdminApi.templates({ status: 'approved' }), [], { onFocus: false });
  const [templateKey, setTemplateKey] = useState('');
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState('en');
  const approved = (data?.items || []).filter((t) => t.approvedVersion);
  return (
    <Card>
      <Txt variant="section">A new event (a draft)</Txt>
      {data && !approved.length ? <Text style={styles.small}>No format is approved yet. Approve a format first (Formats).</Text> : (
        <>
          <SelectField label="Approved format" value={templateKey} onChange={setTemplateKey} placeholder="Choose" options={approved.map((t) => ({ value: t.key, label: t.title, description: `approved v${t.approvedVersion}` }))} />
          <TextField label="Title" optional value={title} onChangeText={setTitle} helper="The format's title when empty." />
          <SelectField label="Language" value={language} onChange={setLanguage} options={o.vocabulary.languages.map((l) => ({ value: l.key, label: l.label }))} />
        </>
      )}
      <View style={styles.actions}>
        <Button title="Create the draft" size="sm" full={false} loading={busy} disabled={!templateKey}
          onPress={async () => { const r = await run(() => UtsavAdminApi.createEvent({ templateKey, language, ...(title.trim() ? { title: title.trim() } : {}) }), 'Draft event created'); if (r) onDone(r.id); }} />
        <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => onDone(null)} />
      </View>
    </Card>
  );
}

function EventDetail({ id, o, onBack }: { id: string; o: UtAdminOverview; onBack: () => void }) {
  const nav = useNavigation<any>();
  const { data, error, loading, reload } = useLoad(() => UtsavAdminApi.event(id), [id]);
  const { busy, run } = useAct();
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState(false);
  const [safetyNote, setSafetyNote] = useState('');
  const you = o.you;
  if (loading && !data) return <Loading />;
  if (error || !data) return <><TextLink title="All events" onPress={onBack} /><ErrorState message={error} onRetry={reload} /></>;
  const inst = data.instance;
  const r = data.readiness;
  const next = NEXT[inst.status] || [];
  const act = async <T,>(fn: () => Promise<T>, msg: string | ((x: T) => string)) => { if (await run(fn, msg)) reload(); };
  const count = (x: Record<string, number>) => Object.entries(x).map(([k, n]) => `${n} ${words(k)}`).join(', ') || 'none';
  return (
    <>
      <TextLink title="All events" onPress={onBack} />
      <Card>
        <Txt variant="section">{inst.title}</Txt>
        <KeyValue label="Status" value={`${cap(inst.status)}${inst.statusNote ? `: ${inst.statusNote}` : ''}`} />
        <KeyValue label="Format" value={`${data.view.format.title} (format v${inst.templateVersion})`} />
        <KeyValue label="Host" value={data.host ? `${data.host.name} (${data.host.status})` : 'Sambandh'} />
        <KeyValue label="Now" value={data.view.current.label} />
        <KeyValue label="Rules version" value={String(inst.rulesVersion)} />
        <KeyValue label="Registrations" value={count(data.counts.registrations)} />
        <KeyValue label="Entries" value={count(data.counts.entries)} />
        <KeyValue label="Results" value={inst.resultsStatus} />
        <KeyValue label="Reserved" value={inst.reservedAmount === null ? 'Nothing reserved' : `${rupees(inst.reservedAmount)} since ${formatDate(inst.reservedAt)}`} last />
        {['published', 'postponed', 'completed', 'cancelled'].includes(inst.status) ? <TextLink title="Open the public page" onPress={() => nav.navigate('PenEvent', { id: inst.id })} style={{ marginTop: space.md }} /> : null}
      </Card>

      <Card>
        <Txt variant="section">Status</Txt>
        {next.length ? (
          <>
            {next.some((s) => s === 'postponed' || s === 'cancelled') ? <TextField label="Reason (for postponing or cancelling; participants are told)" value={reason} onChangeText={setReason} helper="At least 10 characters." /> : null}
            <View style={styles.actions}>
              {next.map((s) => {
                const allowed = s === 'published' ? you.approve : you.manage;
                if (!allowed) return null;
                const needsReason = s === 'postponed' || s === 'cancelled';
                return <Button key={s} title={STATUS_ACTION[s] || s} size="sm" full={false} variant={s === 'published' ? 'primary' : 'outline'} loading={busy}
                  disabled={(needsReason && reason.trim().length < 10) || (s === 'published' && !r.ready)}
                  onPress={() => act(() => UtsavAdminApi.setStatus(inst.id, s, reason.trim()), `The event is ${s}`)} />;
              })}
            </View>
            {next.includes('published') && !r.ready ? <Text style={[styles.small, { marginTop: space.sm }]}>Publishing waits until every readiness criterion passes.</Text> : null}
          </>
        ) : <Text style={styles.small}>The event is closed.</Text>}
      </Card>

      <ReadinessCard d={data} you={you} onChanged={reload} />

      {r.safety.flags.length && !r.safety.cleared ? (
        <Card>
          <Txt variant="section">The safety screen held words in this event</Txt>
          <Text style={styles.body}>{r.safety.labels.join(', ')}</Text>
          {you.review ? (
            <>
              <TextField label="Why it is safe (literature, history or reflection)" multiline value={safetyNote} onChangeText={setSafetyNote} helper="At least 20 characters. It applies to this version only." />
              <Button title="Clear for this version" size="sm" full={false} loading={busy} disabled={safetyNote.trim().length < 20} onPress={() => act(() => UtsavAdminApi.clearEventSafety(inst.id, safetyNote.trim()), 'Cleared')} />
            </>
          ) : <Text style={styles.small}>A safety reviewer (utsav.review) clears them, or the words change.</Text>}
        </Card>
      ) : null}

      {you.manage && !['completed', 'cancelled'].includes(inst.status) ? (editing ? <EventEditor inst={inst} o={o} onSaved={() => { setEditing(false); reload(); }} onCancel={() => setEditing(false)} /> : (
        <Button title="Change the event" variant="outline" size="sm" full={false} onPress={() => setEditing(true)} style={{ alignSelf: 'flex-start' }} />
      )) : null}
      <EventFacts inst={inst} v={o.vocabulary} />
      <BudgetCard d={data} o={o} onChanged={reload} />
      <FundingCard d={data} o={o} onChanged={reload} />
      <ReviewersCard d={data} o={o} onChanged={reload} />
      <EntriesCard d={data} o={o} onChanged={reload} />
      <Card>
        <Txt variant="section">Versions</Txt>
        {data.versions.map((x) => <Text key={x.version} style={styles.body}>v{x.version} (rules v{x.rulesVersion}) · {formatDate(x.at)} · {x.by} · {x.note}</Text>)}
      </Card>
      <Card>
        <Txt variant="section">Decisions about this event</Txt>
        <DecisionList items={data.decisions} />
      </Card>
    </>
  );
}

function EventFacts({ inst, v }: { inst: UtInstance; v: UtVocabulary }) {
  return (
    <Card>
      <Txt variant="section">The event</Txt>
      <KeyValue label="Language, region" value={`${labelIn(v.languages, inst.language)}${inst.region ? `, ${inst.region}` : ''}`} />
      <KeyValue label="Where" value={`${inst.mode}${inst.venue ? `: ${inst.venue}` : ''}`} />
      <KeyValue label="Places" value={String(inst.capacity)} />
      <KeyValue label="Entries for each participant" value={String(inst.entriesPerParticipant)} />
      <KeyValue label="Recognised places" value={String(inst.awardPlaces)} />
      <KeyValue label="Published authors (budget)" value={String(inst.publishedAuthors)} />
      <KeyValue label="Participation" value={inst.participation.map((p) => labelIn(v.participation, p)).join(', ')} />
      <KeyValue label="Formats" value={inst.formats.map((f) => labelIn(v.formats, f)).join(', ')} />
      <KeyValue label="Rubric" value={inst.rubricKey ? `${inst.rubricKey} v${inst.rubricVersion ?? '?'}` : 'None'} />
      <KeyValue label="Reviews per entry" value={String(inst.reviewsPerEntry)} />
      <KeyValue label="Funding" value={labelIn(v.fundingFormats, inst.fundingFormat)} />
      <KeyValue label="Person responsible" value={inst.ownerId || 'Not named'} />
      <KeyValue label="Responsibilities" value={v.responsibilities.map((x) => `${x.label}: ${inst.responsibilities[x.key] || 'not set'}`).join('; ')} />
      <KeyValue label="Dates" value={inst.phases.map((p) => `${labelIn(v.phases, p.key)} ${p.start}${p.end !== p.start ? ` to ${p.end}` : ''}`).join('; ') || 'Not set'} last />
      {inst.rules ? <><Text style={styles.h}>Rules (v{inst.rulesVersion})</Text><Text style={styles.body}>{inst.rules}</Text></> : null}
      {inst.recognition ? <><Text style={styles.h}>Recognition</Text><Text style={styles.body}>{inst.recognition}</Text></> : null}
      {inst.context ? <><Text style={styles.h}>Cultural context</Text><Text style={styles.body}>{inst.context}</Text></> : null}
    </Card>
  );
}

function EventEditor({ inst, o, onSaved, onCancel }: { inst: UtInstance; o: UtAdminOverview; onSaved: () => void; onCancel: () => void }) {
  const v = o.vocabulary;
  const { busy, run } = useAct();
  const published = ['published', 'postponed'].includes(inst.status);
  const { data: tpl } = useLoad(() => UtsavAdminApi.template(inst.templateKey), [inst.templateKey], { onFocus: false });
  const { data: rubrics } = useLoad(() => UtsavAdminApi.rubrics(), [], { onFocus: false });
  const { data: programmes } = useLoad(() => UtsavAdminApi.programmes(), [], { onFocus: false });
  const [f, setF] = useState({
    title: inst.title, language: inst.language, region: inst.region, mode: inst.mode as string, venue: inst.venue, context: inst.context, capacity: String(inst.capacity),
    entriesPerParticipant: String(inst.entriesPerParticipant), awardPlaces: String(inst.awardPlaces), publishedAuthors: String(inst.publishedAuthors), reviewsPerEntry: String(inst.reviewsPerEntry),
    rubricVersion: inst.rubricVersion ? String(inst.rubricVersion) : '', frequency: inst.frequency, rules: inst.rules, recognition: inst.recognition, fundingFormat: inst.fundingFormat,
    ownerId: inst.ownerId || '', programmeId: inst.programmeId || '', note: '',
  });
  const [participation, setParticipation] = useState<string[]>(inst.participation);
  const [formats, setFormats] = useState<string[]>(inst.formats);
  const [resp, setResp] = useState<Record<string, string>>(inst.responsibilities);
  const [phases, setPhases] = useState<Record<string, { start: string; end: string }>>(Object.fromEntries(inst.phases.map((p) => [p.key, { start: p.start, end: p.end }])));
  const sc = inst.scenarios || {};
  const [scen, setScen] = useState<Record<string, { participants: string; assumption: string }>>(Object.fromEntries(['conservative', 'expected', 'high'].map((k) => {
    const x = (sc as any)[k];
    return [k, { participants: x ? String(x.participants) : '', assumption: x?.assumption || '' }];
  })));
  const [minutes, setMinutes] = useState(sc.minutesPerReview ? String(sc.minutesPerReview) : '');
  const set = (k: keyof typeof f) => (x: string) => setF({ ...f, [k]: x });
  const def = tpl ? (tpl.approvedVersion === inst.templateVersion && tpl.version !== inst.templateVersion ? tpl.approvedDefinition || tpl.definition : tpl.definition) : null;
  const allowedFormats = def?.formats || inst.formats;
  const rubric = (rubrics?.items || []).find((x) => x.key === inst.rubricKey);
  const approvedVersions = (rubric?.versions || []).filter((x) => x.status === 'approved').map((x) => x.version);
  const toggle = (list: string[], setList: (x: string[]) => void, key: string) => setList(list.includes(key) ? list.filter((x) => x !== key) : [...list, key]);
  const save = async () => {
    const changes: Record<string, unknown> = {
      title: f.title.trim(), region: f.region.trim(), mode: f.mode, venue: f.mode === 'online' ? '' : f.venue.trim(), context: f.context.trim(), capacity: Number(f.capacity || 0),
      entriesPerParticipant: Number(f.entriesPerParticipant || 1), awardPlaces: Number(f.awardPlaces || 0), publishedAuthors: Number(f.publishedAuthors || 0), reviewsPerEntry: Number(f.reviewsPerEntry || 2),
      frequency: f.frequency, rules: f.rules.trim(), recognition: f.recognition.trim(), fundingFormat: f.fundingFormat, ownerId: f.ownerId.trim() || null, programmeId: f.programmeId || null,
      participation, responsibilities: resp,
      phases: v.phases.map((p) => ({ key: p.key, ...phases[p.key] })).filter((p) => p.start).map((p) => ({ key: p.key, start: p.start, end: p.end || p.start })),
      scenarios: {
        ...Object.fromEntries(Object.entries(scen).filter(([, x]) => x.participants).map(([k, x]) => [k, { participants: Number(x.participants), assumption: x.assumption.trim() }])),
        ...(minutes ? { minutesPerReview: Number(minutes) } : {}),
      },
    };
    // Locked after publication: the language, the formats and the rubric version.
    if (!published) Object.assign(changes, { language: f.language, formats, ...(f.rubricVersion ? { rubricVersion: Number(f.rubricVersion) } : {}) });
    if (await run(() => UtsavAdminApi.updateEvent(inst.id, changes, f.note.trim()), (r) => (r.material ? 'Saved: a new rules version; participants are told' : 'Saved'))) onSaved();
  };
  return (
    <Card>
      <Txt variant="section">Change the event</Txt>
      {published ? <InfoNote tone="amber" text="The event is published. The language, formats and rubric cannot change. A change to the rules, formats, participation, entries, places or recognition makes a new rules version: participants must accept it, and they are told. A change that raises the maximum exposure must fit the funding and every ceiling." /> : null}
      <TextField label="Title" value={f.title} onChangeText={set('title')} containerStyle={{ marginTop: space.md }} />
      {!published ? <SelectField label="Language" value={f.language} onChange={set('language')} options={v.languages.map((l) => ({ value: l.key, label: l.label }))} /> : null}
      <TextField label="Region" optional value={f.region} onChangeText={set('region')} />
      {v.modes.map((m) => <RadioRow key={m} label={m === 'online' ? 'Online' : m === 'venue' ? 'At a venue' : 'Online and at a venue'} selected={f.mode === m} onPress={() => set('mode')(m)} style={{ marginBottom: 6 }} />)}
      {f.mode !== 'online' ? <TextField label="Venue" value={f.venue} onChangeText={set('venue')} /> : null}
      <TextField label="Cultural context" optional multiline value={f.context} onChangeText={set('context')} />
      <View style={styles.inline}>
        <TextField label="Places" value={f.capacity} onChangeText={(x) => set('capacity')(x.replace(/\D/g, ''))} keyboardType="number-pad" containerStyle={styles.num} />
        <TextField label="Entries each" value={f.entriesPerParticipant} onChangeText={(x) => set('entriesPerParticipant')(x.replace(/\D/g, ''))} keyboardType="number-pad" containerStyle={styles.num} />
        <TextField label="Recognised places" value={f.awardPlaces} onChangeText={(x) => set('awardPlaces')(x.replace(/\D/g, ''))} keyboardType="number-pad" containerStyle={styles.num} />
        <TextField label="Published authors" value={f.publishedAuthors} onChangeText={(x) => set('publishedAuthors')(x.replace(/\D/g, ''))} keyboardType="number-pad" containerStyle={styles.num} />
        <TextField label="Reviews per entry" value={f.reviewsPerEntry} onChangeText={(x) => set('reviewsPerEntry')(x.replace(/\D/g, ''))} keyboardType="number-pad" containerStyle={styles.num} />
      </View>
      <Text style={styles.h}>Participation</Text>
      {v.participation.filter((p) => p.open).map((p) => <CheckRow key={p.key} boxed={false} label={p.label} checked={participation.includes(p.key)} onPress={() => toggle(participation, setParticipation, p.key)} />)}
      {!published ? (
        <>
          <Text style={styles.h}>Formats (from the format’s approved version)</Text>
          {allowedFormats.map((k) => <CheckRow key={k} boxed={false} label={labelIn(v.formats, k)} checked={formats.includes(k)} onPress={() => toggle(formats, setFormats, k)} />)}
          {inst.rubricKey ? <SelectField label={`Rubric version (${inst.rubricKey})`} value={f.rubricVersion} onChange={set('rubricVersion')} placeholder="Choose an approved version"
            options={approvedVersions.map((n) => ({ value: String(n), label: `v${n}` }))} /> : null}
        </>
      ) : null}
      <SelectField label="Frequency" value={f.frequency} onChange={set('frequency')} options={v.frequencies.map((x) => ({ value: x.key, label: x.label }))} />
      <TextField label="Rules participants accept" multiline value={f.rules} onChangeText={set('rules')} counter={6000} />
      <TextField label="What recognised entries receive" optional multiline value={f.recognition} onChangeText={set('recognition')} helper="Only what is confirmed and funded. No unconfirmed prizes." />
      <SelectField label="Funding" value={f.fundingFormat} onChange={set('fundingFormat')} options={v.fundingFormats.map((x) => ({ value: x.key, label: x.label }))} />
      <TextField label="Person responsible (account id)" value={f.ownerId} onChangeText={set('ownerId')} autoCapitalize="none" />
      <SelectField label="Programme" value={f.programmeId} onChange={set('programmeId')} placeholder="None" options={[{ value: '', label: 'None' }, ...(programmes?.items || []).map((p) => ({ value: p.id, label: `${p.name}${p.year ? ` (${p.year})` : ''}` }))]} />
      <Text style={styles.h}>Who is responsible for what</Text>
      {v.responsibilities.map((x) => (
        <SelectField key={x.key} label={x.label} value={resp[x.key] || ''} onChange={(val) => setResp({ ...resp, [x.key]: val })} placeholder="Choose" options={v.responsible.map((w) => ({ value: w, label: w }))} />
      ))}
      <Text style={styles.h}>Dates (YYYY-MM-DD, India time; empty phases are left out)</Text>
      {v.phases.map((p) => (
        <View key={p.key} style={styles.inline}>
          <Text style={[styles.body, { flex: 1 }]}>{p.label}</Text>
          <TextField value={phases[p.key]?.start || ''} onChangeText={(x) => setPhases({ ...phases, [p.key]: { start: x.slice(0, 10), end: phases[p.key]?.end || '' } })} placeholder="Start" containerStyle={styles.date} accessibilityLabel={`${p.label} start`} />
          <TextField value={phases[p.key]?.end || ''} onChangeText={(x) => setPhases({ ...phases, [p.key]: { start: phases[p.key]?.start || '', end: x.slice(0, 10) } })} placeholder="End" containerStyle={styles.date} accessibilityLabel={`${p.label} end`} />
        </View>
      ))}
      <Text style={styles.h}>Scenarios (estimates, never promises)</Text>
      {['conservative', 'expected', 'high'].map((k) => (
        <View key={k} style={styles.inline}>
          <TextField label={`${k[0].toUpperCase()}${k.slice(1)}: participants`} value={scen[k].participants} onChangeText={(x) => setScen({ ...scen, [k]: { ...scen[k], participants: x.replace(/\D/g, '') } })} keyboardType="number-pad" containerStyle={{ width: 170 }} />
          <TextField label="Assumption" value={scen[k].assumption} onChangeText={(x) => setScen({ ...scen, [k]: { ...scen[k], assumption: x } })} containerStyle={{ flex: 1 }} />
        </View>
      ))}
      <TextField label="Minutes per review (workload estimate)" optional value={minutes} onChangeText={(x) => setMinutes(x.replace(/\D/g, ''))} keyboardType="number-pad" containerStyle={{ width: 260 }} />
      <TextField label="What changed and why" value={f.note} onChangeText={set('note')} helper={published ? 'Required for a change to the rules (at least 10 characters); participants are told.' : undefined} />
      <View style={styles.actions}>
        <Button title="Save" size="sm" full={false} loading={busy} onPress={save} />
        <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={onCancel} />
      </View>
    </Card>
  );
}

function ReadinessCard({ d, you, onChanged }: { d: UtAdminInstance; you: You; onChanged: () => void }) {
  const r = d.readiness;
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Card>
      <Txt variant="section">Readiness: {r.passed} of {r.total}</Txt>
      <KeyValue label="Recommendation" value={RECOMMENDATION[r.recommendation] || r.recommendation} />
      <KeyValue label="Reviewers" value={`${r.reviewers} confirmed; at least ${r.reviewersNeeded} needed`} />
      {r.capacityThatFits ? <KeyValue label="A capacity that fits the funding" value={String(r.capacityThatFits)} /> : null}
      <KeyValue label="Starts within 14 days" value={r.startsSoon ? 'Yes' : 'No'} last />
      <Text style={[styles.small, { marginTop: space.sm, marginBottom: space.sm }]}>A failing check blocks a criterion whatever was written. Money, safety and law need a second person to confirm the evidence.</Text>
      {r.criteria.map((c) => <CriterionRow key={c.key} c={c} id={d.instance.id} you={you} open={open === c.key} onToggle={() => setOpen(open === c.key ? null : c.key)} onChanged={onChanged} />)}
    </Card>
  );
}

function CriterionRow({ c, id, you, open, onToggle, onChanged }: { c: UtCriterion; id: string; you: You; open: boolean; onToggle: () => void; onChanged: () => void }) {
  const { busy, run } = useAct();
  const [status, setStatus] = useState<'evidence' | 'not_applicable' | 'missing'>(c.status === 'not_applicable' ? 'not_applicable' : 'evidence');
  const [evidence, setEvidence] = useState(c.evidence);
  const area = AREA_PERMISSION[c.area];
  const mayRecord = you.manage || (area ? you[area] : false);
  const mayConfirm = area ? you[area] : false;
  return (
    <View style={styles.criterion}>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.label, { color: c.passes ? colors.success : colors.text }]}>{c.label} · {CRITERION_WORDS[c.status] || c.status}{c.mandatory ? '' : ' · optional'}</Text>
          {!c.gate.ok ? <Text style={[styles.small, { color: colors.danger }]}>{c.gate.reason}</Text> : null}
          {c.evidence ? <Text style={styles.small}>{c.evidence} ({c.addedBy}{c.confirmedBy ? `; confirmed by ${c.confirmedBy}` : ''})</Text> : null}
        </View>
        {mayRecord || mayConfirm ? <TextLink title={open ? 'Close' : 'Work on it'} onPress={onToggle} size={13} /> : null}
      </View>
      {open ? (
        <View style={{ marginTop: space.sm }}>
          <Text style={styles.small}>{c.text}</Text>
          {mayRecord ? (
            <>
              <View style={[styles.actions, { marginTop: space.sm }]}>
                <RadioRow label="Evidence" selected={status === 'evidence'} onPress={() => setStatus('evidence')} boxed={false} />
                {!c.mandatory ? <RadioRow label="Not applicable" selected={status === 'not_applicable'} onPress={() => setStatus('not_applicable')} boxed={false} /> : null}
                <RadioRow label="Remove" selected={status === 'missing'} onPress={() => setStatus('missing')} boxed={false} />
              </View>
              {status !== 'missing' ? <TextField label={status === 'evidence' ? 'Evidence (what was checked, by whom, where it is kept)' : 'Why it does not apply'} multiline value={evidence} onChangeText={setEvidence}
                helper={status === 'evidence' ? 'At least 20 characters.' : 'At least 10 characters.'} /> : null}
              <Button title="Record" size="sm" full={false} loading={busy} disabled={status === 'evidence' ? evidence.trim().length < 20 : status === 'not_applicable' ? evidence.trim().length < 10 : false}
                onPress={async () => { if (await run(() => UtsavAdminApi.recordReadiness(id, c.key, { status, evidence: evidence.trim() }), 'Recorded')) onChanged(); }} />
            </>
          ) : null}
          {c.second && mayConfirm && c.evidence && !c.confirmedBy ? (
            <Button title="Confirm as the second person" variant="outline" size="sm" full={false} loading={busy} style={{ marginTop: space.sm }}
              onPress={async () => { if (await run(() => UtsavAdminApi.confirmReadiness(id, c.key), 'Confirmed')) onChanged(); }} />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const NO_LINE = { ledger: 'competition_operations', category: 'fixed', basis: 'lump', amount: '', label: '', assumption: '' };

function BudgetCard({ d, o, onChanged }: { d: UtAdminInstance; o: UtAdminOverview; onChanged: () => void }) {
  const v = o.vocabulary;
  const you = o.you;
  const sim = d.readiness.budget;
  const { busy, run } = useAct();
  const [line, setLine] = useState<typeof NO_LINE>(NO_LINE);
  const [editId, setEditId] = useState<string | null>(null);
  const [ceiling, setCeiling] = useState('');
  const [ceilingNote, setCeilingNote] = useState('');
  const may = you.manage || you.finance;
  const published = ['published', 'postponed'].includes(d.instance.status);
  if (!sim) return null;
  const toInput = (): UtLineInput => ({ ledger: line.ledger, category: line.category, basis: line.basis, label: line.label.trim(), assumption: line.assumption.trim(),
    amount: line.basis === 'percent' ? Math.round(Number(line.amount) * 100) : Number(line.amount) });
  const edit = (l: UtLine) => { setEditId(l.id); setLine({ ledger: l.ledger, category: l.category, basis: l.basis, label: l.label, assumption: l.assumption, amount: l.basis === 'percent' ? String(l.amount / 100) : String(l.amount) }); };
  const own = sim.ceilings.find((c) => c.level === 'instance');
  const max = sim.scenarios.maximum;
  return (
    <Card>
      <Txt variant="section">Budget</Txt>
      <Text style={styles.small}>Plans and commitments only: nothing here collects or pays money. The maximum is worked out with every place taken and every entry reviewed; only secured or received cash counts as funding, and in-kind contributions are never deducted.</Text>
      <KeyValue label="Maximum exposure" value={rupees(sim.maximum)} />
      <KeyValue label="Secured cash" value={rupees(sim.fundingSummary.securedCash)} />
      <KeyValue label="Of which Sambandh" value={rupees(sim.fundingSummary.sambandhSecured)} />
      <KeyValue label="In kind (listed, not deducted)" value={rupees(sim.fundingSummary.inKindSecured)} />
      <KeyValue label="Proposed (not counted)" value={rupees(sim.fundingSummary.proposed)} />
      <KeyValue label="Covered" value={sim.covered ? `Yes, ${rupees(sim.remaining)} to spare` : `No, ${rupees(-sim.remaining)} short`} />
      {sim.capacityThatFits ? <KeyValue label="A capacity that fits" value={String(sim.capacityThatFits)} /> : null}
      <KeyValue label="Reward liability at the maximum" value={rupees(sim.rewardLiability)} />
      <KeyValue label="Per participant, entry, recipient" value={[sim.unit.perParticipant, sim.unit.perSubmission, sim.unit.perRecipient].map((x) => (x === null ? '–' : rupees(x))).join(' / ')} last />
      {max ? <Text style={[styles.small, { marginTop: space.sm }]}>At the maximum: {v.categories.map((c) => `${c.label} ${rupees(max.byCategory[c.key] || 0)}`).join('; ')}.</Text> : null}
      {['conservative', 'expected', 'high'].filter((k) => sim.scenarios[k]).map((k) => (
        <Text key={k} style={styles.small}>{k[0].toUpperCase() + k.slice(1)} (estimate): {sim.scenarios[k].counts.participants} participants, {rupees(sim.scenarios[k].total)}{sim.assumptions[k] ? `: ${sim.assumptions[k]}` : ''}</Text>
      ))}
      <Text style={styles.h}>Ceilings</Text>
      {sim.ceilings.map((c, i) => <Text key={`${c.level}-${c.ref}-${i}`} style={[styles.small, !c.ok && { color: colors.danger }]}>{labelIn(v.ceilingLevels, c.level)}{c.label ? ` (${c.label})` : ''}: {c.missing ? 'not set' : `${rupees(c.used)} of ${rupees(c.amount)}`}{c.ok ? '' : ' · over'}</Text>)}
      {you.finance || you.superAdmin ? (
        <View style={[styles.inline, { marginTop: space.sm }]}>
          <TextField label="This event's ceiling (₹)" value={ceiling} onChangeText={(x) => setCeiling(x.replace(/\D/g, ''))} keyboardType="number-pad" placeholder={own?.amount ? String(own.amount) : ''} containerStyle={{ width: 200 }} />
          <TextField label="Note" optional value={ceilingNote} onChangeText={setCeilingNote} containerStyle={{ flex: 1 }} />
          <Button title="Set" size="sm" full={false} loading={busy} disabled={!ceiling} style={{ marginTop: 22 }}
            onPress={async () => { if (await run(() => UtsavAdminApi.setCeiling({ level: 'instance', ref: d.instance.id, amount: Number(ceiling), note: ceilingNote.trim() }), 'Ceiling set')) { setCeiling(''); onChanged(); } }} />
        </View>
      ) : null}
      <Text style={styles.h}>Lines</Text>
      {sim.lines.length ? sim.lines.map((l) => (
        <View key={l.id} style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>{l.label} · {lineAmount(l)} {labelIn(v.bases, l.basis).toLowerCase()}</Text>
            <Text style={styles.small}>{labelIn(v.categories, l.category)} · {labelIn(v.ledgers, l.ledger)}{l.assumption ? ` · ${l.assumption}` : ''}</Text>
          </View>
          {may ? <TextLink title="Change" size={13} onPress={() => edit(l)} /> : null}
          {may && !published ? <TextLink title="Remove" size={13} color={colors.danger} onPress={async () => { if (await run(() => UtsavAdminApi.removeLine(l.id), 'Removed')) onChanged(); }} /> : null}
        </View>
      )) : <Text style={styles.small}>No lines yet.</Text>}
      {may ? (
        <View style={{ marginTop: space.md }}>
          <Text style={styles.h}>{editId ? 'Change the line' : 'Add a line'}</Text>
          <TextField label="Label" value={line.label} onChangeText={(x) => setLine({ ...line, label: x })} />
          <SelectField label="Category (the formula's terms)" value={line.category} onChange={(x) => setLine({ ...line, category: x })} options={v.categories.map((x) => ({ value: x.key, label: x.label }))} />
          <SelectField label="How it grows" value={line.basis} onChange={(x) => setLine({ ...line, basis: x })} options={v.bases.map((x) => ({ value: x.key, label: x.label }))} />
          <SelectField label="Ledger" value={line.ledger} onChange={(x) => setLine({ ...line, ledger: x })} options={v.ledgers.map((x) => ({ value: x.key, label: x.label }))} />
          <TextField label={line.basis === 'percent' ? 'Percentage of the other lines' : 'Amount in rupees (each)'} value={line.amount} keyboardType="decimal-pad"
            onChangeText={(x) => setLine({ ...line, amount: x.replace(line.basis === 'percent' ? /[^0-9.]/g : /\D/g, '') })} />
          <TextField label="Assumption" optional={line.basis === 'lump'} value={line.assumption} onChangeText={(x) => setLine({ ...line, assumption: x })} helper="Where the figure comes from: a quote, a rate card, an estimate." />
          <View style={styles.actions}>
            <Button title={editId ? 'Save the line' : 'Add the line'} size="sm" full={false} loading={busy} disabled={!line.label.trim() || line.amount === ''}
              onPress={async () => {
                const ok = await run(() => (editId ? UtsavAdminApi.updateLine(editId, toInput()) : UtsavAdminApi.addLine(d.instance.id, toInput())), editId ? 'Line saved' : 'Line added');
                if (ok) { setLine(NO_LINE); setEditId(null); onChanged(); }
              }} />
            {editId ? <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => { setEditId(null); setLine(NO_LINE); }} /> : null}
          </View>
        </View>
      ) : null}
    </Card>
  );
}

function FundingCard({ d, o, onChanged }: { d: UtAdminInstance; o: UtAdminOverview; onChanged: () => void }) {
  const v = o.vocabulary;
  const you = o.you;
  const list = d.readiness.budget?.funding || [];
  const { busy, run } = useAct();
  const [add, setAdd] = useState({ source: 'sponsor_cash', party: '', amount: '', evidence: '' });
  const [evidence, setEvidence] = useState<Record<string, string>>({});
  const move = async (f: UtFunding, status: 'secured' | 'received' | 'withdrawn') => {
    if (await run(() => UtsavAdminApi.fundingStatus(f.id, status, (evidence[f.id] || '').trim()), `Funding ${status}`)) onChanged();
  };
  return (
    <Card>
      <Txt variant="section">Funding</Txt>
      <Text style={styles.small}>Recorded as proposed. A second person secures it with written evidence (a signed agreement; for Sambandh’s own budget, a Super admin’s authorisation).</Text>
      {list.length ? list.map((f) => (
        <View key={f.id} style={styles.criterion}>
          <Text style={styles.label}>{labelIn(v.sources, f.source)} · {f.party} · {rupees(f.amount)} · {f.status}</Text>
          <Text style={styles.small}>{f.evidence || 'No evidence yet'} (recorded by {f.addedBy}{f.confirmedBy ? `; secured by ${f.confirmedBy}` : ''})</Text>
          {you.finance || you.superAdmin ? (
            f.status === 'withdrawn' ? null : (
              <>
                <TextField label="Evidence" value={evidence[f.id] || ''} onChangeText={(x) => setEvidence({ ...evidence, [f.id]: x })} helper="At least 20 characters to secure or mark received; 5 to withdraw." containerStyle={{ marginTop: space.sm }} />
                <View style={styles.actions}>
                  {f.status === 'proposed' ? <Button title="Secure" size="sm" full={false} loading={busy} onPress={() => move(f, 'secured')} /> : null}
                  {f.status === 'secured' ? <Button title="Mark received" size="sm" full={false} loading={busy} onPress={() => move(f, 'received')} /> : null}
                  <Button title="Withdraw" variant="ghost" size="sm" full={false} loading={busy} onPress={() => move(f, 'withdrawn')} />
                </View>
              </>
            )
          ) : null}
        </View>
      )) : <Text style={styles.small}>No funding recorded.</Text>}
      {you.finance ? (
        <View style={{ marginTop: space.md }}>
          <Text style={styles.h}>Record funding (proposed)</Text>
          <SelectField label="Source" value={add.source} onChange={(x) => setAdd({ ...add, source: x })} options={v.sources.map((x) => ({ value: x.key, label: `${x.label}${x.cash ? '' : ' (not deducted)'}` }))} />
          <TextField label="Who provides it" value={add.party} onChangeText={(x) => setAdd({ ...add, party: x })} />
          <TextField label="Amount (₹)" value={add.amount} onChangeText={(x) => setAdd({ ...add, amount: x.replace(/\D/g, '') })} keyboardType="number-pad" />
          <TextField label="Evidence" optional value={add.evidence} onChangeText={(x) => setAdd({ ...add, evidence: x })} />
          <Button title="Record" size="sm" full={false} loading={busy} disabled={!add.amount || (add.source !== 'sambandh' && add.party.trim().length < 2)}
            onPress={async () => { if (await run(() => UtsavAdminApi.addFunding(d.instance.id, { source: add.source, party: add.party.trim(), amount: Number(add.amount), evidence: add.evidence.trim() }), 'Recorded as proposed')) { setAdd({ source: 'sponsor_cash', party: '', amount: '', evidence: '' }); onChanged(); } }} />
        </View>
      ) : null}
    </Card>
  );
}

function ReviewersCard({ d, o, onChanged }: { d: UtAdminInstance; o: UtAdminOverview; onChanged: () => void }) {
  const { busy, run } = useAct();
  const [userId, setUserId] = useState('');
  const [langs, setLangs] = useState(d.instance.language);
  const you = o.you;
  return (
    <Card>
      <Txt variant="section">Reviewers</Txt>
      <Text style={styles.small}>Nobody taking part in the event can review it. Reviewers see entry codes only and declare any conflict before reading.</Text>
      {d.reviewers.length ? d.reviewers.map((r) => (
        <View key={r.userId} style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>{r.name || 'No Pen name'}{r.handle ? ` (@${r.handle})` : ''}</Text>
            <Text style={styles.small}>{r.userId} · {r.languages.join(', ') || 'any language'}</Text>
          </View>
          {you.manage ? <TextLink title="Remove" size={13} color={colors.danger} onPress={async () => { if (await run(() => UtsavAdminApi.removeReviewer(d.instance.id, r.userId), 'Removed')) onChanged(); }} /> : null}
        </View>
      )) : <Text style={styles.small}>None yet.</Text>}
      {you.manage ? (
        <>
          <View style={[styles.inline, { marginTop: space.md }]}>
            <TextField label="Account id" value={userId} onChangeText={setUserId} autoCapitalize="none" containerStyle={{ flex: 1 }} />
            <TextField label="Languages" value={langs} onChangeText={setLangs} autoCapitalize="none" containerStyle={{ width: 140 }} helper="Comma-separated" />
          </View>
          <View style={styles.actions}>
            <Button title="Add the reviewer" size="sm" full={false} loading={busy} disabled={!userId.trim()}
              onPress={async () => { if (await run(() => UtsavAdminApi.addReviewer(d.instance.id, userId.trim(), langs.split(',').map((x) => x.trim()).filter(Boolean)), 'Reviewer added')) { setUserId(''); onChanged(); } }} />
            <Button title="Share out the entries" variant="outline" size="sm" full={false} loading={busy}
              onPress={async () => { if (await run(() => UtsavAdminApi.assign(d.instance.id), (r) => `${r.assigned} reviews assigned to ${r.reviewers} reviewers${r.short ? `; ${r.short} entries short of reviewers` : ''}`)) onChanged(); }} />
          </View>
        </>
      ) : null}
    </Card>
  );
}

function EntriesCard({ d, o, onChanged }: { d: UtAdminInstance; o: UtAdminOverview; onChanged: () => void }) {
  const { busy, run } = useAct();
  const [waiting, setWaiting] = useState<{ id: string; reason: string }[] | null>(null);
  const you = o.you;
  const inst = d.instance;
  return (
    <Card>
      <Txt variant="section">Entries and results</Txt>
      <Text style={styles.small}>Entry codes only; who wrote an entry is shown after the results are approved. Held and excluded entries are never shared out, ranked or rewarded.</Text>
      {d.entries.length ? d.entries.map((e) => (
        <View key={e.id} style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>{e.code} · {labelIn(o.vocabulary.formats, e.format)} · {e.status} · safety {e.safety}{e.moderation ? ' · reviews disagree' : ''}</Text>
            <Text style={styles.small}>{e.title || 'Untitled'} · reviews: {e.reviews.submitted} sent, {e.reviews.assigned} waiting, {e.reviews.conflicts} conflicts{e.flags.length ? ` · screen: ${e.flags.join(', ')}` : ''}{e.authorId ? ` · ${e.authorId}` : ''}</Text>
          </View>
        </View>
      )) : <Text style={styles.small}>No entries yet.</Text>}
      {d.results.length ? (
        <>
          <Text style={styles.h}>Results ({inst.resultsStatus})</Text>
          {d.results.map((x) => <Text key={x.submissionId} style={styles.body}>{x.place ? `Place ${x.place}` : 'Not placed'} · {x.code} · mean {x.mean} from {x.reviews} reviews{x.distinction ? ` · ${x.distinction}` : ''}{x.authorId ? ` · ${x.authorId}` : ''}</Text>)}
          <Text style={styles.small}>Members see places only, never these numbers.</Text>
        </>
      ) : null}
      {waiting?.length ? <Text style={[styles.small, { marginTop: space.sm }]}>Waiting: {waiting.length} entries ({[...new Set(waiting.map((w) => w.reason))].join('; ')}).</Text> : null}
      <View style={styles.actions}>
        {(you.review || you.manage) && inst.resultsStatus !== 'approved' ? <Button title="Compute the results" variant="outline" size="sm" full={false} loading={busy}
          onPress={async () => { const r = await run(() => UtsavAdminApi.computeResults(inst.id), (x) => `${x.results.length} ranked, ${x.waiting.length} waiting`); if (r) { setWaiting(r.waiting); onChanged(); } }} /> : null}
        {you.approve && inst.resultsStatus === 'provisional' ? <Button title="Approve the results" size="sm" full={false} loading={busy}
          onPress={async () => { if (await run(() => UtsavAdminApi.approveResults(inst.id), 'Results approved; entrants are told')) onChanged(); }} /> : null}
      </View>
    </Card>
  );
}

// ---------------- Held entries and appeals ----------------

function HoldsTab() {
  const list = useLoad(() => UtsavAdminApi.holds());
  const { busy, run } = useAct();
  const [notes, setNotes] = useState<Record<string, string>>({});
  if (list.loading && !list.data) return <Loading />;
  if (list.error && !list.data) return <ErrorState message={list.error} onRetry={list.reload} />;
  const items = list.data?.items || [];
  return (
    <>
      <InfoNote text="The screen holds an entry for a person to read. Clear it when it is literature, history or reflection; exclude it when it encourages harm, pressure or sharing someone's private life. If the writer may be at risk, follow the safety procedure. The writer is not shown here." />
      {!items.length ? <EmptyState icon="shield-checkmark-outline" title="No held entries" /> : items.map((h) => (
        <Card key={h.id}>
          <Txt variant="section">{h.event} · {h.code}</Txt>
          <Text style={styles.small}>{formatDate(h.createdAt)} · held for: {(h.labels?.length ? h.labels : h.flags).join('; ')}</Text>
          {h.reviewerNote ? <Text style={[styles.body, { marginTop: 4 }]}>A reviewer wrote: {h.reviewerNote}</Text> : null}
          {h.title ? <Text style={styles.h}>{h.title}</Text> : null}
          <Text style={[styles.body, styles.entryText]} selectable>{h.body}</Text>
          <TextField label="Your note" multiline value={notes[h.id] || ''} onChangeText={(x) => setNotes({ ...notes, [h.id]: x })} helper="At least 20 characters. The writer is told the outcome, not the note." containerStyle={{ marginTop: space.md }} />
          <View style={styles.actions}>
            <Button title="Clear it" size="sm" full={false} loading={busy} disabled={(notes[h.id] || '').trim().length < 20}
              onPress={async () => { if (await run(() => UtsavAdminApi.decideHold(h.id, 'cleared', notes[h.id].trim()), 'Cleared: it goes to the reviewers')) list.reload(); }} />
            <Button title="Exclude it" variant="outline" size="sm" full={false} loading={busy} disabled={(notes[h.id] || '').trim().length < 20}
              onPress={async () => { if (await run(() => UtsavAdminApi.decideHold(h.id, 'excluded', notes[h.id].trim()), 'Excluded')) list.reload(); }} />
          </View>
        </Card>
      ))}
    </>
  );
}

function AppealsTab() {
  const [status, setStatus] = useState<'open' | 'all'>('open');
  const list = useLoad(() => UtsavAdminApi.appeals(status === 'all' ? undefined : status), [status]);
  const { busy, run } = useAct();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const items = list.data?.items || [];
  return (
    <>
      <FilterPills value={status} onChange={setStatus} options={[{ key: 'open', label: 'Waiting' }, { key: 'all', label: 'All' }]} />
      {list.loading && !list.data ? <Loading /> : list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : !items.length ? <EmptyState icon="chatbox-ellipses-outline" title="No appeals" /> : items.map((a) => (
        <Card key={a.id}>
          <Txt variant="section">{a.event} · {a.code}</Txt>
          <Text style={styles.small}>{formatDate(a.createdAt)} · {a.status}</Text>
          <Text style={[styles.body, { marginTop: 6 }]}>{a.reason}</Text>
          {a.answer ? <Text style={[styles.small, { marginTop: 6 }]}>Answer: {a.answer}</Text> : null}
          {a.status === 'open' ? (
            <>
              <TextField label="Answer to the member" multiline value={answers[a.id] || ''} onChangeText={(x) => setAnswers({ ...answers, [a.id]: x })} helper="At least 20 characters. Upholding puts the results back to provisional for correction." containerStyle={{ marginTop: space.md }} />
              <View style={styles.actions}>
                <Button title="Uphold" size="sm" full={false} loading={busy} disabled={(answers[a.id] || '').trim().length < 20}
                  onPress={async () => { if (await run(() => UtsavAdminApi.decideAppeal(a.id, 'upheld', answers[a.id].trim()), 'Upheld')) list.reload(); }} />
                <Button title="Dismiss" variant="outline" size="sm" full={false} loading={busy} disabled={(answers[a.id] || '').trim().length < 20}
                  onPress={async () => { if (await run(() => UtsavAdminApi.decideAppeal(a.id, 'dismissed', answers[a.id].trim()), 'Dismissed')) list.reload(); }} />
              </View>
            </>
          ) : null}
        </Card>
      ))}
    </>
  );
}

// ---------------- Institutions and hosting ----------------

function InstitutionsTab({ o }: { o: UtAdminOverview }) {
  const [status, setStatus] = useState<'pending' | 'needs_info' | 'verified' | 'all'>('pending');
  const list = useLoad(() => UtsavAdminApi.institutions(status === 'all' ? undefined : status), [status]);
  const { busy, run } = useAct();
  const [form, setForm] = useState<Record<string, { status: string; method: string; note: string }>>({});
  const items = list.data?.items || [];
  return (
    <>
      <FilterPills value={status} onChange={setStatus} options={[{ key: 'pending', label: 'Waiting' }, { key: 'needs_info', label: 'More information' }, { key: 'verified', label: 'Verified' }, { key: 'all', label: 'All' }]} />
      <InfoNote text="Verify against official sources (a reply from the official address, a call to a published number, a registry) and record how. Nothing is assumed from an address or a name." />
      {list.loading && !list.data ? <Loading /> : list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : !items.length ? <EmptyState icon="business-outline" title="None here" /> : items.map((i) => {
        const f = form[i.id] || { status: 'verified', method: 'official_email_reply', note: '' };
        const setF = (x: Partial<typeof f>) => setForm({ ...form, [i.id]: { ...f, ...x } });
        return (
          <Card key={i.id}>
            <Txt variant="section">{i.name}</Txt>
            <KeyValue label="Kind" value={labelIn(o.vocabulary.institutionKinds, i.kind)} />
            <KeyValue label="City, country" value={`${i.city || '–'}, ${i.country}`} />
            <KeyValue label="Website" value={i.website} />
            <KeyValue label="Official address" value={i.officialEmail} />
            <KeyValue label="Coordinator" value={`${i.coordinatorRole} (${i.coordinatorId})`} />
            <KeyValue label="Can offer" value={i.resources.join(', ') || '–'} />
            <KeyValue label="Status" value={`${i.status}${i.decisionNote ? `: ${i.decisionNote}` : ''}`} last />
            {i.about ? <Text style={[styles.body, { marginTop: 6 }]}>{i.about}</Text> : null}
            {i.evidence?.method ? <Text style={styles.small}>Verified by {i.evidence.method}: {i.evidence.note}</Text> : null}
            <View style={{ marginTop: space.md }}>
              <SelectField label="Decision" value={f.status} onChange={(x) => setF({ status: x })} options={['verified', 'needs_info', 'rejected', 'suspended', 'pending'].map((x) => ({ value: x, label: words(x) }))} />
              {f.status === 'verified' ? <SelectField label="How it was checked" value={f.method} onChange={(x) => setF({ method: x })} options={o.vocabulary.methods.map((x) => ({ value: x, label: words(x) }))} /> : null}
              <TextField label="Note" multiline value={f.note} onChangeText={(x) => setF({ note: x })} helper={f.status === 'verified' ? 'At least 20 characters: what was checked.' : 'At least 10 characters. The coordinator sees it.'} />
              <Button title="Record the decision" size="sm" full={false} loading={busy} disabled={f.note.trim().length < (f.status === 'verified' ? 20 : 10)}
                onPress={async () => { if (await run(() => UtsavAdminApi.decideInstitution(i.id, { status: f.status, method: f.method, note: f.note.trim() }), 'Recorded; the coordinator is told')) list.reload(); }} />
            </View>
          </Card>
        );
      })}
    </>
  );
}

function HostingTab({ onOpenEvent }: { onOpenEvent: (id: string) => void }) {
  const [status, setStatus] = useState<'pending' | 'needs_info' | 'all'>('pending');
  const list = useLoad(() => UtsavAdminApi.hosting(status === 'all' ? undefined : status), [status]);
  const { busy, run } = useAct();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const items = list.data?.items || [];
  return (
    <>
      <FilterPills value={status} onChange={setStatus} options={[{ key: 'pending', label: 'Waiting' }, { key: 'needs_info', label: 'More information' }, { key: 'all', label: 'All' }]} />
      <InfoNote text="Approving makes a draft event from the format's approved version with the host's adaptation. It still needs every readiness criterion and an approval before anything is public." />
      {list.loading && !list.data ? <Loading /> : list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : !items.length ? <EmptyState icon="business-outline" title="None here" /> : items.map((h) => {
        const p = h.proposal || {};
        return (
          <Card key={h.id}>
            <Txt variant="section">{h.templateTitle || h.templateKey} (format v{h.templateVersion})</Txt>
            <KeyValue label="Status" value={`${h.status}${h.decisionNote ? `: ${h.decisionNote}` : ''}`} />
            <KeyValue label="Institution" value={h.institutionName || h.institutionId || '–'} />
            <KeyValue label="Applicant" value={h.applicantId} />
            <KeyValue label="Language, region" value={[p.language, p.region].filter(Boolean).join(', ') || '–'} />
            <KeyValue label="Where" value={[p.mode, p.venue].filter(Boolean).join(': ') || '–'} />
            <KeyValue label="Places" value={p.capacity ? String(p.capacity) : '–'} />
            <KeyValue label="Funding" value={p.fundingFormat || '–'} />
            <KeyValue label="Responsibilities" value={Object.entries(p.responsibilities || {}).map(([k, x]) => `${k}: ${x}`).join('; ') || '–'} last />
            {p.plan ? <><Text style={styles.h}>Plan</Text><Text style={styles.body}>{p.plan}</Text></> : null}
            {p.judges ? <><Text style={styles.h}>Judges offered</Text><Text style={styles.body}>{p.judges}</Text></> : null}
            {h.instanceId ? <TextLink title="Open the draft event" onPress={() => onOpenEvent(h.instanceId!)} style={{ marginTop: space.md }} /> : null}
            {['pending', 'needs_info'].includes(h.status) ? (
              <>
                <TextField label="Note to the applicant" multiline value={notes[h.id] || ''} onChangeText={(x) => setNotes({ ...notes, [h.id]: x })} helper="At least 10 characters." containerStyle={{ marginTop: space.md }} />
                <View style={styles.actions}>
                  {(['approved', 'needs_info', 'rejected'] as const).map((x) => (
                    <Button key={x} title={x === 'approved' ? 'Approve' : x === 'needs_info' ? 'Ask for more' : 'Decline'} size="sm" full={false} variant={x === 'approved' ? 'primary' : 'outline'} loading={busy}
                      disabled={(notes[h.id] || '').trim().length < 10} onPress={async () => { if (await run(() => UtsavAdminApi.decideHosting(h.id, x, notes[h.id].trim()), 'Recorded; the applicant is told')) list.reload(); }} />
                  ))}
                </View>
              </>
            ) : null}
          </Card>
        );
      })}
    </>
  );
}

// ---------------- Ceilings and programmes ----------------

function CeilingsTab({ o }: { o: UtAdminOverview }) {
  const v = o.vocabulary;
  const you = o.you;
  const list = useLoad(() => UtsavAdminApi.ceilings());
  const progs = useLoad(() => UtsavAdminApi.programmes());
  const { busy, run } = useAct();
  const [c, setC] = useState({ level: 'year', ref: '', amount: '', note: '' });
  const [p, setP] = useState({ kind: 'programme' as 'programme' | 'championship', name: '', purpose: '', year: '' });
  const superOnly = ['organisation', 'year', 'programme'].includes(c.level);
  const levels = v.ceilingLevels.filter((x) => x.key !== 'instance' || true);
  return (
    <>
      <InfoNote text="Ceilings at every level: an event can be published only when its maximum exposure fits its own ceiling and the programme, annual and organisation ceilings above it. A ceiling can never go below what is already reserved. Organisation, annual and programme ceilings: a Super admin." />
      <Card>
        <Txt variant="section">Ceilings</Txt>
        {list.loading && !list.data ? <Loading /> : (list.data?.items || []).length ? list.data!.items.map((x) => (
          <Text key={x.id} style={styles.body}>{labelIn(v.ceilingLevels, x.level)}{x.ref ? ` ${x.ref}` : ''}: {rupees(x.amount)}{x.note ? ` · ${x.note}` : ''} · {x.setBy} · {formatDate(x.updatedAt)}</Text>
        )) : <Text style={styles.small}>None set.</Text>}
        {you.finance || you.superAdmin ? (
          <View style={{ marginTop: space.md }}>
            <SelectField label="Level" value={c.level} onChange={(x) => setC({ ...c, level: x, ref: '' })} options={levels.map((x) => ({ value: x.key, label: x.label }))} />
            {c.level === 'year' ? <TextField label="Year" value={c.ref} onChangeText={(x) => setC({ ...c, ref: x.replace(/\D/g, '').slice(0, 4) })} keyboardType="number-pad" placeholder="2027" /> : null}
            {c.level === 'programme' ? <SelectField label="Programme" value={c.ref} onChange={(x) => setC({ ...c, ref: x })} placeholder="Choose" options={(progs.data?.items || []).map((x) => ({ value: x.id, label: x.name }))} /> : null}
            {['instance', 'reward', 'recipient'].includes(c.level) ? <TextField label={c.level === 'instance' ? 'Event id' : 'Event id (empty: every event)'} value={c.ref} onChangeText={(x) => setC({ ...c, ref: x.trim() })} autoCapitalize="none" /> : null}
            <TextField label="Amount (₹)" value={c.amount} onChangeText={(x) => setC({ ...c, amount: x.replace(/\D/g, '') })} keyboardType="number-pad" />
            <TextField label="Note" optional value={c.note} onChangeText={(x) => setC({ ...c, note: x })} />
            {superOnly && !you.superAdmin ? <Text style={styles.small}>Only a Super admin sets this level.</Text> : null}
            <Button title="Set the ceiling" size="sm" full={false} loading={busy} disabled={!c.amount || (superOnly && !you.superAdmin)}
              onPress={async () => { if (await run(() => UtsavAdminApi.setCeiling({ level: c.level, ref: c.ref, amount: Number(c.amount), note: c.note.trim() }), 'Ceiling set')) { setC({ ...c, amount: '', note: '' }); list.reload(); } }} />
          </View>
        ) : null}
      </Card>
      <Card>
        <Txt variant="section">Programmes and championships</Txt>
        {(progs.data?.items || []).length ? progs.data!.items.map((x) => <Text key={x.id} style={styles.body}>{x.name} · {x.kind}{x.year ? ` · ${x.year}` : ''} · {x.status} · {x.id}</Text>) : <Text style={styles.small}>None yet.</Text>}
        {you.manage ? (
          <View style={{ marginTop: space.md }}>
            <View style={styles.actions}>
              <RadioRow label="Programme" selected={p.kind === 'programme'} onPress={() => setP({ ...p, kind: 'programme' })} boxed={false} />
              <RadioRow label="Championship" selected={p.kind === 'championship'} onPress={() => setP({ ...p, kind: 'championship' })} boxed={false} />
            </View>
            <TextField label="Name" value={p.name} onChangeText={(x) => setP({ ...p, name: x })} />
            <TextField label="Purpose" optional multiline value={p.purpose} onChangeText={(x) => setP({ ...p, purpose: x })} />
            <TextField label="Year" optional value={p.year} onChangeText={(x) => setP({ ...p, year: x.replace(/\D/g, '').slice(0, 4) })} keyboardType="number-pad" />
            <Button title="Create" size="sm" full={false} loading={busy} disabled={p.name.trim().length < 3}
              onPress={async () => { if (await run(() => UtsavAdminApi.createProgramme({ kind: p.kind, name: p.name.trim(), purpose: p.purpose.trim(), year: p.year ? Number(p.year) : null }), 'Created')) { setP({ kind: 'programme', name: '', purpose: '', year: '' }); progs.reload(); } }} />
          </View>
        ) : null}
      </Card>
    </>
  );
}

// ---------------- Coverage and the decision log ----------------

function CoverageTab() {
  const { data, error, loading, reload } = useLoad(() => UtsavAdminApi.coverage());
  const [show, setShow] = useState<'gaps' | 'all'>('gaps');
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorState message={error} onRetry={reload} />;
  const rows = show === 'gaps' ? data.rows.filter((r) => r.gap) : data.rows;
  const groups = [...new Set(rows.map((r) => r.categoryLabel))];
  return (
    <>
      <InfoNote text={`Built from the platform's own taxonomy each time: ${data.total} rows, ${data.formats} formats, ${data.gaps.length} rows with no format. A gap is for the team to fill with a format written and approved by people; formats are never generated automatically.`} />
      <FilterPills value={show} onChange={setShow} options={[{ key: 'gaps', label: `Gaps (${data.gaps.length})` }, { key: 'all', label: 'All rows' }]} />
      {!rows.length ? <EmptyState icon="grid-outline" title="No gaps" /> : groups.map((g) => (
        <Card key={g}>
          <Txt variant="section">{g}</Txt>
          {rows.filter((r) => r.categoryLabel === g).map((r) => (
            <View key={`${r.category}:${r.key}`} style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>{r.label}</Text>
                <Text style={styles.small}>{r.gap ? `No format yet · themes: ${r.themes.join(', ') || 'none mapped'} · ${r.department}` : `${r.formatCount} formats (${r.approvedCount} approved), ${r.open} open now · ${r.frequency.join(', ')}`}</Text>
              </View>
            </View>
          ))}
        </Card>
      ))}
    </>
  );
}

function DecisionsTab() {
  const [items, setItems] = useState<UtDecision[]>([]);
  const [more, setMore] = useState(true);
  const first = useLoad(async () => { const r = await UtsavAdminApi.decisions({ limit: 50 }); setItems(r.items); setMore(r.items.length === 50); return r; });
  const { busy, run } = useAct();
  if (first.loading && !first.data) return <Loading />;
  if (first.error && !first.data) return <ErrorState message={first.error} onRetry={first.reload} />;
  return (
    <Card>
      <Txt variant="section">Decision log</Txt>
      <Text style={styles.small}>Who did something significant, when, why, under which authority and with what evidence. Rows are only ever added.</Text>
      <DecisionList items={items} />
      {more && items.length ? <Button title="Older" variant="ghost" size="sm" full={false} loading={busy} style={{ marginTop: space.md }}
        onPress={async () => { const r = await run(() => UtsavAdminApi.decisions({ before: items[items.length - 1].at, limit: 50 })); if (r) { setItems([...items, ...r.items]); setMore(r.items.length === 50); } }} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text, marginTop: space.md, marginBottom: 6 },
  label: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.textSoft },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10, paddingHorizontal: 2, borderBottomWidth: 1, borderBottomColor: colors.border },
  actions: { flexDirection: 'row', gap: space.md, marginTop: space.md, flexWrap: 'wrap', alignItems: 'center' },
  inline: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', alignItems: 'flex-start' },
  num: { width: 130 },
  date: { width: 120, marginBottom: 8 },
  criterion: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  entryText: { marginTop: space.sm, padding: space.md, borderRadius: 8, backgroundColor: colors.bg },
});

export type { UtPhase };
