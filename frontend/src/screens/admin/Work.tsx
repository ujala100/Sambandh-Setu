/**
 * Team console > Teams and work (permissions ops.tasks, ops.manage): your own placements and tasks, the
 * team's tasks (from people, and from the automatic checks, which close their own tasks once the problem
 * is gone), and the organisation's structure with the people placed in it.
 *
 * No person is created here: a manager places an existing team account in a unit and a role, and a
 * unit with nobody in it says so. Nothing here rates, ranks, penalises or removes anyone; a suggested
 * owner is only the person in the role with the fewest open tasks. The server checks every permission.
 */
import React, { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StaffAccount, WorkApi, WorkQueues, WorkStructure, WorkTask, WorkTaskDetail, WorkTaskStatus, WorkUnit, errorMessage } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useLoad } from '../../hooks/useAsync';
import { colors, fonts, radius, space } from '../../theme';
import { Button, Card, EmptyState, ErrorState, FilterPills, InfoNote, Loading, SelectField, Sheet, TextField, Txt, UnderlineTabs, useToast } from '../../ui';
import { formatDate, timeAgo } from '../../utils/format';

type Tab = 'mine' | 'tasks' | 'queues' | 'structure';

const STATUS: Record<WorkTaskStatus, string> = { open: 'Open', in_progress: 'In progress', in_review: 'In review', blocked: 'Blocked', done: 'Done', cancelled: 'Cancelled' };
// The same moves the server allows (services/ops.js TRANSITIONS).
const MOVES: Record<WorkTaskStatus, WorkTaskStatus[]> = {
  open: ['in_progress', 'blocked', 'done', 'cancelled'], in_progress: ['in_review', 'blocked', 'open', 'done', 'cancelled'], in_review: ['done', 'in_progress'],
  blocked: ['open', 'in_progress', 'cancelled'], done: ['open'], cancelled: ['open'],
};
const MOVE_LABEL: Record<WorkTaskStatus, string> = { open: 'Reopen', in_progress: 'Start', in_review: 'Send for review', blocked: 'Mark blocked', done: 'Mark done', cancelled: 'Cancel the task' };
const PRIORITY: Record<string, string> = { p0: 'Urgent', p1: 'High', p2: 'Normal', p3: 'Low' };
const LEVEL_NAME: Record<string, string> = { organisation: 'Organisation', division: 'Divisions', department: 'Departments', domain: 'Domains', subdomain: 'Subdomains', team: 'Teams' };

export function WorkAdmin({ canManage, canTasks }: { canManage: boolean; canTasks: boolean }) {
  const [tab, setTab] = useState<Tab>(canTasks || canManage ? 'tasks' : 'mine');
  const structure = useLoad(() => WorkApi.overview());
  const names = useMemo(() => {
    const m = new Map<string, string>();
    for (const u of structure.data?.structure.units || []) for (const p of u.members) m.set(p.user_id, p.display_name);
    return m;
  }, [structure.data]);
  return (
    <View style={{ gap: space.lg }}>
      <UnderlineTabs value={tab} onChange={setTab} options={[{ key: 'mine', label: 'My work' }, { key: 'tasks', label: 'Tasks' }, { key: 'queues', label: 'Queues' }, { key: 'structure', label: 'Structure' }]} />
      {tab === 'mine' ? <Mine structure={structure.data?.structure || null} names={names} /> : null}
      {tab === 'tasks' ? <Tasks structure={structure.data?.structure || null} names={names} /> : null}
      {tab === 'queues' ? <Queues structure={structure.data?.structure || null} names={names} /> : null}
      {tab === 'structure' ? (
        structure.loading && !structure.data ? <Loading /> : structure.error && !structure.data ? <ErrorState message={structure.error} onRetry={structure.reload} /> : (
          <Structure s={structure.data!.structure} canManage={canManage} onChanged={structure.reload} />
        )
      ) : null}
    </View>
  );
}

// ---------------- My work ----------------

