import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '../../api';
import {
  HeritageAdminApi, HtConcept, HtConceptFull, HtConceptInput, HtDecision, HtOverview, HtRecord, HtRecordInput, HtReview, HtSource, HtStatus, HtVersion, HtVocabulary,
} from '../../api/heritage';
import { useLoad } from '../../hooks/useAsync';
import { colors, fonts, space } from '../../theme';
import { Button, Card, CheckRow, EmptyState, ErrorState, FilterPills, InfoNote, KeyValue, Loading, RadioRow, SelectField, TextField, TextLink, Txt, UnderlineTabs, useToast } from '../../ui';
import { formatDate } from '../../utils/format';

/**
 * Team console > Knowledge & traditions (backend controllers/heritageController.js, services/heritage/*).
 *
 * heritage.view reads; heritage.edit writes concepts, sources and records, sends versions for review and
 * links Utsav formats; heritage.review records reviews, only in the fields a Super admin appointed you for;
 * heritage.approve approves and withdraws. Three people for each approval: whoever wrote the version, an
 * appointed reviewer who confirms every check, and someone else who approves it. Members see approved
 * versions only. The server refuses anything else whatever this page shows.
 */

type Tab = 'overview' | 'concepts' | 'records' | 'sources' | 'reviewers' | 'formats' | 'decisions';
type Entity = 'concepts' | 'records';

const labelIn = (list: { key: string; label: string }[] | undefined, key: string | null | undefined) => (list || []).find((x) => x.key === key)?.label || key || '';
const words = (s: string) => s.replace(/_/g, ' ');
const STATUS_WORDS: Record<string, string> = { draft: 'Draft', in_review: 'Waiting for review', approved: 'Approved', withdrawn: 'Withdrawn' };
const VERIFICATION_WORDS: Record<string, string> = { unverified: 'Not checked', source_checked: 'Read in the named edition', scholar_reviewed: 'Reviewed and approved', disputed: 'Disputed' };
const VERDICT_WORDS: Record<string, string> = { approve: 'Approved', changes: 'Asked for changes', dispute: 'Disputed' };
const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
const statusLine = (it: { status: HtStatus; version: number; approvedVersion: number | null }) =>
  [STATUS_WORDS[it.status] || it.status, `version ${it.version}`, it.approvedVersion && it.approvedVersion !== it.version ? `members see version ${it.approvedVersion}` : ''].filter(Boolean).join(' · ');

/** Runs a console action with a busy flag; shows the result or the server's reason. */
function useAct() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async <T,>(fn: () => Promise<T>, done?: string): Promise<T | null> => {
    setBusy(true);
    try {
      const r = await fn();
      if (done) toast.show(done);
      return r;
    } catch (e) {
      toast.show(errorMessage(e), 'error');
      return null;
    } finally { setBusy(false); }
  };
  return { busy, run };
}

export function HeritageAdmin() {
  const ov = useLoad(() => HeritageAdminApi.overview());
  const [tab, setTab] = useState<Tab>('overview');
  const [conceptKey, setConceptKey] = useState<string | null>(null);
  const [recordId, setRecordId] = useState<string | null>(null);
  if (ov.loading && !ov.data) return <Loading />;
  if (ov.error && !ov.data) return <ErrorState message={ov.error} onRetry={ov.reload} />;
  const o = ov.data!;
  const tabs: { key: Tab; label: string }[] = [
    { key: 'overview', label: 'Overview' }, { key: 'concepts', label: 'Concepts' }, { key: 'records', label: 'Source records' }, { key: 'sources', label: 'Sources' },
    { key: 'reviewers', label: 'Reviewers' }, { key: 'formats', label: 'Event formats' }, { key: 'decisions', label: 'Decision log' },
  ];
  const go = (t: Tab) => { setTab(t); setConceptKey(null); setRecordId(null); };
  const openConcept = (key: string) => { setTab('concepts'); setRecordId(null); setConceptKey(key); };
  const openRecord = (id: string) => { setTab('records'); setConceptKey(null); setRecordId(id); };
  return (
    <View style={{ gap: space.lg }}>
      <UnderlineTabs value={tab} onChange={go} options={tabs} />
      {tab === 'overview' ? <OverviewTab o={o} go={go} onOpen={(e, id) => (e === 'concept' ? openConcept(id) : openRecord(id))} /> : null}
      {tab === 'concepts' ? (conceptKey ? <ConceptDetail key={conceptKey} k={conceptKey} o={o} onBack={() => setConceptKey(null)} onOpenRecord={openRecord} onChanged={ov.reload} />
        : <ConceptsTab o={o} onOpen={setConceptKey} />) : null}
      {tab === 'records' ? (recordId ? <RecordDetail key={recordId} id={recordId} o={o} onBack={() => setRecordId(null)} onOpenConcept={openConcept} onChanged={ov.reload} />
        : <RecordsTab o={o} onOpen={setRecordId} />) : null}
      {tab === 'sources' ? <SourcesTab o={o} /> : null}
      {tab === 'reviewers' ? <ReviewersTab o={o} onChanged={ov.reload} /> : null}
      {tab === 'formats' ? <FormatsTab o={o} onOpenConcept={openConcept} /> : null}
      {tab === 'decisions' ? <DecisionsTab /> : null}
    </View>
  );
}

// ---------------- Overview ----------------

