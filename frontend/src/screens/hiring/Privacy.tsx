import React, { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { space } from '../../theme';
import { useLoad } from '../../hooks/useAsync';
import { CheckRow, ConfirmDialog, UnderlineTabs, useToast } from '../../ui';
import { DOWNLOADS_ON_WEB, errorMessage, Hiring } from '../../careers/api';
import { formatDate, formatDateTime } from '../../careers/format';
import type { StaffMe, StaffMeta } from '../../careers/types';
import {
  Banner, Button, ConsoleLayout, DataRow, EmptyState, ErrorState, FilterChips, KeyValueList, NoteDialog, Pager, Panel, SearchBar, Section, Select, SkeletonList,
  TextField, careersStyles, fieldError, isCode,
} from '../../careers/ui';
import { BackLink, Badge, Columns, FormSheet, Inline, NoAccess, RowList, Split, Stat, StatGrid, Tone, formError, holds, loadStaffMeta, useSplit } from '../../careers/ui/admin-kit';

// Shapes from services/hiring/privacy.js (staffRequestView, getRequest, resolveRequest, retentionDue, runRetention).
type Candidate = { id: string; name: string; email: string; restricted: boolean; erased: boolean };
type RequestItem = {
  id: string; ref: string; kind: string; kindName: string; status: string; statusName: string; detail?: string;
  application: { id: string; ref: string; role: string; erased: boolean } | null;
  dueAt?: string | null; overdue?: boolean; createdAt: string; completedAt?: string | null; resolution?: string; handledBy?: string; candidate: Candidate;
};
type RequestDetail = RequestItem & {
  effect: string; canComplete: boolean; canDecline: boolean; noteRequired: { complete: boolean; decline: boolean }; blockedBy: string;
  account: { status: string; hiringTeamMember: boolean } | null;
  applications: { id: string; ref: string; role: { title: string; ref: string }; status: string; statusName?: string; submittedAt?: string | null; closedAt?: string | null; keepUntil?: string | null; erased: boolean }[];
  otherRequests: { id: string; ref: string; kind: string; kindName: string; status: string; statusName: string; createdAt: string; completedAt?: string | null }[];
};
type FullCopy = { kind?: string; exportedAt?: string; about?: string[]; [key: string]: unknown };
type Erased = { candidateId?: string; applications?: number; account?: string; id?: string; ref?: string; erased?: boolean };
type Resolution = { request: RequestItem; export?: FullCopy; corrected?: string[]; erased?: Erased };
type RetentionItem = { id: string; ref: string; role: { title: string; ref: string }; status: string; statusName?: string; closedAt?: string | null; keepUntil?: string | null; updatedAt?: string };
type RetentionView = { retentionMonths: number; draftDays: number; applications: { count: number; items: RetentionItem[] }; drafts: { count: number; items: RetentionItem[] }; held: number };
type RetentionRun = { applications: number; drafts: number; failed: number; held: number; more: boolean };
type SavedCopy = { requestId: string; ref: string; data: FullCopy };
type Dialog = 'decline' | 'restrict' | 'lift' | 'access' | 'correct' | 'delete';

const WEB = Platform.OS === 'web';
const WORLDWIDE = 'WW';
const KINDS = [{ value: '', label: 'Any kind' }, { value: 'access', label: 'Full copy' }, { value: 'correct', label: 'Correction' }, { value: 'restrict', label: 'Restriction' }, { value: 'delete', label: 'Deletion' }];
const CORRECTED: Record<string, string> = { fullName: 'name', phone: 'phone number', country: 'country', timezone: 'time zone', links: 'links' };
const STATUS_TONE: Record<string, Tone> = { received: 'info', completed: 'good', declined: 'muted' };
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Web only: saves the full copy returned when an access request is completed (the API returns it once). */
function saveJson(data: unknown, filename: string) {
  if (!WEB || typeof document === 'undefined') return false;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

export function ConsolePrivacy() {
  return (
    <ConsoleLayout section="privacy" title="Privacy" subtitle="Candidates' requests about their data, and the retention of closed applications.">
      {(staff) => (holds(staff, 'privacy.manage') ? <PrivacyPage staff={staff} /> : <NoAccess staff={staff} permissions={['privacy.manage']} />)}
    </ConsoleLayout>
  );
}

function PrivacyPage({ staff }: { staff: StaffMe }) {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const tab = str(route.params?.tab) === 'retention' ? 'retention' : 'requests';
  return (
    <View>
      <UnderlineTabs value={tab} style={{ marginBottom: space.lg }}
        options={[{ key: 'requests', label: 'Requests' }, { key: 'retention', label: 'Retention' }]}
        onChange={(k) => nav.setParams({ tab: k === 'requests' ? undefined : k, id: undefined })} />
      {tab === 'requests' ? <Requests /> : <RetentionTab staff={staff} />}
    </View>
  );
}

// ---------------- Requests ----------------

function Requests() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const split = useSplit();
  const params = route.params || {};
  const view = ['overdue', 'completed', 'declined', 'all'].includes(str(params.status)) ? str(params.status) : 'open';
  const kind = str(params.kind);
  const q = str(params.q);
  const id = str(params.id);
  const page = Math.max(1, Number(params.page) || 1);
  const setFilters = (next: Record<string, string | undefined>) => nav.setParams({ ...next, page: undefined });
  const [search, setSearch] = useState(q);
  useEffect(() => setSearch(q), [q]);
  const meta = useLoad(loadStaffMeta, [], { onFocus: false });
  const list = useLoad(() => Hiring.privacyRequests({
    status: ['open', 'completed', 'declined'].includes(view) ? view : undefined, overdue: view === 'overdue' ? '1' : undefined, kind, q, page,
  }), [view, kind, q, page]);
  // The full copy of an access request exists only in the answer to completing it, so it is kept for this visit.
  const [saved, setSaved] = useState<SavedCopy | null>(null);
  const items = (list.data?.items || []) as unknown as RequestItem[];
  const filtered = Boolean(kind || q);

  const listView = (
    <View>
      <View style={{ gap: space.md, marginBottom: space.lg }}>
        <SearchBar value={search} onChangeText={setSearch} onSubmit={() => setFilters({ q: search.trim() || undefined })} placeholder="Reference, name or email" label="Search privacy requests" />
        <FilterChips label="Status" value={view} onChange={(v) => setFilters({ status: v && v !== 'open' ? v : undefined })}
          options={[
            { key: 'open', label: 'Open', count: list.data?.open ?? undefined },
            { key: 'overdue', label: 'Overdue', count: list.data?.overdue ?? undefined },
            { key: 'completed', label: 'Completed' },
            { key: 'declined', label: 'Declined' },
            { key: 'all', label: 'All' },
          ]} />
        <Columns>
          <Select label="Kind of request" value={kind} onChange={(v) => setFilters({ kind: v || undefined })} options={KINDS} />
          <View />
        </Columns>
        {list.data?.overdue ? (
          <Banner tone="warning" text={`${plural(list.data.overdue, 'open request is', 'open requests are')} past the answer date. Open requests are listed with the earliest answer date first.`} />
        ) : null}
      </View>
      {list.loading && !list.data ? <SkeletonList rows={4} /> : list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : !items.length ? (
        filtered
          ? <EmptyState icon="search-outline" title="No request matches" text="Try another search, or clear the filters." action="Clear filters" onAction={() => setFilters({ kind: undefined, q: undefined })} />
          : <EmptyState icon="shield-outline" title={view === 'open' ? 'No open requests' : 'No requests here'} text={view === 'open' ? 'Requests candidates send from their careers account appear here.' : undefined} />
      ) : (
        <View style={{ gap: space.md }}>
          {list.error ? <Banner tone="warning" text={`The list could not be refreshed: ${list.error}`} action="Try again" onAction={list.reload} /> : null}
          <RowList label="Privacy requests">
            {items.map((r) => (
              <DataRow key={r.id} title={`${r.ref} · ${r.kindName}`} selected={r.id === id} onPress={() => nav.setParams({ id: r.id })}
                subtitle={[
                  r.candidate?.name || 'Candidate',
                  `received ${formatDate(r.createdAt)}`,
                  r.status === 'received' ? `answer by ${formatDate(r.dueAt)}` : r.completedAt ? `${r.statusName.toLowerCase()} ${formatDate(r.completedAt)}` : null,
                ].filter(Boolean).join(' · ')}
                meta={(
                  <Inline>
                    <Badge label={r.statusName} tone={STATUS_TONE[r.status] || 'neutral'} />
                    {r.overdue ? <Badge label="Overdue" tone="bad" /> : null}
                    {r.candidate?.restricted ? <Badge label="Restricted" tone="warn" /> : null}
                    {r.candidate?.erased ? <Badge label="Erased" tone="muted" /> : null}
                  </Inline>
                )} />
            ))}
          </RowList>
          <Pager page={list.data?.page || 1} totalPages={list.data?.totalPages || 1} onChange={(n) => nav.setParams({ page: n > 1 ? n : undefined })} label="Request pages" />
        </View>
      )}
    </View>
  );

  const detail = id ? (
    <RequestView key={id} id={id} meta={meta.data} saved={saved?.requestId === id ? saved : null} onSaved={setSaved} onChanged={list.reload}
      onBack={split ? undefined : () => nav.setParams({ id: undefined })} onOpenRequest={(other) => nav.setParams({ id: other })} />
  ) : (
    <Panel><Text style={careersStyles.meta}>Choose a request to see what the candidate asked for and to answer it.</Text></Panel>
  );
  return <Split list={listView} detail={detail} showDetail={!!id} detailWidth={520} />;
}

function RequestView({ id, meta, saved, onSaved, onChanged, onBack, onOpenRequest }: {
  id: string; meta: StaffMeta | null; saved: SavedCopy | null; onSaved: (c: SavedCopy) => void; onChanged: () => void; onBack?: () => void; onOpenRequest: (id: string) => void;
}) {
  const nav = useNavigation<any>();
  const toast = useToast();
  const detail = useLoad(async () => (await Hiring.privacyRequest(id)) as unknown as RequestDetail, [id]);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<Resolution | null>(null);
  const back = onBack ? <BackLink label="All requests" onPress={onBack} /> : null;

  if (!detail.data) {
    return (
      <View>
        {back}
        {detail.loading ? <SkeletonList rows={4} /> : <ErrorState message={detail.error} onRetry={detail.reload} />}
      </View>
    );
  }
  const d = detail.data;
  const open = d.status === 'received';
  const close = () => { setDialog(null); setError(null); };

  const resolve = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const r = (await Hiring.resolvePrivacyRequest(d.id, body)) as unknown as Resolution;
      if (r.export) {
        onSaved({ requestId: d.id, ref: d.ref, data: r.export });
        saveJson(r.export, `full-copy-${d.ref}.json`);
      }
      setResult(r);
      setDialog(null);
      toast.show(body.action === 'decline' ? 'Request declined' : 'Request completed');
      detail.reload();
      onChanged();
    } catch (e) {
      setError(e);
      if (isCode(e, 'ALREADY_HANDLED', 'ACCESS_REQUEST_OPEN')) detail.reload();
    } finally {
      setBusy(false);
    }
  };

  const lift = async (note: string) => {
    setBusy(true);
    setError(null);
    try {
      await Hiring.liftRestriction(d.candidate.id, { note });
      setDialog(null);
      toast.show('The restriction is lifted');
      detail.reload();
      onChanged();
    } catch (e) {
      setError(e);
      if (isCode(e, 'NOT_RESTRICTED')) detail.reload();
    } finally {
      setBusy(false);
    }
  };

  const nativeAccess = d.kind === 'access' && !WEB;
  const completeLabel = d.kind === 'access' ? 'Complete and download the full copy'
    : d.kind === 'correct' ? 'Complete the correction'
      : d.kind === 'restrict' ? 'Restrict the use of their data'
        : d.application ? `Erase application ${d.application.ref || ''}`.trim() : 'Erase all their data';
  const completeDialog: Dialog = d.kind === 'access' ? 'access' : d.kind === 'correct' ? 'correct' : d.kind === 'restrict' ? 'restrict' : 'delete';
  const message = error ? errorMessage(error) : null;

  return (
    <View style={{ gap: space.md }}>
      {back}
      <Panel style={{ gap: space.md }}>
        <View style={{ gap: 4 }}>
          <Text style={careersStyles.h3} accessibilityRole="header">{d.ref} · {d.kindName}</Text>
          <Inline>
            <Badge label={d.statusName} tone={STATUS_TONE[d.status] || 'neutral'} />
            {d.overdue ? <Badge label="Overdue" tone="bad" /> : null}
            {d.candidate.restricted ? <Badge label="Use of data restricted" tone="warn" /> : null}
            {d.candidate.erased ? <Badge label="Data erased" tone="muted" /> : null}
          </Inline>
        </View>
        <KeyValueList items={[
          { label: 'Candidate', value: d.candidate.name || 'Candidate' },
          { label: 'Email', value: d.candidate.email ? <Text selectable style={careersStyles.body}>{d.candidate.email}</Text> : undefined },
          { label: 'Careers account', value: d.account ? `${cap(d.account.status || 'unknown')}${d.account.hiringTeamMember ? ' · also used for hiring-team access' : ''}` : 'No careers account' },
          { label: 'About', value: d.application ? `Application ${d.application.ref || ''}${d.application.role ? ` (${d.application.role})` : ''}${d.application.erased ? ', already erased' : ''}` : 'All of their data' },
          { label: 'Received', value: formatDateTime(d.createdAt) },
          { label: 'Answer by', value: open && d.dueAt ? `${formatDate(d.dueAt)}${d.overdue ? ' (overdue)' : ''}` : undefined },
          { label: d.status === 'declined' ? 'Declined' : 'Completed', value: d.completedAt ? `${formatDateTime(d.completedAt)}${d.handledBy ? ` by ${d.handledBy}` : ''}` : undefined },
          { label: 'Note to the candidate', value: d.resolution || undefined },
        ]} />
        {d.detail ? (
          <View style={{ gap: 2 }}>
            <Text style={careersStyles.label}>What the candidate wrote</Text>
            <Text style={careersStyles.body} selectable>{d.detail}</Text>
          </View>
        ) : null}
      </Panel>

      {result ? <ResultPanel result={result} /> : null}
      {saved ? <FullCopyPanel saved={saved} /> : null}

      {open ? (
        <Section title="Answer the request">
          <Panel style={{ gap: space.md }}>
            <Banner tone={d.kind === 'delete' ? 'warning' : 'info'} text={d.effect} />
            {d.kind === 'delete' && !d.application && d.account?.hiringTeamMember ? (
              <Text style={careersStyles.caption}>Their careers account also gives them hiring-team access, so the account stays open. Only their candidate data is erased.</Text>
            ) : null}
            {d.blockedBy ? <Banner tone="warning" text={d.blockedBy} /> : null}
            {message && !dialog ? <Banner tone="error" text={message} /> : null}
            <Inline gap={space.sm}>
              <Button title={completeLabel} icon={d.kind === 'delete' ? 'trash-outline' : 'checkmark-circle-outline'} variant={d.kind === 'delete' ? 'danger' : 'primary'} size="sm" full={false}
                disabled={!d.canComplete || nativeAccess} onPress={() => { setError(null); setDialog(completeDialog); }} />
              {d.canDecline ? <Button title="Decline the request" icon="close-circle-outline" variant="outline" size="sm" full={false} onPress={() => { setError(null); setDialog('decline'); }} /> : null}
            </Inline>
            {nativeAccess ? <Text style={careersStyles.caption}>Completing gives you the full copy as a file, so it can be done on the website only. {DOWNLOADS_ON_WEB}</Text> : null}
            <Text style={careersStyles.caption}>The candidate gets a notification with your note in their careers account, except when all their data is erased: nothing is sent then.</Text>
          </Panel>
        </Section>
      ) : null}

      {d.candidate.restricted && !d.candidate.erased ? (
        <Section title="Restriction">
          <Panel style={{ gap: space.md }}>
            <Text style={careersStyles.body}>
              The use of this candidate's data is restricted: stage moves, decisions, interview scheduling and messages are paused on all their applications until the restriction is lifted.
            </Text>
            <Button title="Lift the restriction" icon="lock-open-outline" variant="outline" size="sm" full={false} onPress={() => { setError(null); setDialog('lift'); }} />
          </Panel>
        </Section>
      ) : null}

      {d.applications?.length ? (
        <Section title="Their applications">
          <RowList label="The candidate's applications">
            {d.applications.map((a) => (
              <DataRow key={a.id} title={`${a.ref} · ${a.role?.title || ''}`} onPress={a.erased ? undefined : () => nav.navigate('ConsoleApplication', { id: a.id })}
                meta={a.erased ? <Badge label="Erased" tone="muted" /> : undefined}
                subtitle={[
                  a.statusName || a.status,
                  a.submittedAt ? `sent ${formatDate(a.submittedAt)}` : null,
                  a.closedAt ? `closed ${formatDate(a.closedAt)}` : null,
                  a.keepUntil && !a.erased ? `kept until ${formatDate(a.keepUntil)}` : null,
                ].filter(Boolean).join(' · ')} />
            ))}
          </RowList>
        </Section>
      ) : null}

      {d.otherRequests?.length ? (
        <Section title="Their other requests">
          <RowList label="Other privacy requests from this candidate">
            {d.otherRequests.map((o) => (
              <DataRow key={o.id} title={`${o.ref} · ${o.kindName}`} subtitle={`${o.statusName} · received ${formatDate(o.createdAt)}`} onPress={() => onOpenRequest(o.id)} />
            ))}
          </RowList>
        </Section>
      ) : null}

      <NoteDialog visible={dialog === 'decline'} title={`Decline ${d.ref}?`} confirmLabel="Decline the request" noteLabel="Why it is declined (the candidate sees this)" minLength={10} required
        message="The request is closed without doing what the candidate asked. Tell them why." busy={busy} error={message} onConfirm={(note) => resolve({ action: 'decline', note })} onCancel={close} />
      <NoteDialog visible={dialog === 'restrict'} title="Restrict the use of their data?" confirmLabel="Restrict" noteLabel="Note to the candidate" busy={busy} error={message}
        message={d.effect} onConfirm={(note) => resolve({ action: 'complete', ...(note ? { note } : {}) })} onCancel={close} />
      <NoteDialog visible={dialog === 'lift'} title="Lift the restriction?" confirmLabel="Lift the restriction" noteLabel="Why the restriction ends (the candidate sees this)" minLength={10} required
        message="The hiring team can move their applications, record decisions, schedule interviews and send messages again. The recruiters and hiring managers of their active applications get a notification."
        busy={busy} error={message} onConfirm={lift} onCancel={close} />
      {dialog === 'access' ? <AccessSheet d={d} busy={busy} error={error} onClose={close} onConfirm={(note) => resolve({ action: 'complete', note })} /> : null}
      {dialog === 'correct' ? <CorrectSheet d={d} meta={meta} busy={busy} error={error} onClose={close} onConfirm={(body) => resolve({ action: 'complete', ...body })} /> : null}
      {dialog === 'delete' ? <DeleteSheet d={d} busy={busy} error={error} onClose={close} onConfirm={(note) => resolve({ action: 'complete', ...(note ? { note } : {}) })} /> : null}
    </View>
  );
}