function Mine({ structure, names }: { structure: WorkStructure | null; names: Map<string, string> }) {
  const { data, error, loading, reload } = useLoad(() => WorkApi.mine());
  const [openTask, setOpenTask] = useState<WorkTask | null>(null);
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const d = data!;
  return (
    <View style={{ gap: space.lg }}>
      <Card>
        <Txt variant="section">Where you work</Txt>
        {d.placements.length ? d.placements.map((p) => (
          <Text key={`${p.unit_key}${p.role_key}`} style={[styles.body, { marginTop: 6 }]}>{p.role_name} · {p.unit_name}</Text>
        )) : <Text style={[styles.small, { marginTop: 6 }]}>You are not placed in a team yet. Someone who manages the structure places people in Structure.</Text>}
      </Card>
      <Txt variant="section">Your open tasks</Txt>
      {d.tasks.length ? <TaskList tasks={d.tasks} names={names} units={structure?.units || []} onOpen={setOpenTask} /> : (
        <Card><EmptyState icon="checkmark-done-outline" tint="green" title="Nothing open" text="Tasks assigned to you appear here." /></Card>
      )}
      <TaskSheet task={openTask} onClose={() => setOpenTask(null)} onChanged={reload} names={names} units={structure?.units || []} />
    </View>
  );
}

// ---------------- Tasks ----------------