function OverviewTab({ o, go, onOpen }: { o: HtOverview; go: (t: Tab) => void; onOpen: (entity: 'concept' | 'record', id: string) => void }) {
  const n = (r: Record<string, number>, k: string) => String(r[k] || 0);
  const you = o.you;
  const fields = you.appointedFields.map((f) => labelIn(o.vocabulary.fields, f).toLowerCase());
  return (
    <>
      <InfoNote icon="library-outline" text="Members see a concept or a source record only after an appointed reviewer for its field and a second person approve that exact version. The seeded entries are drafts from the directives of 31 December 2026. Traditions differ: nothing here is a rule for anyone." />
      <Card>
        <Txt variant="section">You</Txt>
        <Text style={styles.body}>
          {[you.edit ? 'You can write and send versions for review.' : 'You can read.', you.review ? (fields.length ? `You are appointed to review: ${fields.join(', ')}.` : 'You have the review permission, but no appointment yet: a Super admin appoints reviewers.') : '',
            you.approve ? 'You can approve versions you neither wrote nor reviewed, and withdraw approved ones.' : '', you.named ? '' : 'The console key cannot review or approve.'].filter(Boolean).join(' ')}
        </Text>
      </Card>
      <Card>
        <Txt variant="section">Waiting for people</Txt>
        {!o.queue.length ? <Text style={styles.small}>Nothing is waiting for review.</Text> : o.queue.map((q, i) => (
          <View key={`${q.entity}:${q.id}`} style={[styles.row, i === o.queue.length - 1 && { borderBottomWidth: 0 }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label} onPress={() => onOpen(q.entity, q.id)} accessibilityRole="link">{q.label} · version {q.version}</Text>
              <Text style={styles.small}>{labelIn(o.vocabulary.fields, q.field)}{q.blockers.length ? `: ${q.blockers.join(' ')}` : ': ready for approval.'}</Text>
            </View>
          </View>
        ))}
      </Card>
      <Card>
        <Txt variant="section">Knowledge</Txt>
        <KeyValue label="Concepts in draft" value={n(o.concepts, 'draft')} onPress={() => go('concepts')} />
        <KeyValue label="Concepts waiting for review" value={n(o.concepts, 'in_review')} />
        <KeyValue label="Concepts members can read" value={String(o.conceptsApproved)} />
        <KeyValue label="Source records" value={String(Object.values(o.records).reduce((a, b) => a + b, 0))} onPress={() => go('records')} />
        <KeyValue label="Source records members can read" value={String(o.recordsApproved)} />
        <KeyValue label="Records disputed by a reviewer" value={n(o.verification, 'disputed')} />
        <KeyValue label="Sources in the registry" value={String(o.sources)} onPress={() => go('sources')} />
        <KeyValue label="Appointed reviewers" value={String(o.reviewers)} onPress={() => go('reviewers')} last />
      </Card>
      <Card>
        <Txt variant="section">Where it is used</Txt>
        <KeyValue label="Event formats that draw on concepts" value={`${o.formats.ready} of ${o.formats.linked} have every concept approved`} onPress={() => go('formats')} />
        <KeyValue label="Pen themes" value={`${o.conceptsApproved ? 'Approved concepts can be chosen as themes' : 'None yet: themes appear once concepts are approved'}`} />
        <KeyValue label="Setu Guide" value={o.guideSwitch ? 'On: answers questions about approved concepts' : 'Off: a Super admin turns it on in Live features'} last />
        <Text style={[styles.small, { marginTop: space.sm }]}>An event of a format that draws on a concept cannot be published until the concept is approved. The Ayurvedic constitution and the evidence-based dimensions are never offered as Pen themes.</Text>
      </Card>
      <Card>
        <Txt variant="section">Recent decisions</Txt>
        <DecisionList items={o.decisions} />
        <TextLink title="The whole log" onPress={() => go('decisions')} style={{ marginTop: space.md }} />
      </Card>
    </>
  );
}

function DecisionList({ items }: { items: HtDecision[] }) {
  if (!items.length) return <Text style={styles.small}>None yet.</Text>;
  return (
    <>
      {items.map((d) => (
        <View key={d.id} style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>{words(d.subjectType)} {d.subjectId}: {words(d.action)} · {formatDate(d.at)}</Text>
            <Text style={styles.small}>{[`by ${d.actorName || (d.actor === 'system' ? 'the system' : d.actor === 'admin-key' ? 'the console key' : 'a former team member')}`, `as ${d.authority}`, d.reason].filter(Boolean).join(' · ')}</Text>
          </View>
        </View>
      ))}
    </>
  );
}

// ---------------- Concepts ----------------

function ConceptsTab({ o, onOpen }: { o: HtOverview; onOpen: (key: string) => void }) {
  const [status, setStatus] = useState<'all' | HtStatus>('all');
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const data = useLoad(() => HeritageAdminApi.concepts({ status: status === 'all' ? undefined : status, kind: kind || undefined, q: search || undefined }), [status, kind, search]);
  const [creating, setCreating] = useState(false);
  const items = data.data?.items || [];
  const v = o.vocabulary;
  return (
    <>
      <FilterPills value={status} onChange={setStatus} options={[{ key: 'all', label: 'All' }, { key: 'draft', label: 'Drafts' }, { key: 'in_review', label: 'Waiting for review' }, { key: 'approved', label: 'Approved' }, { key: 'withdrawn', label: 'Withdrawn' }]} />
      <View style={styles.inline}>
        <View style={{ flex: 1, minWidth: 220 }}><SelectField label="Kind" value={kind} onChange={setKind} placeholder="Every kind" options={[{ value: '', label: 'Every kind' }, ...v.kinds.map((k) => ({ value: k.key, label: k.label }))]} /></View>
        <View style={{ flex: 1, minWidth: 220 }}><TextField label="Find" value={q} onChangeText={setQ} placeholder="Name, Sanskrit or words of the summary" onSubmitEditing={() => setSearch(q.trim())} returnKeyType="search" onBlur={() => setSearch(q.trim())} /></View>
      </View>
      {o.you.edit ? (creating ? <NewConcept v={v} onDone={(key) => { setCreating(false); if (key) onOpen(key); }} /> : (
        <Button title="A new concept" variant="outline" size="sm" full={false} onPress={() => setCreating(true)} style={{ alignSelf: 'flex-start' }} />
      )) : null}
      {data.loading && !data.data ? <Loading /> : data.error && !data.data ? <ErrorState message={data.error} onRetry={data.reload} /> : !items.length ? (
        <EmptyState icon="library-outline" title="No concepts here" />
      ) : v.kinds.map((k) => {
        const inKind = items.filter((c) => c.kind === k.key);
        if (!inKind.length) return null;
        return (
          <Card key={k.key}>
            <Txt variant="section">{k.label}</Txt>
            <Text style={[styles.small, { marginBottom: space.sm }]}>{labelIn(v.bases, k.basis)}. Reviewed for {labelIn(v.fields, k.field).toLowerCase()}.</Text>
            {inKind.map((c, i) => (
              <KeyValue key={c.key} label={c.devanagari ? `${c.label} (${c.iast || c.key}, ${c.devanagari})` : c.label} last={i === inKind.length - 1} onPress={() => onOpen(c.key)}
                value={[statusLine(c), c.records ? `${c.records} record${c.records === 1 ? '' : 's'}` : '', c.lookAt.length ? 'words to look at' : ''].filter(Boolean).join(' · ')} />
            ))}
          </Card>
        );
      })}
    </>
  );
}

function NewConcept({ v, onDone }: { v: HtVocabulary; onDone: (key: string | null) => void }) {
  const { busy, run } = useAct();
  const [key, setKey] = useState('');
  const [kind, setKind] = useState('');
  const [label, setLabel] = useState('');
  const [summary, setSummary] = useState('');
  return (
    <Card>
      <Txt variant="section">A new concept (a draft)</Txt>
      <SelectField label="Kind" value={kind} onChange={setKind} placeholder="Choose" options={v.kinds.map((k) => ({ value: k.key, label: k.label }))} />
      <TextField label="Key" value={key} onChangeText={(t) => setKey(t.toLowerCase().replace(/[^a-z0-9_]/g, ''))} helper="Lowercase letters, numbers and underscores, for example kshama. It never changes." autoCapitalize="none" />
      <TextField label="Name in English" value={label} onChangeText={setLabel} />
      <TextField label="Summary" multiline value={summary} onChangeText={setSummary} helper="What it means, described and never prescribed. Sanskrit passages belong in source records, never typed here." />
      <View style={styles.actions}>
        <Button title="Create the draft" size="sm" full={false} loading={busy} disabled={!kind || key.length < 2 || label.trim().length < 2 || summary.trim().length < 10}
          onPress={async () => { const c = await run(() => HeritageAdminApi.createConcept({ key, kind, label: label.trim(), summary: summary.trim() }), 'Draft created'); if (c) onDone(c.key); }} />
        <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => onDone(null)} />
      </View>
    </Card>
  );
}