function ResultPanel({ result }: { result: Resolution }) {
  const lines: string[] = [];
  if (result.corrected) lines.push(result.corrected.length ? `Corrected: ${result.corrected.map((k) => CORRECTED[k] || k).join(', ')}.` : 'No contact details were changed.');
  const e = result.erased;
  if (e && typeof e.applications === 'number') {
    lines.push(`Erased ${plural(e.applications, 'application')}.`);
    if (e.account === 'closed') lines.push('Their careers account is closed.');
    if (e.account === 'kept') lines.push('Their careers account stays open because it also gives them hiring-team access.');
  } else if (e && typeof e.erased === 'boolean') {
    lines.push(e.erased ? `Application ${e.ref || ''} is erased.`.replace('  ', ' ') : 'The application had already been erased.');
  }
  if (!lines.length) return null;
  return <Banner tone="success" title="Done" text={lines.join(' ')} />;
}

function FullCopyPanel({ saved }: { saved: SavedCopy }) {
  const about = Array.isArray(saved.data.about) ? saved.data.about : [];
  return (
    <Panel style={{ gap: space.sm }}>
      <Text style={careersStyles.h3} accessibilityRole="header">Full copy for {saved.ref}</Text>
      <Text style={careersStyles.body}>
        The copy was downloaded as full-copy-{saved.ref}.json. It was created once, when you completed the request: keep this page open until you have checked that the file is saved.
      </Text>
      {about.map((line, i) => <Text key={i} style={careersStyles.caption}>• {String(line)}</Text>)}
      <Button title="Download the copy again" icon="download-outline" variant="outline" size="sm" full={false} onPress={() => saveJson(saved.data, `full-copy-${saved.ref}.json`)} />
    </Panel>
  );
}