function TaskList({ tasks, names, units, onOpen }: { tasks: WorkTask[]; names: Map<string, string>; units: WorkUnit[]; onOpen: (t: WorkTask) => void }) {
  const unitName = (k: string | null) => (k ? units.find((u) => u.key === k)?.name || k : 'No team');
  return (
    <Card padded={false}>
      {tasks.map((t, i) => (
        <Pressable key={t.id} onPress={() => onOpen(t)} accessibilityRole="button" style={({ hovered }: any) => [styles.row, i < tasks.length - 1 && styles.border, hovered && { backgroundColor: colors.bgTint }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.name}>{t.title}</Text>
            <Text style={styles.small}>
              {[t.ref, STATUS[t.status], PRIORITY[t.priority], unitName(t.unit_key), t.owner_id ? names.get(t.owner_id) || 'Assigned' : 'Nobody assigned', t.source === 'detector' ? 'From an automatic check' : null].filter(Boolean).join('  ·  ')}
            </Text>
          </View>
          <Text style={styles.small}>{timeAgo(t.updated_at)}</Text>
        </Pressable>
      ))}
    </Card>
  );
}

// ---------------- Queues ----------------

function Queues({ structure, names }: { structure: WorkStructure | null; names: Map<string, string> }) {
  const { data, error, loading, reload } = useLoad(() => WorkApi.queues());
  const [openTask, setOpenTask] = useState<{ id: string; ref: string; title: string } | null>(null);
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const q = data as WorkQueues;
  const unitName = (k: string | null) => (k ? structure?.units.find((u) => u.key === k)?.name || k : 'No team');
  const hours = (h: number) => (h < 24 ? `${h} hours` : h === 24 ? 'a day' : `${h / 24} days`);
  return (
    <View style={{ gap: space.lg }}>
      <Text style={styles.body}>
        Each problem goes to the team and role that fixes it. Someone available there gets it: the task’s role first, otherwise the team lead, then matching skills and the lightest load. An unowned task moves up to the next unit with someone in it after {hours(q.escalateAfterHours.p0)} (urgent), {hours(q.escalateAfterHours.p1)} (high), {hours(q.escalateAfterHours.p2)} (normal) or {hours(q.escalateAfterHours.p3)} (low). Nobody is invented: with no one placed, tasks wait here.
      </Text>
      {!q.people ? <InfoNote icon="information-circle" text="Nobody is placed in a team yet, so every task waits unowned. Place people under Structure; tasks are then assigned to them automatically." /> : null}
      <Card padded={false}>
        <View style={styles.rowCol}><Txt variant="section">Queues by team</Txt></View>
        {q.units.length ? q.units.map((u, i) => (
          <View key={u.unit || 'none'} style={[styles.rowCol, i < q.units.length - 1 && styles.border]}>
            <Text style={styles.name}>{u.name}</Text>
            <Text style={styles.small}>
              {[`${u.open} open`, `${u.unowned} unowned`, u.needsPerson ? `${u.needsPerson} need a person` : null, u.worker ? `${u.worker} an automatic worker tries first` : null,
                u.escalated ? `${u.escalated} escalated here` : null, u.blocked ? `${u.blocked} blocked` : null, u.people ? `${u.people} people placed` : 'nobody placed'].filter(Boolean).join('  ·  ')}
            </Text>
          </View>
        )) : <View style={styles.rowCol}><Text style={styles.small}>No open tasks.</Text></View>}
      </Card>
      <Card padded={false}>
        <View style={styles.rowCol}><Txt variant="section">Unassigned work</Txt></View>
        {q.unassigned.length ? q.unassigned.map((t, i) => (
          <Pressable key={t.id} onPress={() => setOpenTask(t)} accessibilityRole="button" style={({ hovered }: any) => [styles.rowCol, i < q.unassigned.length - 1 && styles.border, hovered && { backgroundColor: colors.bgTint }]}>
            <Text style={styles.name}>{t.title}</Text>
            <Text style={styles.small}>{[t.ref, PRIORITY[t.priority], unitName(t.unit_key), t.needsPerson ? 'Needs a person' : t.worker, t.escalation ? `Escalated ${t.escalation} time${t.escalation === 1 ? '' : 's'}` : null].filter(Boolean).join('  ·  ')}</Text>
            {t.waiting_on ? <Text style={styles.small}>{t.waiting_on}</Text> : null}
          </Pressable>
        )) : <View style={styles.rowCol}><Text style={styles.small}>Every open task has an owner.</Text></View>}
      </Card>
      <Card>
        <Txt variant="section">Automatic workers</Txt>
        {Object.entries(q.workers).map(([k, v]) => <Text key={k} style={[styles.body, { marginTop: space.sm }]}>{v}.</Text>)}
        <Text style={[styles.small, { marginTop: space.sm }]}>They never edit a page or anyone’s data. A task they fix is closed with what they checked; after three tries it waits for a person.</Text>
      </Card>
      <TaskSheet task={openTask} onClose={() => setOpenTask(null)} onChanged={reload} names={names} units={structure?.units || []} />
    </View>
  );
}

const TASK_FILTERS: { key: 'open' | 'done' | 'all'; label: string }[] = [{ key: 'open', label: 'Open' }, { key: 'done', label: 'Done' }, { key: 'all', label: 'All' }];
const SOURCE_FILTERS: { key: 'any' | 'detector' | 'manual'; label: string }[] = [{ key: 'any', label: 'From anyone' }, { key: 'detector', label: 'From the checks' }, { key: 'manual', label: 'From people' }];

function Tasks({ structure, names }: { structure: WorkStructure | null; names: Map<string, string> }) {
  const [status, setStatus] = useState<'open' | 'done' | 'all'>('open');
  const [source, setSource] = useState<'any' | 'detector' | 'manual'>('any');
  const { data, error, loading, reload } = useLoad(() => WorkApi.tasks({ status: status === 'all' ? undefined : status, source: source === 'any' ? undefined : source, limit: 300 }), [status, source]);
  const [openTask, setOpenTask] = useState<WorkTask | null>(null);
  const [creating, setCreating] = useState(false);
  return (
    <View style={{ gap: space.lg }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center', justifyContent: 'space-between' }}>
        <FilterPills value={status} onChange={setStatus} options={TASK_FILTERS} />
        <Button title="New task" icon="add" size="sm" full={false} onPress={() => setCreating(true)} />
      </View>
      <FilterPills value={source} onChange={setSource} options={SOURCE_FILTERS} />
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data?.length ? (
        <Card><EmptyState icon="list-outline" title="No tasks here" text={status === 'open' ? 'Problems the checks find, and tasks people create, appear here.' : 'No task in this list.'} /></Card>
      ) : <TaskList tasks={data} names={names} units={structure?.units || []} onOpen={setOpenTask} />}
      <TaskSheet task={openTask} onClose={() => setOpenTask(null)} onChanged={reload} names={names} units={structure?.units || []} />
      <NewTask visible={creating} structure={structure} onClose={() => setCreating(false)} onCreated={(t) => { setCreating(false); reload(); setOpenTask(t); }} />
    </View>
  );
}

function TaskSheet({ task, onClose, onChanged, names, units }: { task: { id: string; ref: string; title: string } | null; onClose: () => void; onChanged: () => void; names: Map<string, string>; units: WorkUnit[] }) {
  return (
    <Sheet visible={!!task} onClose={onClose} title={task ? `${task.ref} · ${task.title}` : 'Task'} maxWidth={640}>
      <ScrollView style={{ maxHeight: 640 }} keyboardShouldPersistTaps="handled">
        {task ? <TaskBody key={task.id} id={task.id} onChanged={onChanged} names={names} units={units} /> : null}
      </ScrollView>
    </Sheet>
  );
}

function TaskBody({ id, onChanged, names, units }: { id: string; onChanged: () => void; names: Map<string, string>; units: WorkUnit[] }) {
  const toast = useToast();
  const { user } = useAuth();
  const { data, error: loadError } = useLoad(() => WorkApi.task(id), [id], { onFocus: false });
  // The task as the last change returned it (newer than what was loaded).
  const [updated, setUpdated] = useState<WorkTaskDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [verification, setVerification] = useState('');
  const [note, setNote] = useState('');
  const t = updated || data;
  const update = async (key: string, body: Parameters<typeof WorkApi.updateTask>[1], done: string) => {
    if (!t) return;
    setBusy(key); setError(null);
    try { setUpdated(await WorkApi.updateTask(t.id, body)); toast.show(done); setNote(''); onChanged(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(null); }
  };
  const unitName = (k: string | null) => (k ? units.find((u) => u.key === k)?.name || k : 'No team');
  if (!t) return loadError ? <InfoNote tone="red" icon="alert-circle" text={loadError} /> : <Loading />;
  return (
    <View>
      {t.objective ? <Text style={[styles.body, { color: colors.text }]}>{t.objective}</Text> : null}
      <View style={{ marginTop: space.md }}>
        <Line label="State" value={STATUS[t.status]} />
        <Line label="Priority" value={PRIORITY[t.priority] || t.priority} />
        <Line label="Team" value={unitName(t.unit_key)} />
        <Line label="Owner" value={t.owner_id ? names.get(t.owner_id) || (t.owner_id === user?.id ? 'You' : 'Assigned') : 'Nobody yet'} />
        <Line label="Opened" value={`${formatDate(t.created_at)}${t.source === 'detector' ? ', by an automatic check' : ''}`} />
        {t.deadline_at ? <Line label="Deadline" value={formatDate(t.deadline_at)} /> : null}
        {t.rework ? <Line label="Reopened" value={`${t.rework} time${t.rework === 1 ? '' : 's'}`} /> : null}
        {t.verification ? <Line label="How it was checked" value={t.verification} /> : null}
      </View>
      {t.acceptance.length ? <Text style={[styles.small, { marginTop: space.sm }]}>Done when: {t.acceptance.join(' ')}</Text> : null}
      {t.evidence && Object.keys(t.evidence).length ? (
        <Text style={[styles.small, { marginTop: space.sm }]} selectable>
          Evidence: {Object.entries(t.evidence).filter(([, v]) => v !== null && v !== '' && typeof v !== 'object').map(([k, v]) => `${k} ${v}`).join(' · ') || 'see the check'}
        </Text>
      ) : null}
      {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginTop: space.md }} /> : null}

      <View style={styles.actions}>
        {!t.owner_id || t.owner_id !== user?.id ? <Button title="Take it" variant="secondary" size="sm" full={false} loading={busy === 'take'} onPress={() => update('take', { ownerId: user?.id || null }, 'It is yours')} /> : null}
        {t.owner_id ? <Button title="Unassign" variant="ghost" size="sm" full={false} loading={busy === 'unassign'} onPress={() => update('unassign', { ownerId: null }, 'Unassigned')} /> : null}
      </View>
      {MOVES[t.status].includes('done') ? (
        <TextField label="How the result was checked" value={verification} onChangeText={(v) => setVerification(v.slice(0, 2000))} multiline optional
          helper="Needed to mark it done: what you looked at to know it works." containerStyle={{ marginTop: space.md }} />
      ) : null}
      <View style={styles.actions}>
        {MOVES[t.status].map((s) => (
          <Button key={s} title={MOVE_LABEL[s]} variant={s === 'done' ? 'primary' : s === 'cancelled' ? 'ghost' : 'secondary'} size="sm" full={false} loading={busy === s}
            disabled={s === 'done' && !verification.trim() && !t.verification}
            onPress={() => update(s, { status: s, ...(s === 'done' && verification.trim() ? { verification: verification.trim() } : {}) }, STATUS[s])} />
        ))}
      </View>
      <TextField label="Add a note" value={note} onChangeText={(v) => setNote(v.slice(0, 1000))} multiline optional containerStyle={{ marginTop: space.md }} />
      <Button title="Add the note" variant="ghost" size="sm" full={false} disabled={!note.trim()} loading={busy === 'note'} onPress={() => update('note', { note: note.trim() }, 'Note added')} style={{ alignSelf: 'flex-start' }} />

      <Text style={styles.label}>History</Text>
      {t.events.map((e) => (
        <Text key={e.id} style={[styles.small, { marginTop: 2 }]}>
          {formatDate(e.created_at)} · {e.actor_id ? names.get(e.actor_id) || (e.actor_id === user?.id ? 'You' : 'A team member') : 'Automatic'} · {e.kind}{e.note ? `: ${e.note}` : ''}
        </Text>
      ))}
    </View>
  );
}