type ConceptForm = { label: string; devanagari: string; iast: string; summary: string; related: string; themes: string; lifeStage: string; safety: string; order: string; share: string; members: string; sections: Record<string, string> };
const conceptForm = (c: Omit<HtConcept, 'records'>): ConceptForm => ({
  label: c.label, devanagari: c.devanagari, iast: c.iast, summary: c.summary, related: (c.related || []).join(', '), themes: (c.detail.themes || []).join('\n'),
  lifeStage: c.detail.lifeStage || '', safety: c.detail.safety || '', order: c.detail.order ? String(c.detail.order) : '', share: c.detail.share ? String(c.detail.share) : '',
  members: (c.detail.members || []).join(', '), sections: { ...(c.detail.sections || {}) },
});
/** Only what changed, so an unchanged field never makes a new version. */
const conceptChanges = (from: ConceptForm, to: ConceptForm, kind: string): HtConceptInput => {
  const out: HtConceptInput = {};
  const detail: NonNullable<HtConceptInput['detail']> = {};
  for (const f of ['label', 'devanagari', 'iast', 'summary'] as const) if (from[f] !== to[f]) out[f] = to[f];
  if (from.related !== to.related) out.related = list(to.related);
  if (from.themes !== to.themes) detail.themes = lines(to.themes);
  if (from.lifeStage !== to.lifeStage) detail.lifeStage = to.lifeStage;
  if (from.safety !== to.safety) detail.safety = to.safety;
  if (from.order !== to.order && to.order) detail.order = Number(to.order);
  if (kind === 'ashrama' && from.share !== to.share && to.share) detail.share = Number(to.share);
  if (kind === 'framework' && from.members !== to.members) detail.members = list(to.members);
  if (['samskara', 'marriage'].includes(kind)) {
    const changed = Object.keys({ ...from.sections, ...to.sections }).filter((k) => (from.sections[k] || '') !== (to.sections[k] || ''));
    if (changed.length) detail.sections = Object.fromEntries(changed.map((k) => [k, to.sections[k] || '']));
  }
  if (Object.keys(detail).length) out.detail = detail;
  return out;
};

function ConceptDetail({ k, o, onBack, onOpenRecord, onChanged }: { k: string; o: HtOverview; onBack: () => void; onOpenRecord: (id: string) => void; onChanged: () => void }) {
  const { data, setData, error, loading, reload } = useLoad(() => HeritageAdminApi.concept(k), [k]);
  const { busy, run } = useAct();
  const [form, setForm] = useState<ConceptForm | null>(null);
  const [note, setNote] = useState('');
  const v = o.vocabulary;
  const you = o.you;
  const initial = useMemo(() => (data ? conceptForm(data) : null), [data]);
  if (loading && !data) return <Loading />;
  if (error || !data || !initial) return <ErrorState message={error} onRetry={reload} />;
  const c = data;
  const f = form || initial;
  const set = (patch: Partial<ConceptForm>) => setForm({ ...f, ...patch });
  const changes = conceptChanges(initial, f, c.kind);
  const dirty = Object.keys(changes).length > 0;
  const after = async () => { setData(await HeritageAdminApi.concept(k)); onChanged(); };
  const save = async () => {
    const r = await run(() => HeritageAdminApi.saveConcept(c.key, { ...changes, version: c.version, note: note.trim() || undefined }), `Saved as version ${c.version + 1}`);
    if (r) { setData({ ...r, blockers: r.blockers || [], approvedAlready: false } as HtConceptFull); setForm(null); setNote(''); onChanged(); }
  };
  const d = c.detail;
  const sectioned = ['samskara', 'marriage'].includes(c.kind);
  return (
    <>
      <TextLink title="All concepts" onPress={onBack} />
      <Card>
        <Txt variant="section">{c.label}</Txt>
        {c.devanagari || c.iast ? <Text style={styles.sanskrit}>{[c.devanagari, c.iast].filter(Boolean).join('  ·  ')}</Text> : null}
        <KeyValue label="Key" value={c.key} />
        <KeyValue label="Kind" value={labelIn(v.kinds, c.kind)} />
        <KeyValue label="Basis" value={labelIn(v.bases, c.basis)} />
        <KeyValue label="Reviewed for" value={labelIn(v.fields, c.field)} />
        <KeyValue label="Status" value={statusLine(c)} />
        {c.approvedAt ? <KeyValue label="Approved" value={formatDate(c.approvedAt)} /> : null}
        <KeyValue label="Seeded from the directives" value={c.seeded ? 'Yes' : 'No'} last />
        <Text style={styles.h}>Summary</Text>
        <Text style={styles.body}>{c.summary}</Text>
        {d.share ? <Text style={styles.small}>About {d.share}% of an idealised life, as the tradition describes it. Never a deadline.</Text> : null}
        {d.themes?.length ? <><Text style={styles.h}>Themes</Text>{d.themes.map((t) => <Text key={t} style={styles.body}>{t}</Text>)}</> : null}
        {d.members?.length ? <><Text style={styles.h}>Gathers</Text><Text style={styles.body}>{d.members.join(', ')}</Text></> : null}
        {d.sections ? v.sections.filter((s) => d.sections?.[s.key]).map((s) => <View key={s.key}><Text style={styles.h}>{s.label}</Text><Text style={styles.body}>{d.sections![s.key]}</Text></View>) : null}
        {d.safety ? <><Text style={styles.h}>Safety and legal considerations</Text><Text style={styles.body}>{d.safety}</Text></> : null}
        {c.related.length ? <><Text style={styles.h}>Related</Text><Text style={styles.body}>{c.related.join(', ')}</Text></> : null}
        {c.lookAt.length ? <InfoNote tone="amber" icon="eye-outline" style={{ marginTop: space.md }} text={`Words for the reviewer to look at in context (a hint, never a block): ${c.lookAt.join(', ')}.`} /> : null}
        {c.approved && c.approvedVersion !== c.version ? (
          <InfoNote icon="time-outline" style={{ marginTop: space.md }} text={`Members still read version ${c.approvedVersion}: "${c.approved.summary}"`} />
        ) : null}
      </Card>

      <Workflow entity="concepts" id={c.key} item={c} o={o} reviews={c.reviews} onDone={after} />

      {you.edit ? (
        <Card>
          <Txt variant="section">Write a new version</Txt>
          <Text style={[styles.small, { marginBottom: space.md }]}>Saving makes version {c.version + 1}, a draft. What members read changes only when the new version is approved.</Text>
          <TextField label="Name in English" value={f.label} onChangeText={(t) => set({ label: t })} />
          <View style={styles.inline}>
            <View style={{ flex: 1, minWidth: 200 }}><TextField label="Devanagari" optional value={f.devanagari} onChangeText={(t) => set({ devanagari: t })} /></View>
            <View style={{ flex: 1, minWidth: 200 }}><TextField label="Transliteration (IAST)" optional value={f.iast} onChangeText={(t) => set({ iast: t })} /></View>
          </View>
          <TextField label="Summary" multiline value={f.summary} onChangeText={(t) => set({ summary: t })} helper="Describe, never prescribe. Say where traditions differ." />
          <TextField label="Themes" optional multiline value={f.themes} onChangeText={(t) => set({ themes: t })} helper="One per line: what members may reflect on." />
          {c.kind === 'ashrama' ? <TextField label="Share of an idealised life (%)" value={f.share} onChangeText={(t) => set({ share: t.replace(/[^0-9]/g, '') })} keyboardType="numeric" /> : null}
          {c.kind === 'framework' ? <TextField label="Concepts it gathers" value={f.members} onChangeText={(t) => set({ members: t })} helper="Keys, separated by commas." autoCapitalize="none" /> : null}
          {['samskara', 'ashrama', 'purushartha'].includes(c.kind) ? <TextField label="Order" optional value={f.order} onChangeText={(t) => set({ order: t.replace(/[^0-9]/g, '') })} keyboardType="numeric" /> : null}
          {c.kind === 'samskara' ? <TextField label="Life stage" optional value={f.lifeStage} onChangeText={(t) => set({ lifeStage: t })} /> : null}
          {sectioned ? v.sections.map((s) => (
            <TextField key={s.key} label={s.label} optional multiline value={f.sections[s.key] || ''} onChangeText={(t) => set({ sections: { ...f.sections, [s.key]: t } })} />
          )) : null}
          <TextField label="Safety and legal considerations" optional multiline value={f.safety} onChangeText={(t) => set({ safety: t })} helper="Where it matters: never a substitute for medical care or the law, and nothing coerced." />
          <TextField label="Related concepts" optional value={f.related} onChangeText={(t) => set({ related: t })} helper="Keys, separated by commas. Evidence-based dimensions and traditional concepts are never related." autoCapitalize="none" />
          <TextField label="What changed" optional value={note} onChangeText={setNote} />
          <View style={styles.actions}>
            <Button title="Save the new version" size="sm" full={false} loading={busy} disabled={!dirty} onPress={save} />
            {dirty ? <Button title="Discard" variant="ghost" size="sm" full={false} onPress={() => setForm(null)} /> : null}
          </View>
        </Card>
      ) : null}

      <Card>
        <Txt variant="section">Source records</Txt>
        {!c.records.length ? <Text style={styles.small}>None yet. A passage is added as a record of a source, with its reference and the edition it was read in.</Text> : c.records.map((r, i) => (
          <KeyValue key={r.id} label={`${r.sourceId} ${r.reference}`.trim()} value={`${STATUS_WORDS[r.status] || r.status} · ${VERIFICATION_WORDS[r.verification] || r.verification}`} onPress={() => onOpenRecord(r.id)} last={i === c.records.length - 1} />
        ))}
      </Card>
      {c.formats.length ? (
        <Card>
          <Txt variant="section">Event formats that draw on it</Txt>
          <Text style={styles.body}>{c.formats.map((x) => x.templateKey).join(', ')}</Text>
          <Text style={[styles.small, { marginTop: 4 }]}>Their events wait until this concept is approved.</Text>
        </Card>
      ) : null}
      <History versions={c.versions} decisions={c.decisions} />
    </>
  );
}