function AccessSheet({ d, busy, error, onClose, onConfirm }: { d: RequestDetail; busy: boolean; error: unknown; onClose: () => void; onConfirm: (note: string) => void }) {
  const [note, setNote] = useState('');
  const general = formError(error, ['note']);
  return (
    <FormSheet visible title={`Complete ${d.ref}: full copy`} onClose={onClose}
      footer={(
        <>
          <Button title="Cancel" variant="ghost" full={false} onPress={onClose} />
          <Button title="Complete and download" icon="download-outline" full={false} loading={busy} disabled={note.trim().length < 10} onPress={() => onConfirm(note.trim())} />
        </>
      )}>
      <View style={{ gap: space.md, marginBottom: space.md }}>
        <Text style={careersStyles.body}>
          Completing creates the full copy of this candidate's data, including the hiring team's notes, scorecards and decisions, and downloads it to this computer as a file. It is created once, now: keep this page open until the file is saved.
        </Text>
        <Text style={careersStyles.body}>
          Read it before you send it: notes and scorecards can contain information about other people. Send it only to the email address on the candidate's careers account{d.candidate.email ? ` (${d.candidate.email})` : ''}.
        </Text>
      </View>
      <TextField label="Note to the candidate" required multiline value={note} onChangeText={setNote} maxLength={2000} error={fieldError(error, 'note')}
        helper="Tell them how they will receive their copy. At least 10 characters. They see this note." />
      {general ? <Banner tone="error" text={general} /> : null}
    </FormSheet>
  );
}