function NewTask({ visible, structure, onClose, onCreated }: { visible: boolean; structure: WorkStructure | null; onClose: () => void; onCreated: (t: WorkTaskDetail) => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="New task" maxWidth={560}>
      {visible ? <NewTaskForm structure={structure} onCreated={onCreated} /> : null}
    </Sheet>
  );
}

function NewTaskForm({ structure, onCreated }: { structure: WorkStructure | null; onCreated: (t: WorkTaskDetail) => void }) {
  const [f, setF] = useState({ title: '', objective: '', unitKey: '', roleKey: '', priority: 'p2' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true); setError(null);
    try { onCreated(await WorkApi.createTask({ title: f.title.trim(), objective: f.objective.trim(), unitKey: f.unitKey || undefined, roleKey: f.roleKey || undefined, priority: f.priority })); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <View>
      <TextField label="Title" value={f.title} onChangeText={(v) => setF((s) => ({ ...s, title: v.slice(0, 200) }))} counter={200} />
      <TextField label="What needs doing, and why" value={f.objective} onChangeText={(v) => setF((s) => ({ ...s, objective: v.slice(0, 2000) }))} multiline optional />
      <SelectField label="Team" value={f.unitKey} onChange={(v) => setF((s) => ({ ...s, unitKey: v }))} optional searchable
        options={(structure?.units || []).map((u) => ({ value: u.key, label: u.name, description: u.key }))} />
      <SelectField label="Role" value={f.roleKey} onChange={(v) => setF((s) => ({ ...s, roleKey: v }))} optional
        options={(structure?.roles || []).map((r) => ({ value: r.key, label: r.name }))} />
      <SelectField label="Priority" value={f.priority} onChange={(v) => setF((s) => ({ ...s, priority: v }))} options={Object.entries(PRIORITY).map(([value, label]) => ({ value, label }))} />
      <Txt variant="caption" style={{ marginBottom: space.md }}>With a team and a role, the person in that role with the fewest open tasks is suggested as owner. Anyone can take it instead.</Txt>
      {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginBottom: space.md }} /> : null}
      <Button title="Create the task" onPress={save} loading={busy} disabled={f.title.trim().length < 5} />
    </View>
  );
}