/** Send for review, review, approve and withdraw: the same for concepts and records. */
function Workflow({ entity, id, item, o, reviews, onDone }: {
  entity: Entity; id: string; item: { status: HtStatus; version: number; approvedVersion: number | null; field: string; blockers: string[]; approvedAlready: boolean }; o: HtOverview; reviews: HtReview[]; onDone: () => void;
}) {
  const { busy, run } = useAct();
  const you = o.you;
  const v = o.vocabulary;
  const [verdict, setVerdict] = useState<'approve' | 'changes' | 'dispute'>('approve');
  const [checked, setChecked] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const appointed = you.appointedFields.includes(item.field);
  const onThis = reviews.filter((r) => r.version === item.version);
  const act = async (fn: () => Promise<unknown>, msg: string) => { if (await run(fn, msg)) { setNote(''); setReason(''); setChecked([]); onDone(); } };
  return (
    <Card>
      <Txt variant="section">Review and approval</Txt>
      {item.approvedAlready ? <Text style={styles.body}>Version {item.version} is approved: members can read it.</Text> : item.blockers.length ? (
        <>
          <Text style={styles.label}>Before version {item.version} can be approved</Text>
          {item.blockers.map((b) => <Text key={b} style={styles.body}>{b}</Text>)}
        </>
      ) : <Text style={styles.body}>Version {item.version} can be approved by someone with approval rights who neither wrote nor reviewed it.</Text>}

      {onThis.length ? (
        <>
          <Text style={styles.h}>Reviews of this version</Text>
          {onThis.map((r) => (
            <View key={r.id} style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>{VERDICT_WORDS[r.verdict]} by {r.reviewerName || 'a former reviewer'} · {formatDate(r.at)}</Text>
                <Text style={styles.small}>{labelIn(v.fields, r.field)}{r.note ? ` · ${r.note}` : ''}</Text>
              </View>
            </View>
          ))}
        </>
      ) : null}

      {you.edit && (item.status === 'draft') ? (
        <View style={styles.actions}>
          <Button title={`Send version ${item.version} for review`} size="sm" full={false} loading={busy} onPress={() => act(() => HeritageAdminApi.submit(entity, id, item.version), 'Sent for review')} />
        </View>
      ) : null}

      {you.review && appointed && item.status === 'in_review' ? (
        <View style={{ marginTop: space.lg }}>
          <Text style={styles.h}>Your review of version {item.version}</Text>
          {(['approve', 'changes', 'dispute'] as const).map((x) => <RadioRow key={x} label={labelIn(v.verdicts, x)} selected={verdict === x} onPress={() => setVerdict(x)} style={{ marginBottom: 6 }} />)}
          {verdict === 'approve' ? (
            <>
              <Text style={[styles.small, { marginVertical: space.sm }]}>Approving means confirming every check. If one does not hold, ask for changes instead.</Text>
              {v.checks.map((ch) => <CheckRow key={ch.key} boxed={false} label={ch.text} checked={checked.includes(ch.key)} onPress={() => setChecked(checked.includes(ch.key) ? checked.filter((x) => x !== ch.key) : [...checked, ch.key])} />)}
            </>
          ) : null}
          <TextField label={verdict === 'approve' ? 'Note' : 'What needs to change, or what is disputed'} optional={verdict === 'approve'} multiline value={note} onChangeText={setNote} />
          <Button title="Record the review" size="sm" full={false} loading={busy}
            disabled={verdict === 'approve' ? checked.length !== v.checks.length : note.trim().length < 10}
            onPress={() => act(() => HeritageAdminApi.review(entity, id, { version: item.version, verdict, checked: verdict === 'approve' ? checked : [], note: note.trim() }), 'Review recorded')} />
        </View>
      ) : you.review && !appointed && item.status === 'in_review' ? (
        <Text style={[styles.small, { marginTop: space.md }]}>You are not appointed for {labelIn(v.fields, item.field).toLowerCase()}, so you cannot review this.</Text>
      ) : null}

      {you.approve && item.status === 'in_review' && !item.blockers.length ? (
        <View style={styles.actions}>
          <Button title={`Approve version ${item.version}`} size="sm" full={false} loading={busy} onPress={() => act(() => HeritageAdminApi.approve(entity, id, item.version), 'Approved: members can read it now')} />
        </View>
      ) : null}

      {you.approve && item.status !== 'withdrawn' && (item.approvedVersion || item.status === 'approved') ? (
        <View style={{ marginTop: space.lg }}>
          <TextField label="Why it is withdrawn" value={reason} onChangeText={setReason} helper="Members stop seeing it at once. A later version is shown only once it is approved in its turn." />
          <Button title="Withdraw" variant="outline" size="sm" full={false} loading={busy} disabled={reason.trim().length < 10} onPress={() => act(() => HeritageAdminApi.withdraw(entity, id, reason.trim()), 'Withdrawn')} />
        </View>
      ) : null}
    </Card>
  );
}

function History({ versions, decisions }: { versions: HtVersion[]; decisions: HtDecision[] }) {
  return (
    <Card>
      <Txt variant="section">Versions</Txt>
      {versions.map((x) => (
        <View key={x.version} style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Version {x.version} · {formatDate(x.at)}</Text>
            <Text style={styles.small}>{[x.note, x.byName ? `by ${x.byName}` : x.by === 'system' ? 'from the directives' : ''].filter(Boolean).join(' · ')}</Text>
          </View>
        </View>
      ))}
      <Text style={styles.h}>Decisions</Text>
      <DecisionList items={decisions} />
    </Card>
  );
}

// ---------------- Records ----------------