function CorrectSheet({ d, meta, busy, error, onClose, onConfirm }: {
  d: RequestDetail; meta: StaffMeta | null; busy: boolean; error: unknown; onClose: () => void; onConfirm: (body: { note: string; corrections?: Record<string, unknown> }) => void;
}) {
  const [f, setF] = useState({ fullName: '', phone: '', country: '', timezone: '', links: '' });
  const [note, setNote] = useState('');
  const set = (key: keyof typeof f) => (value: string) => setF((x) => ({ ...x, [key]: value }));
  const submit = () => {
    const c: Record<string, unknown> = {};
    if (f.fullName.trim()) c.fullName = f.fullName.trim();
    if (f.phone.trim()) c.phone = f.phone.trim();
    if (f.country) c.country = f.country;
    if (f.timezone.trim()) c.timezone = f.timezone.trim();
    if (f.links.trim()) c.links = f.links.split('\n').map((s) => s.trim()).filter(Boolean);
    onConfirm({ note: note.trim(), ...(Object.keys(c).length ? { corrections: c } : {}) });
  };
  const countries = (meta?.countries || []).filter((c) => c.code !== WORLDWIDE);
  const general = formError(error, ['fullName', 'phone', 'country', 'timezone', 'links', 'note']);
  return (
    <FormSheet visible title={`Complete ${d.ref}: correction`} onClose={onClose}
      subtitle="Enter only what changes. Empty fields keep their current value."
      footer={(
        <>
          <Button title="Cancel" variant="ghost" full={false} onPress={onClose} />
          <Button title="Complete the correction" full={false} loading={busy} disabled={note.trim().length < 10} onPress={submit} />
        </>
      )}>
      <Text style={[careersStyles.caption, { marginBottom: space.md }]}>
        These contact details change on the candidate's profile and on {d.application ? `application ${d.application.ref}` : 'all their applications'}. Any other correction goes in a note on the application.
      </Text>
      <TextField label="Full name" optional value={f.fullName} onChangeText={set('fullName')} maxLength={80} error={fieldError(error, 'fullName')} />
      <Columns>
        <TextField label="Phone" optional value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" placeholder="+91 98765 43210" error={fieldError(error, 'phone')}
          helper="With the country code." />
        <TextField label="Time zone" optional value={f.timezone} onChangeText={set('timezone')} autoCapitalize="none" autoCorrect={false} placeholder="Asia/Kolkata" error={fieldError(error, 'timezone')} />
      </Columns>
      <Select label="Country" optional value={f.country} onChange={set('country')} placeholder="Keep as it is" error={fieldError(error, 'country')}
        options={[{ value: '', label: 'Keep as it is' }, ...countries.map((c) => ({ value: c.code, label: c.name }))]} />
      <TextField label="Links" optional multiline value={f.links} onChangeText={set('links')} autoCapitalize="none" autoCorrect={false} error={fieldError(error, 'links')}
        helper="One link per line, up to 6. They replace all the current links." />
      <TextField label="Note to the candidate" required multiline value={note} onChangeText={setNote} maxLength={2000} error={fieldError(error, 'note')}
        helper="Say what you corrected. At least 10 characters. They see this note." />
      {general ? <Banner tone="error" text={general} /> : null}
    </FormSheet>
  );
}