// ---------------- Structure ----------------

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.line}>
      <Text style={[styles.body, { flex: 1 }]}>{label}</Text>
      <Text style={[styles.body, { color: colors.text, textAlign: 'right', flexShrink: 1 }]}>{value}</Text>
    </View>
  );
}

function Structure({ s, canManage, onChanged }: { s: WorkStructure; canManage: boolean; onChanged: () => void }) {
  const toast = useToast();
  const [placing, setPlacing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [openDivision, setOpenDivision] = useState<string | null>(null);
  const children = (key: string) => s.units.filter((u) => u.parent_key === key);
  const subtree = (key: string): WorkUnit[] => children(key).flatMap((u) => [u, ...subtree(u.key)]);
  const org = s.units.find((u) => !u.parent_key);
  const end = async (id: string) => {
    try { await WorkApi.endPlacement(id); toast.show('Placement ended'); onChanged(); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  return (
    <View style={{ gap: space.lg }}>
      <Card>
        <Txt variant="section">The structure</Txt>
        <Text style={[styles.small, { marginTop: 4, marginBottom: space.sm }]}>Organisation, divisions, departments, domains, subdomains and teams. Any number can be added.</Text>
        {s.levels.map((l) => <Line key={l} label={LEVEL_NAME[l] || l} value={String(s.counts[l] || 0)} />)}
        <Line label="Units with someone placed in them" value={`${s.staffed} of ${s.units.length}`} />
        <Line label="People placed" value={String(s.people)} />
        {canManage ? (
          <View style={styles.actions}>
            <Button title="Place a person" icon="person-add-outline" size="sm" full={false} onPress={() => setPlacing(true)} />
            <Button title="Add a unit" icon="add" variant="secondary" size="sm" full={false} onPress={() => setAdding(true)} />
          </View>
        ) : null}
      </Card>
      {!s.people ? <InfoNote icon="information-circle" text="Nobody is placed yet. Every unit below shows nobody until a manager places an existing team account in it; no names are made up." /> : null}
      {org ? children(org.key).map((div) => {
        const all = [div, ...subtree(div.key)];
        const people = new Set(all.flatMap((u) => u.members.map((m) => m.user_id))).size;
        const tasks = all.reduce((a, u) => a + u.openTasks, 0);
        const isOpen = openDivision === div.key;
        return (
          <Card key={div.key} padded={false}>
            <Pressable onPress={() => setOpenDivision(isOpen ? null : div.key)} accessibilityRole="button" aria-expanded={isOpen} style={styles.row}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.name}>{div.name}</Text>
                <Text style={styles.small}>{div.description}</Text>
                <Text style={styles.small}>{all.length - 1} units · {people ? `${people} ${people === 1 ? 'person' : 'people'}` : 'nobody placed'} · {tasks} open task{tasks === 1 ? '' : 's'}</Text>
              </View>
              <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
            </Pressable>
            {isOpen ? all.map((u) => (
              <View key={u.key} style={[styles.unit, { paddingLeft: 16 + 14 * Math.max(0, s.levels.indexOf(u.level) - 1) }]}>
                <Text style={[styles.body, { color: colors.text }]}>{u.name}<Text style={styles.small}>  ·  {u.level}{u.openTasks ? `  ·  ${u.openTasks} open` : ''}</Text></Text>
                {u.members.length ? u.members.map((m) => (
                  <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={[styles.small, { flex: 1 }]}>{m.display_name} · {s.roles.find((r) => r.key === m.role_key)?.name || m.role_key}{m.allocation < 100 ? ` · ${m.allocation}%` : ''}</Text>
                    {canManage ? <Button title="End" variant="ghost" size="sm" full={false} onPress={() => end(m.id)} /> : null}
                  </View>
                )) : <Text style={styles.small}>Nobody placed</Text>}
              </View>
            )) : null}
          </Card>
        );
      }) : null}
      <Card>
        <Txt variant="section">Roles</Txt>
        {s.roles.map((r) => (
          <View key={r.key} style={styles.line}>
            <Text style={[styles.body, { color: colors.text }]}>{r.name}</Text>
            <Text style={styles.small}>{r.responsibilities.join('. ')}.</Text>
          </View>
        ))}
      </Card>
      <PlacePerson visible={placing} s={s} onClose={() => setPlacing(false)} onDone={() => { setPlacing(false); toast.show('Placed'); onChanged(); }} />
      <AddUnit visible={adding} s={s} onClose={() => setAdding(false)} onDone={() => { setAdding(false); toast.show('Unit added'); onChanged(); }} />
    </View>
  );
}

function PlacePerson({ visible, s, onClose, onDone }: { visible: boolean; s: WorkStructure; onClose: () => void; onDone: () => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Place a person" maxWidth={560}>
      {visible ? <PlaceForm s={s} onDone={onDone} /> : null}
    </Sheet>
  );
}

function PlaceForm({ s, onDone }: { s: WorkStructure; onDone: () => void }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<StaffAccount[] | null>(null);
  const [who, setWho] = useState<StaffAccount | null>(null);
  const [unitKey, setUnitKey] = useState('');
  const [roleKey, setRoleKey] = useState('');
  const [allocation, setAllocation] = useState('100');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const search = async () => {
    setError(null);
    try { setFound(await WorkApi.staff(q.trim())); } catch (e) { setError(errorMessage(e)); }
  };
  const save = async () => {
    if (!who) return;
    setBusy(true); setError(null);
    try { await WorkApi.place({ userId: who.id, unitKey, roleKey, allocation: Number(allocation) || 100 }); onDone(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <View>
      <Text style={[styles.small, { marginBottom: space.md }]}>Only accounts that already have a console role can be placed. Give someone a role first in Members.</Text>
      {who ? (
        <View style={[styles.line, { marginBottom: space.md }]}>
          <Text style={[styles.body, { flex: 1, color: colors.text }]}>{who.display_name}{who.username ? ` · @${who.username}` : ''} · {who.role}</Text>
          <Button title="Change" variant="ghost" size="sm" full={false} onPress={() => setWho(null)} />
        </View>
      ) : (
        <>
          <View style={styles.search}>
            <Ionicons name="search" size={16} color={colors.faint} />
            <TextInput value={q} onChangeText={setQ} onSubmitEditing={search} placeholder="Search team accounts by name, press Enter" placeholderTextColor={colors.faint}
              style={[styles.searchInput, Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)]} accessibilityLabel="Search team accounts" returnKeyType="search" />
          </View>
          {found ? (found.length ? found.map((a) => (
            <Pressable key={a.id} onPress={() => setWho(a)} accessibilityRole="button" style={({ hovered }: any) => [styles.line, hovered && { backgroundColor: colors.bgTint }]}>
              <Text style={[styles.body, { color: colors.text }]}>{a.display_name}{a.username ? ` · @${a.username}` : ''}</Text>
              <Text style={styles.small}>{a.role}</Text>
            </Pressable>
          )) : <Text style={[styles.small, { marginVertical: space.sm }]}>No team account matches.</Text>) : null}
          <View style={{ height: space.md }} />
        </>
      )}
      <SelectField label="Unit" value={unitKey} onChange={setUnitKey} searchable options={s.units.map((u) => ({ value: u.key, label: u.name, description: u.key }))} />
      <SelectField label="Role" value={roleKey} onChange={setRoleKey} options={s.roles.map((r) => ({ value: r.key, label: r.name, description: r.responsibilities[0] }))} />
      <TextField label="Share of their time, %" value={allocation} onChangeText={(v) => setAllocation(v.replace(/\D/g, '').slice(0, 3))} keyboardType="number-pad" optional />
      {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginBottom: space.md }} /> : null}
      <Button title="Place them" onPress={save} loading={busy} disabled={!who || !unitKey || !roleKey} />
    </View>
  );
}

function AddUnit({ visible, s, onClose, onDone }: { visible: boolean; s: WorkStructure; onClose: () => void; onDone: () => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Add a unit" maxWidth={560}>
      {visible ? <AddUnitForm s={s} onDone={onDone} /> : null}
    </Sheet>
  );
}

function AddUnitForm({ s, onDone }: { s: WorkStructure; onDone: () => void }) {
  const [f, setF] = useState({ parent: '', level: 'team', key: '', name: '', description: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parent = s.units.find((u) => u.key === f.parent);
  const below = parent ? s.levels.slice(s.levels.indexOf(parent.level) + 1) : s.levels.slice(1);
  const save = async () => {
    setBusy(true); setError(null);
    try { await WorkApi.addUnit({ key: f.key, parent: f.parent, level: f.level, name: f.name.trim(), description: f.description.trim() }); onDone(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <View>
      <SelectField label="Inside" value={f.parent} onChange={(v) => setF((x) => ({ ...x, parent: v, key: x.key || `${v}.` }))} searchable options={s.units.filter((u) => u.level !== 'team').map((u) => ({ value: u.key, label: u.name, description: `${u.level} · ${u.key}` }))} />
      <SelectField label="Level" value={f.level} onChange={(v) => setF((x) => ({ ...x, level: v }))} options={below.map((l) => ({ value: l, label: l }))} />
      <TextField label="Name" value={f.name} onChangeText={(v) => setF((x) => ({ ...x, name: v.slice(0, 120) }))} />
      <TextField label="Key" value={f.key} onChangeText={(v) => setF((x) => ({ ...x, key: v.toLowerCase().replace(/[^a-z0-9.-]/g, '').slice(0, 80) }))} autoCapitalize="none"
        helper="Lowercase words joined by dots, starting with the unit it sits in, for example content.editorial.weddings." />
      <TextField label="What it does" value={f.description} onChangeText={(v) => setF((x) => ({ ...x, description: v.slice(0, 300) }))} optional multiline />
      {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginBottom: space.md }} /> : null}
      <Button title="Add the unit" onPress={save} loading={busy} disabled={!f.parent || !f.name.trim() || f.key.length < 3 || !below.includes(f.level)} />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.textSoft },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  name: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  label: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text, marginTop: space.lg, marginBottom: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border, flexWrap: 'wrap' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  rowCol: { paddingHorizontal: 16, paddingVertical: 12, gap: 2 },
  unit: { paddingRight: 16, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border, gap: 2 },
  border: { borderBottomWidth: 1, borderBottomColor: colors.border },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: space.md },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, paddingHorizontal: 12, height: 46 },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: colors.text, height: 44 },
});