function RecordsTab({ o, onOpen }: { o: HtOverview; onOpen: (id: string) => void }) {
  const [status, setStatus] = useState<'all' | HtStatus>('all');
  const data = useLoad(() => HeritageAdminApi.records({ status: status === 'all' ? undefined : status }), [status]);
  const [creating, setCreating] = useState(false);
  const items = data.data?.items || [];
  return (
    <>
      <InfoNote icon="book-outline" text="A record is one passage, practice, interpretation, list or piece of evidence from a source in the registry. A passage needs its reference, the address where it was read and how it was checked against the named edition. Nothing is typed from memory." />
      <FilterPills value={status} onChange={setStatus} options={[{ key: 'all', label: 'All' }, { key: 'draft', label: 'Drafts' }, { key: 'in_review', label: 'Waiting for review' }, { key: 'approved', label: 'Approved' }, { key: 'withdrawn', label: 'Withdrawn' }]} />
      {o.you.edit ? (creating ? <NewRecord o={o} onDone={(id) => { setCreating(false); if (id) onOpen(id); }} /> : (
        <Button title="A new record" variant="outline" size="sm" full={false} onPress={() => setCreating(true)} style={{ alignSelf: 'flex-start' }} />
      )) : null}
      {data.loading && !data.data ? <Loading /> : data.error && !data.data ? <ErrorState message={data.error} onRetry={data.reload} /> : !items.length ? (
        <EmptyState icon="book-outline" title="No records here" />
      ) : (
        <Card>
          {items.map((r, i) => (
            <KeyValue key={r.id} label={`${r.work} ${r.reference}`.trim()} last={i === items.length - 1} onPress={() => onOpen(r.id)}
              value={[statusLine(r), VERIFICATION_WORDS[r.verification] || r.verification, labelIn(o.vocabulary.licences, r.licence), r.sourceTranslator].filter(Boolean).join(' · ')} />
          ))}
        </Card>
      )}
    </>
  );
}

function NewRecord({ o, onDone }: { o: HtOverview; onDone: (id: string | null) => void }) {
  const { busy, run } = useAct();
  const sources = useLoad(() => HeritageAdminApi.sources());
  const v = o.vocabulary;
  const [f, setF] = useState({ id: '', sourceId: '', recordType: 'text', nature: 'smriti', reference: '', concepts: '', original: '', translation: '', translator: '', url: '', checked: '', items: '' });
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch });
  const body = (): HtRecordInput => ({
    id: f.id, sourceId: f.sourceId, recordType: f.recordType, nature: f.nature, reference: f.reference.trim(), concepts: list(f.concepts),
    ...(f.original.trim() ? { original: f.original.trim() } : {}), ...(f.translation.trim() ? { translation: f.translation.trim(), translator: f.translator.trim() } : {}),
    ...(f.url.trim() ? { url: f.url.trim() } : {}), ...(f.checked.trim() ? { checked: f.checked.trim() } : {}), ...(f.recordType === 'enumeration' ? { items: lines(f.items) } : {}),
  });
  return (
    <Card>
      <Txt variant="section">A new record (a draft)</Txt>
      <SelectField label="Source" value={f.sourceId} onChange={(x) => set({ sourceId: x })} placeholder="Choose"
        options={(sources.data?.items || []).filter((s) => s.status !== 'withdrawn').map((s) => ({ value: s.id, label: `${s.work}${s.translator ? `, ${s.translator}` : ''}${s.year ? ` (${s.year})` : ''}` }))} />
      <TextField label="Record id" value={f.id} onChangeText={(t) => set({ id: t.toLowerCase().replace(/[^a-z0-9_]/g, '') })} helper="For example griffith_rv_10_85_47." autoCapitalize="none" />
      <View style={styles.inline}>
        <View style={{ flex: 1, minWidth: 200 }}><SelectField label="Kind of record" value={f.recordType} onChange={(x) => set({ recordType: x })} options={v.recordTypes.map((t) => ({ value: t.key, label: t.label }))} /></View>
        <View style={{ flex: 1, minWidth: 200 }}><SelectField label="Nature" value={f.nature} onChange={(x) => set({ nature: x })} options={v.natures.map((t) => ({ value: t.key, label: t.label }))} /></View>
      </View>
      <TextField label="Reference" optional={f.recordType !== 'text'} value={f.reference} onChangeText={(t) => set({ reference: t })} helper="Chapter and verse in the named edition, for example 10.85.36." />
      <TextField label="Concepts it speaks to" value={f.concepts} onChangeText={(t) => set({ concepts: t })} helper="Keys, separated by commas." autoCapitalize="none" />
      {f.recordType === 'enumeration' ? <TextField label="The tradition's list" multiline value={f.items} onChangeText={(t) => set({ items: t })} helper="One item per line, in the tradition's order." /> : (
        <>
          <TextField label="Original text" optional multiline value={f.original} onChangeText={(t) => set({ original: t })} helper="Copied from the named edition, never typed from memory." />
          <TextField label="Translation" optional multiline value={f.translation} onChangeText={(t) => set({ translation: t })} />
          {f.translation.trim() ? <TextField label="Translator" value={f.translator} onChangeText={(t) => set({ translator: t })} /> : null}
        </>
      )}
      <TextField label="Where it was read" optional={f.recordType !== 'text'} value={f.url} onChangeText={(t) => set({ url: t })} placeholder="https://" autoCapitalize="none" />
      <TextField label="How it was checked" optional={f.recordType !== 'text'} multiline value={f.checked} onChangeText={(t) => set({ checked: t })} helper="For example: copied from the transcription and compared with the scan of the page." />
      <View style={styles.actions}>
        <Button title="Create the draft" size="sm" full={false} loading={busy} disabled={!f.sourceId || f.id.length < 2 || !f.concepts.trim()}
          onPress={async () => { const r = await run(() => HeritageAdminApi.createRecord(body()), 'Draft created'); if (r) onDone(r.id); }} />
        <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => onDone(null)} />
      </View>
    </Card>
  );
}

const RECORD_FIELDS = ['reference', 'original', 'transliteration', 'translation', 'translator', 'commentary', 'commentaryBy', 'context', 'url', 'retrievedAt', 'checked', 'teamNote'] as const;
type RecordForm = Record<(typeof RECORD_FIELDS)[number], string> & { nature: string; concepts: string; items: string };
const recordForm = (r: HtRecord): RecordForm => ({
  ...(Object.fromEntries(RECORD_FIELDS.map((k) => [k, (r as any)[k] || ''])) as Record<(typeof RECORD_FIELDS)[number], string>),
  nature: r.nature, concepts: (r.concepts || []).join(', '), items: (r.items || []).join('\n'),
});