function DeleteSheet({ d, busy, error, onClose, onConfirm }: { d: RequestDetail; busy: boolean; error: unknown; onClose: () => void; onConfirm: (note: string) => void }) {
  const [sure, setSure] = useState(false);
  const [note, setNote] = useState('');
  const one = !!d.application;
  const general = formError(error, ['note']);
  return (
    <FormSheet visible title={one ? `Erase application ${d.application?.ref || ''}?` : `Erase all of ${d.candidate.name || 'this candidate'}'s data?`} onClose={onClose}
      footer={(
        <>
          <Button title="Cancel" variant="ghost" full={false} onPress={onClose} />
          <Button title={one ? 'Erase the application' : 'Erase all their data'} icon="trash-outline" variant="danger" full={false} loading={busy} disabled={!sure} onPress={() => onConfirm(one ? note.trim() : '')} />
        </>
      )}>
      <View style={{ gap: space.md }}>
        <Banner tone="error" title="This cannot be undone" text={d.effect} />
        {!one && d.account?.hiringTeamMember ? (
          <Text style={careersStyles.caption}>Their careers account also gives them hiring-team access, so the account stays open. Only their candidate data is erased.</Text>
        ) : null}
        {one ? (
          <TextField label="Note to the candidate" optional multiline value={note} onChangeText={setNote} maxLength={2000} error={fieldError(error, 'note')}
            helper="They see it with the confirmation that the application's data is deleted." />
        ) : (
          <Text style={careersStyles.caption}>No note is sent with this one: what they wrote in their requests is erased with the rest of their data.</Text>
        )}
        <CheckRow label="I understand that this cannot be undone" checked={sure} onPress={() => setSure((v) => !v)} />
        {general ? <Banner tone="error" text={general} /> : null}
      </View>
    </FormSheet>
  );
}

// ---------------- Retention ----------------

function RetentionTab({ staff }: { staff: StaffMe }) {
  const nav = useNavigation<any>();
  const toast = useToast();
  const due = useLoad(async () => (await Hiring.retention()) as unknown as RetentionView, []);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState<RetentionRun | null>(null);

  if (!due.data) return due.loading ? <SkeletonList rows={4} /> : <ErrorState message={due.error} onRetry={due.reload} />;
  const r = due.data;
  const apps = r.applications?.count || 0;
  const drafts = r.drafts?.count || 0;
  const nothing = !apps && !drafts;

  const runNow = async () => {
    setBusy(true);
    setError(null);
    try {
      const out = (await Hiring.runRetention()) as unknown as RetentionRun;
      setRun(out);
      toast.show('Retention ran');
      due.reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  };

  const runText = run ? [
    `Erased ${plural(run.applications, 'closed application')} and deleted ${plural(run.drafts, 'draft')}.`,
    run.failed ? `${plural(run.failed, 'application')} could not be erased; retention tries again on its next run.` : '',
    run.held ? `${plural(run.held, 'application was', 'applications were')} held back.` : '',
    run.more ? 'There is more to do: one run handles up to 500 of each, so run it again.' : '',
  ].filter(Boolean).join(' ') : '';

  return (
    <View>
      <Section title="What retention does">
        <Panel style={{ gap: space.sm }}>
          <Text style={careersStyles.body}>
            Closed applications are erased once their keep-until date has passed. That date is set when an application closes, {r.retentionMonths} months later with the current setting. Application drafts that nobody has changed for {r.draftDays} days are deleted.
          </Text>
          <Text style={careersStyles.body}>
            Erasing removes the candidate's name, contact details, answers, files and messages, and the hiring team's notes and scorecards. A record without personal data stays, so hiring statistics stay true.
          </Text>
          <Text style={careersStyles.body}>
            Candidates who restricted the use of their data, or who are waiting for a full copy of it or for a decision on a restriction, are held back until that is settled. Retention also runs automatically once a day.
          </Text>
          {holds(staff, 'settings.manage') ? (
            <Button title="Change the retention period in Settings" icon="settings-outline" variant="ghost" size="sm" full={false} onPress={() => nav.navigate('ConsoleSettings')} />
          ) : null}
        </Panel>
      </Section>

      <Section title="Due now">
        <StatGrid style={{ marginBottom: space.md }}>
          <Stat label="Closed applications due" value={apps} tone={apps ? 'warn' : 'neutral'} />
          <Stat label="Drafts due" value={drafts} tone={drafts ? 'warn' : 'neutral'} />
          <Stat label="Held back" value={r.held || 0} hint="Restricted, or waiting for a full copy or a restriction decision" />
        </StatGrid>
        {run ? <Banner tone={run.failed ? 'warning' : 'success'} title="Retention ran" text={runText} style={{ marginBottom: space.md }} /> : null}
        {error ? <Banner tone="error" text={error} style={{ marginBottom: space.md }} /> : null}
        <Button title="Run retention now" icon="trash-outline" variant="danger" full={false} disabled={nothing} onPress={() => { setError(null); setConfirm(true); }} />
        {nothing ? <Text style={[careersStyles.caption, { marginTop: 6 }]}>Nothing is due right now.</Text> : null}
      </Section>

      {apps ? (
        <Section title="Closed applications due" subtitle={r.applications.items.length < apps ? `The first ${r.applications.items.length} of ${apps}.` : undefined}>
          <RowList label="Closed applications due for erasure">
            {r.applications.items.map((a) => (
              <DataRow key={a.id} title={`${a.ref} · ${a.role?.title || ''}`}
                subtitle={[a.statusName || a.status, a.closedAt ? `closed ${formatDate(a.closedAt)}` : null, a.keepUntil ? `kept until ${formatDate(a.keepUntil)}` : null].filter(Boolean).join(' · ')} />
            ))}
          </RowList>
        </Section>
      ) : null}
      {drafts ? (
        <Section title="Drafts due" subtitle={`Applications that were started but never sent.${r.drafts.items.length < drafts ? ` The first ${r.drafts.items.length} of ${drafts}.` : ''}`}>
          <RowList label="Application drafts due for deletion">
            {r.drafts.items.map((a) => (
              <DataRow key={a.id} title={`${a.ref} · ${a.role?.title || ''}`} subtitle={a.updatedAt ? `last changed ${formatDate(a.updatedAt)}` : undefined} />
            ))}
          </RowList>
        </Section>
      ) : null}

      <ConfirmDialog visible={confirm} title="Run retention now?" confirmLabel="Run retention" destructive busy={busy} icon="trash-outline"
        message={`${plural(apps, 'closed application')} will be erased and ${plural(drafts, 'draft')} deleted${apps > 500 || drafts > 500 ? ', up to 500 of each in this run' : ''}. This cannot be undone.`}
        onConfirm={runNow} onCancel={() => setConfirm(false)} />
    </View>
  );
}