function RecordDetail({ id, o, onBack, onOpenConcept, onChanged }: { id: string; o: HtOverview; onBack: () => void; onOpenConcept: (key: string) => void; onChanged: () => void }) {
  const { data, setData, error, loading, reload } = useLoad(() => HeritageAdminApi.record(id), [id]);
  const { busy, run } = useAct();
  const [form, setForm] = useState<RecordForm | null>(null);
  const [note, setNote] = useState('');
  const v = o.vocabulary;
  const initial = useMemo(() => (data ? recordForm(data) : null), [data]);
  if (loading && !data) return <Loading />;
  if (error || !data || !initial) return <ErrorState message={error} onRetry={reload} />;
  const r = data;
  const f = form || initial;
  const set = (patch: Partial<RecordForm>) => setForm({ ...f, ...patch });
  const changes: HtRecordInput = {};
  for (const k of RECORD_FIELDS) if (initial[k] !== f[k]) (changes as any)[k] = f[k];
  if (initial.nature !== f.nature) changes.nature = f.nature;
  if (initial.concepts !== f.concepts) changes.concepts = list(f.concepts);
  if (r.recordType === 'enumeration' && initial.items !== f.items) changes.items = lines(f.items);
  const dirty = Object.keys(changes).length > 0;
  const after = async () => { setData(await HeritageAdminApi.record(id)); onChanged(); };
  const s = r.source;
  const field = (k: (typeof RECORD_FIELDS)[number], label: string, extra: { multiline?: boolean; helper?: string } = {}) => (
    <TextField label={label} optional value={f[k]} onChangeText={(t) => set({ [k]: t } as Partial<RecordForm>)} multiline={extra.multiline} helper={extra.helper} autoCapitalize={k === 'url' ? 'none' : undefined} />
  );
  return (
    <>
      <TextLink title="All records" onPress={onBack} />
      <Card>
        <Txt variant="section">{s ? `${s.work} ${r.reference}`.trim() : r.reference}</Txt>
        <KeyValue label="Kind of record" value={labelIn(v.recordTypes, r.recordType)} />
        <KeyValue label="Nature" value={labelIn(v.natures, r.nature)} />
        <KeyValue label="Reviewed for" value={labelIn(v.fields, r.field)} />
        <KeyValue label="Status" value={statusLine(r)} />
        <KeyValue label="Verification" value={VERIFICATION_WORDS[r.verification] || r.verification} />
        {s ? <KeyValue label="Source" value={[s.title, s.translator, s.edition, s.publisher, s.place, s.year].filter(Boolean).join(', ')} /> : null}
        {s ? <KeyValue label="Licence" value={`${labelIn(v.licences, s.licence)}${s.licenceShows ? '' : '. Members get the citation and the address only.'}`} /> : null}
        <KeyValue label="Concepts" value={r.concepts.join(', ')} last />
        <View style={[styles.inline, { marginTop: space.sm }]}>{r.concepts.map((c) => <TextLink key={c} title={c} size={13} onPress={() => onOpenConcept(c)} />)}</View>
        {r.original ? <><Text style={styles.h}>Original</Text><Text style={styles.sanskrit}>{r.original}</Text></> : null}
        {r.transliteration ? <><Text style={styles.h}>Transliteration</Text><Text style={styles.body}>{r.transliteration}</Text></> : null}
        {r.translation ? <><Text style={styles.h}>Translation{r.translator ? `, ${r.translator}` : ''}</Text><Text style={styles.body}>{r.translation}</Text></> : null}
        {r.translatorNotes.length ? <><Text style={styles.h}>{"The translator's notes"}</Text>{r.translatorNotes.map((n) => <Text key={n.term} style={styles.body}>{n.term}: {n.note}</Text>)}</> : null}
        {r.items.length ? <><Text style={styles.h}>{"The tradition's list"}</Text>{r.items.map((x, i) => <Text key={`${i}:${x}`} style={styles.body}>{i + 1}. {x}</Text>)}</> : null}
        {r.commentary ? <><Text style={styles.h}>Commentary, {r.commentaryBy}</Text><Text style={styles.body}>{r.commentary}</Text></> : null}
        {r.context ? <><Text style={styles.h}>Historical context</Text><Text style={styles.body}>{r.context}</Text></> : null}
        {r.alternatives.length ? <><Text style={styles.h}>Other interpretations</Text>{r.alternatives.map((a) => <Text key={a.tradition} style={styles.body}>{a.tradition}: {a.summary}{a.source ? ` (${a.source})` : ''}</Text>)}</> : null}
        <Text style={styles.h}>Where it was read and how it was checked</Text>
        <Text style={styles.small}>{[r.url, r.retrievedAt ? `read ${r.retrievedAt}` : '', r.checked].filter(Boolean).join(' · ') || 'Not recorded'}</Text>
        {r.teamNote ? <InfoNote tone="amber" icon="chatbox-ellipses-outline" style={{ marginTop: space.md }} text={`For the reviewer: ${r.teamNote}`} /> : null}
        {r.lookAt.length ? <InfoNote tone="amber" icon="eye-outline" style={{ marginTop: space.md }} text={`Words for the reviewer to look at in context: ${r.lookAt.join(', ')}.`} /> : null}
      </Card>

      <Workflow entity="records" id={r.id} item={r} o={o} reviews={r.reviews} onDone={after} />

      {o.you.edit ? (
        <Card>
          <Txt variant="section">Write a new version</Txt>
          <Text style={[styles.small, { marginBottom: space.md }]}>Saving makes version {r.version + 1}, a draft. Copy text from the named edition; never type a passage from memory.</Text>
          {field('reference', 'Reference')}
          <SelectField label="Nature" value={f.nature} onChange={(x) => set({ nature: x })} options={v.natures.map((t) => ({ value: t.key, label: t.label }))} />
          {r.recordType === 'enumeration' ? <TextField label="The tradition's list" multiline value={f.items} onChangeText={(t) => set({ items: t })} helper="One item per line." /> : (
            <>
              {field('original', 'Original text', { multiline: true })}
              {field('transliteration', 'Transliteration', { multiline: true })}
              {field('translation', 'Translation', { multiline: true })}
              {field('translator', 'Translator')}
            </>
          )}
          {field('commentary', 'Commentary', { multiline: true })}
          {field('commentaryBy', 'Whose commentary')}
          {field('context', 'Historical context', { multiline: true, helper: 'Needed before approval: when, where and how the text was read, and that traditions read it differently.' })}
          {field('url', 'Where it was read')}
          {field('retrievedAt', 'Read on (YYYY-MM-DD)')}
          {field('checked', 'How it was checked', { multiline: true })}
          {field('teamNote', 'Note for the reviewer (never shown to members)', { multiline: true })}
          <TextField label="Concepts it speaks to" value={f.concepts} onChangeText={(t) => set({ concepts: t })} helper="Keys, separated by commas." autoCapitalize="none" />
          <TextField label="What changed" optional value={note} onChangeText={setNote} />
          <View style={styles.actions}>
            <Button title="Save the new version" size="sm" full={false} loading={busy} disabled={!dirty}
              onPress={async () => { const x = await run(() => HeritageAdminApi.saveRecord(r.id, { ...changes, version: r.version, note: note.trim() || undefined }), `Saved as version ${r.version + 1}`); if (x) { setData({ ...x, blockers: x.blockers || [], approvedAlready: false }); setForm(null); setNote(''); onChanged(); } }} />
            {dirty ? <Button title="Discard" variant="ghost" size="sm" full={false} onPress={() => setForm(null)} /> : null}
          </View>
        </Card>
      ) : null}
      <History versions={r.versions} decisions={r.decisions} />
    </>
  );
}

// ---------------- Sources ----------------

function SourcesTab({ o }: { o: HtOverview }) {
  const data = useLoad(() => HeritageAdminApi.sources());
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const v = o.vocabulary;
  const items = data.data?.items || [];
  if (data.loading && !data.data) return <Loading />;
  if (data.error && !data.data) return <ErrorState message={data.error} onRetry={data.reload} />;
  return (
    <>
      <InfoNote icon="albums-outline" text="A source is a work and its edition: a bibliographic fact, not an approval. The licence decides what members may read: with any licence that does not allow showing a translation, members get the citation and the address only." />
      {o.you.edit ? (creating ? <SourceForm v={v} onDone={(saved) => { setCreating(false); if (saved) data.reload(); }} /> : (
        <Button title="A new source" variant="outline" size="sm" full={false} onPress={() => setCreating(true)} style={{ alignSelf: 'flex-start' }} />
      )) : null}
      {v.categories.map((cat) => {
        const inCat = items.filter((s) => s.category === cat.key);
        if (!inCat.length) return null;
        return (
          <Card key={cat.key}>
            <Txt variant="section">{cat.label}</Txt>
            {inCat.map((s, i) => (
              <View key={s.id}>
                <KeyValue label={`${s.work}${s.translator ? `, ${s.translator}` : ''}${s.year ? ` (${s.year})` : ''}`} last={i === inCat.length - 1 && open !== s.id}
                  value={[s.status === 'withdrawn' ? 'Withdrawn' : '', labelIn(v.licences, s.licence), `${s.records || 0} record${s.records === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}
                  onPress={() => setOpen(open === s.id ? null : s.id)} />
                {open === s.id ? (
                  <View style={{ paddingVertical: space.md }}>
                    <Text style={styles.body}>{[s.title, s.edition, s.publisher, s.place].filter(Boolean).join(', ')}</Text>
                    {s.url ? <Text style={styles.small}>{s.url}</Text> : null}
                    {s.licenceNote ? <Text style={[styles.small, { marginTop: 4 }]}>{s.licenceNote}</Text> : null}
                    {s.notes ? <Text style={[styles.small, { marginTop: 4 }]}>{s.notes}</Text> : null}
                    {o.you.edit ? <SourceForm v={v} source={s} onDone={(saved) => { if (saved) { setOpen(null); data.reload(); } }} /> : null}
                  </View>
                ) : null}
              </View>
            ))}
          </Card>
        );
      })}
    </>
  );
}

function SourceForm({ v, source, onDone }: { v: HtVocabulary; source?: HtSource; onDone: (saved: boolean) => void }) {
  const { busy, run } = useAct();
  const s = source;
  const [f, setF] = useState({
    id: '', work: s?.work || '', category: s?.category || '', title: s?.title || '', translator: s?.translator || '', edition: s?.edition || '', publisher: s?.publisher || '',
    place: s?.place || '', year: s?.year || '', url: s?.url || '', licence: s?.licence || 'unknown', licenceNote: s?.licenceNote || '', notes: s?.notes || '',
    originalPublicDomain: s?.originalPublicDomain || false, status: s?.status || 'listed', note: '',
  });
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch });
  const save = async () => {
    if (!s) {
      const { note: _n, status: _s, ...rest } = f;
      if (await run(() => HeritageAdminApi.createSource(rest), 'Source added')) onDone(true);
      return;
    }
    const changed = Object.fromEntries(Object.entries(f).filter(([k, val]) => k !== 'id' && k !== 'note' && (s as any)[k] !== val));
    if (await run(() => HeritageAdminApi.updateSource(s.id, { ...changed, note: f.note.trim() || undefined }), 'Source saved')) onDone(true);
  };
  return (
    <View style={{ marginTop: space.md }}>
      {!s ? <TextField label="Source id" value={f.id} onChangeText={(t) => set({ id: t.toLowerCase().replace(/[^a-z0-9_]/g, '') })} helper="For example sbe_25_manu." autoCapitalize="none" /> : null}
      <TextField label="Work" value={f.work} onChangeText={(t) => set({ work: t })} />
      <SelectField label="Category" value={f.category} onChange={(x) => set({ category: x })} placeholder="Choose" options={v.categories.map((c) => ({ value: c.key, label: c.label }))} />
      <TextField label="Title of the edition" optional value={f.title} onChangeText={(t) => set({ title: t })} />
      <View style={styles.inline}>
        <View style={{ flex: 1, minWidth: 200 }}><TextField label="Translator" optional value={f.translator} onChangeText={(t) => set({ translator: t })} /></View>
        <View style={{ flex: 1, minWidth: 200 }}><TextField label="Edition" optional value={f.edition} onChangeText={(t) => set({ edition: t })} /></View>
      </View>
      <View style={styles.inline}>
        <View style={{ flex: 1, minWidth: 160 }}><TextField label="Publisher" optional value={f.publisher} onChangeText={(t) => set({ publisher: t })} /></View>
        <View style={{ flex: 1, minWidth: 120 }}><TextField label="Place" optional value={f.place} onChangeText={(t) => set({ place: t })} /></View>
        <View style={{ width: 110 }}><TextField label="Year" optional value={f.year} onChangeText={(t) => set({ year: t })} /></View>
      </View>
      <TextField label="Address" optional value={f.url} onChangeText={(t) => set({ url: t })} placeholder="https://" autoCapitalize="none" />
      <SelectField label="Licence" value={f.licence} onChange={(x) => set({ licence: x })} options={v.licences.map((l) => ({ value: l.key, label: l.label }))} />
      <TextField label="About the licence" optional={f.licence !== 'permission'} multiline value={f.licenceNote} onChangeText={(t) => set({ licenceNote: t })} helper="Where the licence was read, or where the written permission is recorded." />
      <CheckRow label="The original text is in the public domain (an ancient text)" checked={f.originalPublicDomain} onPress={() => set({ originalPublicDomain: !f.originalPublicDomain })} />
      {s ? <SelectField label="Status" value={f.status} onChange={(x) => set({ status: x })} options={v.sourceStatuses.map((x) => ({ value: x, label: x === 'listed' ? 'Listed' : x === 'checked' ? 'Checked' : 'Withdrawn: its records leave the members\' pages' }))} /> : null}
      <TextField label="Notes" optional multiline value={f.notes} onChangeText={(t) => set({ notes: t })} />
      {s ? <TextField label="What changed" optional value={f.note} onChangeText={(t) => set({ note: t })} /> : null}
      <View style={styles.actions}>
        <Button title={s ? 'Save the source' : 'Add the source'} size="sm" full={false} loading={busy} disabled={!f.work.trim() || !f.category || (!s && f.id.length < 2)} onPress={save} />
        <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => onDone(false)} />
      </View>
    </View>
  );
}

// ---------------- Reviewers ----------------

function ReviewersTab({ o, onChanged }: { o: HtOverview; onChanged: () => void }) {
  const data = useLoad(() => HeritageAdminApi.reviewers());
  const { busy, run } = useAct();
  const v = o.vocabulary;
  const [f, setF] = useState({ email: '', fields: [] as string[], languages: '', qualification: '', publicCredit: '' });
  const [ending, setEnding] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const items = data.data?.items || [];
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch });
  return (
    <>
      <InfoNote icon="school-outline" text="Qualified scholars validate important interpretations. A Super admin appoints each reviewer for fields, with their qualification. A public credit is shown to members only when the reviewer agreed to it; otherwise members read 'A reviewer Sambandh appointed' and the field." />
      <Card>
        <Txt variant="section">Appointed reviewers</Txt>
        {data.loading && !data.data ? <Loading /> : !items.length ? <Text style={styles.small}>Nobody is appointed yet.</Text> : items.map((r) => (
          <View key={r.userId} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{r.name || 'A member'} · {r.status === 'active' ? 'Active' : `Ended ${r.endedAt ? formatDate(r.endedAt) : ''}`}</Text>
              <Text style={styles.small}>{r.fields.map((x) => labelIn(v.fields, x)).join(', ')}{r.languages.length ? ` · ${r.languages.join(', ')}` : ''}</Text>
              <Text style={styles.small}>{r.qualification}</Text>
              <Text style={styles.small}>{r.publicCredit ? `Shown to members as: ${r.publicCredit}` : 'No public credit'} · appointed {formatDate(r.appointedAt)}{r.appointedByName ? ` by ${r.appointedByName}` : ''}</Text>
              {o.you.superAdmin && r.status === 'active' ? (ending === r.userId ? (
                <View style={{ marginTop: space.sm }}>
                  <TextField label="Why the appointment ends" value={reason} onChangeText={setReason} />
                  <View style={styles.actions}>
                    <Button title="End the appointment" variant="outline" size="sm" full={false} loading={busy} disabled={reason.trim().length < 5}
                      onPress={async () => { if (await run(() => HeritageAdminApi.endAppointment(r.userId, reason.trim()), 'Appointment ended')) { setEnding(null); setReason(''); data.reload(); onChanged(); } }} />
                    <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => setEnding(null)} />
                  </View>
                </View>
              ) : <TextLink title="End the appointment" size={13} onPress={() => { setEnding(r.userId); setReason(''); }} style={{ marginTop: 4 }} />) : null}
            </View>
          </View>
        ))}
      </Card>
      {o.you.superAdmin ? (
        <Card>
          <Txt variant="section">Appoint a reviewer</Txt>
          <Text style={[styles.small, { marginBottom: space.md }]}>They need a Sambandh account, and a role with the review permission to record reviews.</Text>
          <TextField label="Their account's email" value={f.email} onChangeText={(t) => set({ email: t.trim() })} autoCapitalize="none" keyboardType="email-address" />
          <Text style={styles.h}>Fields</Text>
          {v.fields.map((x) => <CheckRow key={x.key} boxed={false} label={x.label} checked={f.fields.includes(x.key)} onPress={() => set({ fields: f.fields.includes(x.key) ? f.fields.filter((y) => y !== x.key) : [...f.fields, x.key] })} />)}
          <TextField label="Languages" optional value={f.languages} onChangeText={(t) => set({ languages: t })} helper="Separated by commas." />
          <TextField label="Qualification for these fields" multiline value={f.qualification} onChangeText={(t) => set({ qualification: t })} helper="10 to 600 characters." />
          <TextField label="Public credit" optional value={f.publicCredit} onChangeText={(t) => set({ publicCredit: t })} helper="Only with their agreement, for example 'Dr. A. Name, Sanskrit studies'." />
          <Button title="Appoint" size="sm" full={false} loading={busy} disabled={!f.email || !f.fields.length || f.qualification.trim().length < 10}
            onPress={async () => { if (await run(() => HeritageAdminApi.appoint({ ...f, languages: list(f.languages), qualification: f.qualification.trim(), publicCredit: f.publicCredit.trim() }), 'Reviewer appointed')) { setF({ email: '', fields: [], languages: '', qualification: '', publicCredit: '' }); data.reload(); onChanged(); } }} />
        </Card>
      ) : null}
    </>
  );
}

// ---------------- Event formats ----------------

function FormatsTab({ o, onOpenConcept }: { o: HtOverview; onOpenConcept: (key: string) => void }) {
  const data = useLoad(() => HeritageAdminApi.formats());
  const { busy, run } = useAct();
  const [adding, setAdding] = useState<{ template: string; concept: string; reason: string }>({ template: '', concept: '', reason: '' });
  const [removing, setRemoving] = useState<{ template: string; concept: string; reason: string } | null>(null);
  const items = data.data?.items || [];
  if (data.loading && !data.data) return <Loading />;
  if (data.error && !data.data) return <ErrorState message={data.error} onRetry={data.reload} />;
  return (
    <>
      <InfoNote icon="ribbon-outline" text="An Events & Competitions format that draws on traditional knowledge cannot have an event published until each concept it draws on is approved. If a concept is withdrawn, its formats wait again." />
      {items.map((t) => (
        <Card key={t.templateKey}>
          <Txt variant="section">{t.title}</Txt>
          <Text style={[styles.small, { marginBottom: space.sm }]}>{t.ready ? 'Every concept is approved.' : 'Waiting for concepts to be approved.'}</Text>
          {t.concepts.map((c, i) => (
            <View key={c.key}>
              <KeyValue label={c.label} value={c.approved ? 'Approved' : 'Not approved yet'} onPress={() => onOpenConcept(c.key)} last={i === t.concepts.length - 1 && removing?.template !== t.templateKey} />
              {o.you.edit ? (removing?.template === t.templateKey && removing.concept === c.key ? (
                <View style={{ paddingBottom: space.md }}>
                  <TextField label="Why the format no longer draws on it" value={removing.reason} onChangeText={(x) => setRemoving({ ...removing, reason: x })} />
                  <View style={styles.actions}>
                    <Button title="Remove the link" variant="outline" size="sm" full={false} loading={busy} disabled={removing.reason.trim().length < 10}
                      onPress={async () => { const r = await run(() => HeritageAdminApi.unlink(t.templateKey, c.key, removing.reason.trim()), 'Link removed'); if (r) { setRemoving(null); data.setData(r); } }} />
                    <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => setRemoving(null)} />
                  </View>
                </View>
              ) : <TextLink title="Remove the link" size={12.5} onPress={() => setRemoving({ template: t.templateKey, concept: c.key, reason: '' })} style={{ marginBottom: 6 }} />) : null}
            </View>
          ))}
        </Card>
      ))}
      {o.you.edit ? (
        <Card>
          <Txt variant="section">Link a format to a concept</Txt>
          <TextField label="Format key" value={adding.template} onChangeText={(x) => setAdding({ ...adding, template: x.trim() })} helper="As in Events & competitions > Formats, for example meaning_of_vivaha." autoCapitalize="none" />
          <TextField label="Concept key" value={adding.concept} onChangeText={(x) => setAdding({ ...adding, concept: x.trim() })} autoCapitalize="none" />
          <TextField label="Why" optional value={adding.reason} onChangeText={(x) => setAdding({ ...adding, reason: x })} />
          <Button title="Link" size="sm" full={false} loading={busy} disabled={!adding.template || !adding.concept}
            onPress={async () => { const r = await run(() => HeritageAdminApi.link(adding.template, adding.concept, adding.reason.trim()), 'Linked'); if (r) { setAdding({ template: '', concept: '', reason: '' }); data.setData(r); } }} />
        </Card>
      ) : null}
    </>
  );
}

// ---------------- Decision log ----------------

function DecisionsTab() {
  const [before, setBefore] = useState<string | undefined>(undefined);
  const [items, setItems] = useState<HtDecision[]>([]);
  const page = useLoad(async () => {
    const r = await HeritageAdminApi.decisions({ before });
    setItems((s) => (before ? [...s, ...r.items] : r.items));
    return r;
  }, [before]);
  if (page.loading && !items.length) return <Loading />;
  if (page.error && !items.length) return <ErrorState message={page.error} onRetry={page.reload} />;
  return (
    <Card>
      <Txt variant="section">Decision log</Txt>
      <Text style={[styles.small, { marginBottom: space.sm }]}>Who submitted, reviewed, approved, withdrew, appointed or linked what, when, why and under which authority. Entries are only ever added.</Text>
      <DecisionList items={items} />
      {page.data && page.data.items.length === 50 ? <TextLink title="Older decisions" onPress={() => setBefore(items[items.length - 1]?.at)} style={{ marginTop: space.md }} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text, marginTop: space.md, marginBottom: 6 },
  label: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.textSoft },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  sanskrit: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 24, color: colors.text, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10, paddingHorizontal: 2, borderBottomWidth: 1, borderBottomColor: colors.border },
  actions: { flexDirection: 'row', gap: space.md, marginTop: space.md, flexWrap: 'wrap', alignItems: 'center' },
  inline: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', alignItems: 'flex-start' },
});
