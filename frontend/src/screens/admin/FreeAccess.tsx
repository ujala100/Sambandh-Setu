import React, { useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  AdminApi, AdminFreeAccess, AdminLimits, FreeAccessExtension, FreeAccessPolicy, FreeAccessPreview, FreeAccessRun, FreeAccessTarget, LimitPeriod, errorMessage,
} from '../../api';
import { useLoad } from '../../hooks/useAsync';
import { useLayout } from '../../hooks/useLayout';
import { colors, fonts, radius, space } from '../../theme';
import { Button, Card, ConfirmDialog, ErrorState, FilterPills, InfoNote, Loading, RadioRow, TextField, ToggleRow, Txt, useToast } from '../../ui';
import { formatDate } from '../../utils/format';

/**
 * Team console > Free access (permission membership.manage; changing anything for more than one member
 * is for a Super admin). Free access never ends while payments are off unless the Super admin chooses
 * so; extensions are previewed, confirmed and run once; nothing here can charge anyone.
 */

const newKey = () => `fa_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
const LIFETIME_YEAR = '9999';
const endWords = (iso: string | null) => (!iso ? 'none' : iso.startsWith(LIFETIME_YEAR) ? 'no end date' : formatDate(iso));
const daysWords = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
const members = (n: number) => `${n} member${n === 1 ? '' : 's'}`;

const TARGETS: { key: FreeAccessTarget['kind']; label: string }[] = [
  { key: 'everyone', label: 'Everyone' },
  { key: 'running', label: 'Access running' },
  { key: 'ended', label: 'Access ended' },
  { key: 'verified', label: 'Identity-verified' },
  { key: 'joined', label: 'Joined between' },
  { key: 'location', label: 'By place' },
  { key: 'members', label: 'Chosen members' },
];
const RUN_STATUS: Record<FreeAccessRun['status'], string> = { scheduled: 'Scheduled', running: 'Running', done: 'Done', cancelled: 'Cancelled' };
const PERIOD_LABEL: Record<LimitPeriod, string> = { day: 'A day', week: 'Any 7 days', month: 'Any 30 days', lifetime: 'In total' };

function Line({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.line, last && { borderBottomWidth: 0 }]}>
      <Text style={[styles.body, { flex: 1 }]}>{label}</Text>
      <Text style={[styles.body, { color: colors.text, textAlign: 'right', flexShrink: 1 }]}>{value}</Text>
    </View>
  );
}

function NumberInput({ value, onChange, label, width = 72 }: { value: string; onChange: (v: string) => void; label: string; width?: number }) {
  return (
    <TextInput value={value} onChangeText={(v) => onChange(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" accessibilityLabel={label}
      style={[styles.num, { width }, Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)]} />
  );
}

/** Where things stand: the clock, payments, counts, the waitlist and requests. */
function Status({ d }: { d: AdminFreeAccess }) {
  const c = d.clock;
  const p = d.policy;
  return (
    <Card>
      <Txt variant="section">Where things stand</Txt>
      <Line label="Payments (Live features: Payments, the one switch)" value={c.paymentsOn ? 'On' : 'Off: nothing can be charged'} />
      <Line label="Free access countdown" value={c.running ? 'Running' : `Stopped${c.frozenAt ? ` since ${formatDate(c.frozenAt)}` : ''}`} />
      <Line label="Free access for new members" value={p.enabled ? `${daysWords(p.defaultDays)}, from ${p.startOn === 'first_use' ? 'first use' : 'sign-up'}` : 'None'} />
      <Line label="Members (active, finished sign-up)" value={String(d.counts.members)} />
      <Line label="Access running" value={String(d.counts.running)} />
      <Line label="Free access ended" value={String(d.counts.ended)} />
      <Line label="Not started" value={String(d.counts.notStarted)} />
      <Line label="No end date (lifetime)" value={String(d.counts.lifetime)} />
      <Line label="Extended by the team" value={String(d.counts.extended)} />
      <Line label="On the list of members who would like a membership" value={String(d.waitlist)} />
      <Line label="Open requests for more time (in Support)" value={String(d.openRequests)} last />
      <Text style={[styles.small, { marginTop: space.md }]}>
        {c.running
          ? 'Free access and memberships count down now. When it ends while payments are off, members get the limits below instead of a payment page.'
          : 'While the countdown is stopped, nobody\u2019s free access or membership ends, no limits apply and no new free access starts. When it starts again, every running period moves on by the time it was stopped.'}
      </Text>
    </Card>
  );
}

/** The Super admin's settings. Saving one that starts or stops the countdown asks first. */
function Policy({ d, onSaved }: { d: AdminFreeAccess; onSaved: () => void }) {
  const toast = useToast();
  const p = d.policy;
  const [enabled, setEnabled] = useState(p.enabled);
  const [days, setDays] = useState(String(p.defaultDays));
  const [startOn, setStartOn] = useState<FreeAccessPolicy['startOn']>(p.startOn);
  const [ends, setEnds] = useState(p.endsWhilePaymentsOff);
  const [paused, setPaused] = useState(p.paused);
  const [reminders, setReminders] = useState(p.reminderDays.join(', '));
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const can = d.canChange;
  const reminderList = reminders.split(/[,\s]+/).filter(Boolean).map(Number);
  const dirty = enabled !== p.enabled || days !== String(p.defaultDays) || startOn !== p.startOn || ends !== p.endsWhilePaymentsOff || paused !== p.paused || reminderList.join(',') !== p.reminderDays.join(',');
  const willRun = !paused && (d.clock.paymentsOn || ends);
  const clockChanges = willRun !== d.clock.running;

  const save = async () => {
    setConfirm(false);
    setError(null);
    setBusy(true);
    try {
      const r = await AdminApi.updateFreeAccessPolicy({ enabled, defaultDays: Number(days), startOn, endsWhilePaymentsOff: ends, paused, reminderDays: reminderList });
      toast.show(r.clock.changed ? (r.clock.running ? 'Saved. The countdown has started.' : 'Saved. The countdown has stopped.') : `Saved as version ${r.policy.version}`);
      onSaved();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  const tryingSave = () => {
    setError(null);
    const n = Number(days);
    if (!Number.isInteger(n) || n < 1 || n > 3650) return setError('Free access is 1 to 3650 days');
    if (!reminderList.length || reminderList.length > 4 || reminderList.some((x) => !Number.isInteger(x) || x < 1 || x > 60)) return setError('Reminders: one to four numbers of days, each 1 to 60, for example 7, 3');
    if (clockChanges) setConfirm(true); else save();
  };

  return (
    <Card>
      <Txt variant="section">Free access settings · version {p.version}</Txt>
      {!can ? <InfoNote icon="lock-closed" text="Only a Super admin can change these. You can extend one member at a time in Extend free access, below." style={{ marginVertical: space.md }} /> : null}
      <View pointerEvents={can ? 'auto' : 'none'} style={!can && { opacity: 0.6 }}>
        <ToggleRow title="Give new members free access" description="Off: once the countdown runs, new members start without free access, under the limits for when free access has ended. Nothing is ever charged." value={enabled} onChange={setEnabled} />
        <Text style={styles.label}>Length of free access</Text>
        <FilterPills value={d.dayChoices.includes(Number(days)) ? days : 'custom'} onChange={(k) => { if (k !== 'custom') setDays(k); }}
          options={[...d.dayChoices.map((n) => ({ key: String(n), label: daysWords(n) })), { key: 'custom', label: 'Custom' }]} />
        <View style={[styles.line, { borderBottomWidth: 0 }]}>
          <Text style={[styles.body, { flex: 1 }]}>Days (1 to 3650; lifetime access is given to members from Extend below)</Text>
          <NumberInput value={days} onChange={setDays} label="Days of free access" />
        </View>
        <Text style={styles.label}>It starts</Text>
        <RadioRow label="When sign-up is finished" selected={startOn === 'onboarding'} onPress={() => setStartOn('onboarding')} />
        <RadioRow label="At first use of a limited feature" description="Discover, opening a profile, sending interest or a message" selected={startOn === 'first_use'} onPress={() => setStartOn('first_use')} />
        <View style={{ height: space.md }} />
        <ToggleRow title="Let free access end while payments are off" description="Off (recommended until memberships open): nobody's free access ends and nobody gets limits. On: it counts down, and when it ends members get the limits below instead of a payment page." value={ends} onChange={setEnds} />
        <ToggleRow title="Pause every countdown" description="Stops the countdown even with payments on; turning it off moves every running period on by the time it was paused." value={paused} onChange={setPaused} last />
        <View style={[styles.line, { borderBottomWidth: 0 }]}>
          <Text style={[styles.body, { flex: 1 }]}>Remind members this many days before it ends</Text>
          <TextInput value={reminders} onChangeText={setReminders} accessibilityLabel="Reminder days" style={[styles.num, { width: 110 }, Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)]} />
        </View>
      </View>
      {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginTop: space.md }} /> : null}
      {can ? <Button title="Save settings" onPress={tryingSave} loading={busy} disabled={!dirty} full={false} style={{ marginTop: space.md, alignSelf: 'flex-start' }} /> : null}
      <ConfirmDialog visible={confirm} title={willRun ? 'Start the free access countdown?' : 'Stop the free access countdown?'}
        message={willRun
          ? 'Free access and memberships start counting down from now, and members whose free access ends get the limits set below (never a payment page while payments are off). Recorded in the audit log.'
          : 'Nobody\u2019s free access or membership will end while it is stopped, and no limits apply. Recorded in the audit log.'}
        confirmLabel={willRun ? 'Start the countdown' : 'Stop the countdown'} onCancel={() => setConfirm(false)} onConfirm={save} />
    </Card>
  );
}

/** Extend free access for one member, a group or everyone: preview, confirm, run once. */
function Extend({ d, onDone }: { d: AdminFreeAccess; onDone: () => void }) {
  const toast = useToast();
  const [kind, setKind] = useState<FreeAccessTarget['kind']>(d.canChange ? 'everyone' : 'members');
  const [ids, setIds] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [place, setPlace] = useState('');
  const [days, setDays] = useState('30');
  const [lifetime, setLifetime] = useState(false);
  const [expiredFrom, setExpiredFrom] = useState<'now' | 'end'>('now');
  const [reason, setReason] = useState('');
  const [runOn, setRunOn] = useState('');
  const [preview, setPreview] = useState<(FreeAccessPreview & { key: string; body: FreeAccessExtension }) | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; message: string; label: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reset = () => { setPreview(null); setError(null); };

  const body = (): FreeAccessExtension | null => {
    const target: FreeAccessTarget = { kind };
    if (kind === 'members') {
      const list = ids.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
      if (!list.length) { setError('Paste one or more member IDs'); return null; }
      if (!d.canChange && list.length > 1) { setError('You can extend one member at a time; a Super admin can extend more.'); return null; }
      target.ids = list;
    }
    if (kind === 'joined') {
      if (from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) { setError('Write the first date as YYYY-MM-DD'); return null; }
      if (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) { setError('Write the last date as YYYY-MM-DD'); return null; }
      if (from) target.from = from;
      if (to) target.to = to;
    }
    if (kind === 'location') {
      if (place.trim().length < 2) { setError('Write a place, for example Kolkata'); return null; }
      target.place = place.trim();
    }
    if (!lifetime) {
      const n = Number(days);
      if (!Number.isInteger(n) || n < 1 || n > 3650) { setError('Give 1 to 3650 days, or choose no end date'); return null; }
    }
    return { target, ...(lifetime ? { lifetime: true } : { days: Number(days) }), expiredFrom };
  };

  const doPreview = async () => {
    setError(null);
    const b = body();
    if (!b) return;
    setBusy(true);
    try { setPreview({ ...(await AdminApi.previewExtension(b)), key: newKey(), body: b }); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  const run = async () => {
    setConfirm(null);
    if (!preview) return;
    setBusy(true);
    try {
      const runAt = runOn ? new Date(`${runOn}T09:00:00+05:30`).toISOString() : undefined;
      const r = await AdminApi.extend({ ...preview.body, reason: reason.trim(), idempotencyKey: preview.key, ...(runAt ? { runAt } : {}) });
      toast.show(r.repeated ? 'This extension had already been made' : r.run.status === 'scheduled' ? `Scheduled for ${formatDate(r.run.runAt)}` : `Extended for ${r.run.affected} member${r.run.affected === 1 ? '' : 's'}`);
      setPreview(null); setReason(''); setRunOn('');
      onDone();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  const tryRun = () => {
    setError(null);
    if (reason.trim().length < 5) return setError('Say why, in at least 5 characters (kept in the audit log)');
    if (runOn) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(runOn)) return setError('Write the date as YYYY-MM-DD, or leave it empty to run now');
      const [y, mo, da] = runOn.split('-').map(Number);
      const day = new Date(Date.UTC(y, mo - 1, da));
      if (day.getUTCFullYear() !== y || day.getUTCMonth() !== mo - 1 || day.getUTCDate() !== da) return setError('That date does not exist. Write a real date as YYYY-MM-DD');
      if (Date.parse(`${runOn}T09:00:00+05:30`) <= Date.now() + 60000) return setError('09:00 India time on that day has passed. Choose a later date, or leave it empty to run now');
    }
    if (!preview) return;
    // Kept as it is while the dialog closes, so its text never changes under the reader.
    setConfirm({
      title: runOn ? 'Schedule this extension?' : `Extend free access for ${members(preview.affected)}?`,
      message: `${preview.target.label}: ${amount}${runOn ? `, on ${runOn} at 09:00 India time (members who match then)` : ''}. Nobody is charged and nothing is shortened. Recorded in the audit log.`,
      label: runOn ? 'Schedule' : 'Extend',
    });
  };
  const amount = preview ? (preview.lifetime ? 'no end date' : daysWords(preview.days)) : '';
  const shown = useRef({ title: '', message: '', label: 'Extend' });
  if (confirm) shown.current = confirm;
  const confirmShown = shown.current;

  return (
    <Card>
      <Txt variant="section">Extend free access</Txt>
      <Text style={[styles.small, { marginTop: 4, marginBottom: space.md }]}>
        Days are added after the access a member has now; a member whose access ended gets them from today (or from when it ended). Nothing is ever shortened, and the same extension runs once.
      </Text>
      {d.canChange ? (
        <FilterPills value={kind} onChange={(k) => { setKind(k); reset(); }} options={TARGETS} />
      ) : <Text style={styles.small}>Extending more than one member at a time, or everyone, is for a Super admin.</Text>}
      <View style={{ height: space.md }} />
      {kind === 'members' ? <TextField label={d.canChange ? 'Member IDs (up to 500, separated by spaces or commas)' : 'Member ID'} value={ids} onChangeText={(v) => { setIds(v); reset(); }} autoCapitalize="none" multiline={d.canChange} /> : null}
      {kind === 'joined' ? (
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <View style={{ flex: 1 }}><TextField label="From (YYYY-MM-DD)" value={from} onChangeText={(v) => { setFrom(v); reset(); }} placeholder="2026-12-01" autoCapitalize="none" /></View>
          <View style={{ flex: 1 }}><TextField label="To (YYYY-MM-DD)" value={to} onChangeText={(v) => { setTo(v); reset(); }} placeholder="2026-12-31" autoCapitalize="none" /></View>
        </View>
      ) : null}
      {kind === 'location' ? <TextField label="Place in the profile includes" value={place} onChangeText={(v) => { setPlace(v); reset(); }} placeholder="Kolkata" /> : null}
      <Text style={styles.label}>How long</Text>
      <RadioRow label="A number of days" selected={!lifetime} onPress={() => { setLifetime(false); reset(); }} />
      {!lifetime ? (
        <View style={[styles.line, { borderBottomWidth: 0 }]}>
          <Text style={[styles.body, { flex: 1 }]}>Days to add (1 to 3650)</Text>
          <NumberInput value={days} onChange={(v) => { setDays(v); reset(); }} label="Days to add" />
        </View>
      ) : null}
      <RadioRow label="No end date (lifetime)" description="Until the team changes it" selected={lifetime} onPress={() => { setLifetime(true); reset(); }} />
      <Text style={styles.label}>For members whose access ended</Text>
      <RadioRow label="Count the days from today" selected={expiredFrom === 'now'} onPress={() => { setExpiredFrom('now'); reset(); }} />
      <RadioRow label="Count them from when it ended" description="Members whose new end would still be in the past are left out" selected={expiredFrom === 'end'} onPress={() => { setExpiredFrom('end'); reset(); }} />
      {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginTop: space.md }} /> : null}
      {!preview ? (
        <Button title="Preview" onPress={doPreview} loading={busy} full={false} style={{ marginTop: space.md, alignSelf: 'flex-start' }} />
      ) : (
        <View style={styles.preview}>
          <Text style={[styles.label, { marginTop: 0 }]}>Preview: {preview.target.label}, {amount}</Text>
          <Line label="Members it names" value={String(preview.members)} />
          <Line label="Would change" value={String(preview.affected)} />
          <Line label="Added after access they have now" value={String(preview.addedToRunning)} />
          <Line label="Starting from today or when it ended" value={String(preview.startingNow)} last={!preview.startingFreeAccess} />
          {preview.startingFreeAccess ? <Line label={`Free access (${daysWords(preview.freeAccessDays)}) starts first, then these days`} value={String(preview.startingFreeAccess)} last /> : null}
          {preview.members > preview.affected ? <Text style={styles.small}>{preview.members - preview.affected} already have no end date, or would gain nothing.</Text> : null}
          {!preview.clockRunning ? <Text style={[styles.small, { marginTop: 6 }]}>The countdown is stopped, so these days are counted from when it stopped and only start running when it starts again.</Text> : null}
          {preview.sample.length ? (
            <>
              <Text style={styles.label}>First {preview.sample.length}</Text>
              {preview.sample.map((s) => <Line key={s.id} label={s.name} value={`${s.startsFreeAccess ? 'free access starts' : endWords(s.currentEnd)} → ${endWords(s.newEnd)}`} />)}
            </>
          ) : null}
          <TextField label="Why (kept in the audit log)" required value={reason} onChangeText={setReason} maxLength={300} containerStyle={{ marginTop: space.md }} />
          <TextField label="Run on (optional, YYYY-MM-DD, at 09:00 India time)" value={runOn} onChangeText={setRunOn} placeholder="Leave empty to run now" autoCapitalize="none" />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button title={runOn ? 'Schedule' : `Extend for ${preview.affected}`} onPress={tryRun} loading={busy} disabled={!preview.affected && !runOn} full={false} />
            <Button title="Change" variant="ghost" full={false} onPress={() => setPreview(null)} />
          </View>
        </View>
      )}
      <ConfirmDialog visible={!!confirm} title={confirmShown.title} message={confirmShown.message} confirmLabel={confirmShown.label} onCancel={() => setConfirm(null)} onConfirm={run} />
    </Card>
  );
}

function Runs({ d, onChanged }: { d: AdminFreeAccess; onChanged: () => void }) {
  const toast = useToast();
  const [cancel, setCancel] = useState<FreeAccessRun | null>(null);
  if (!d.runs.length) return null;
  return (
    <Card>
      <Txt variant="section">Extensions</Txt>
      {d.runs.map((r, i) => (
        <View key={r.id} style={[styles.run, i === d.runs.length - 1 && { borderBottomWidth: 0 }]}>
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <Text style={[styles.body, { flex: 1, color: colors.text }]}>{r.target.label}: {r.lifetime ? 'no end date' : daysWords(r.days)}</Text>
            <Text style={styles.body}>{RUN_STATUS[r.status]}{r.status === 'done' ? `, ${members(r.affected)}${r.failed ? `; ${r.failed} could not be extended` : ''}` : ''}</Text>
          </View>
          <Text style={styles.small}>{r.status === 'scheduled' ? `Runs ${formatDate(r.runAt)}` : `Made ${formatDate(r.createdAt)}`} · {r.reason}</Text>
          {r.status === 'scheduled' && d.canChange ? <Button title="Cancel" variant="dangerOutline" size="sm" full={false} onPress={() => setCancel(r)} style={{ alignSelf: 'flex-start', marginTop: 6 }} /> : null}
        </View>
      ))}
      <ConfirmDialog visible={!!cancel} destructive title="Cancel this scheduled extension?" message="It will not run. Recorded in the audit log." confirmLabel="Cancel the extension" cancelLabel="Keep it"
        onCancel={() => setCancel(null)}
        onConfirm={async () => {
          const r = cancel!;
          setCancel(null);
          try { await AdminApi.cancelExtension(r.id); toast.show('Cancelled'); onChanged(); } catch (e) { toast.show(errorMessage(e), 'error'); }
        }} />
    </Card>
  );
}

type Grid = Record<string, Record<string, Partial<Record<LimitPeriod, string>>>>;
const toGrid = (l: AdminLimits): Grid => Object.fromEntries(l.tiers.map((t) => [t.key, Object.fromEntries(l.features.map((f) => [f.key, Object.fromEntries(l.periods.map((p) => [p, l.limits[t.key]?.[f.key]?.[p] !== undefined ? String(l.limits[t.key][f.key][p]) : '']))]))]));

/** The limits table: for each kind of member, how often each feature may be used. Empty means no limit. */
function Limits({ d, onSaved }: { d: AdminFreeAccess; onSaved: () => void }) {
  const toast = useToast();
  const { wide } = useLayout();
  const l = d.limits;
  const initial = useMemo(() => toGrid(l), [l]);
  const [grid, setGrid] = useState<Grid>(initial);
  const [tier, setTier] = useState(l.tiers.find((t) => t.key === 'ended')?.key || l.tiers[0].key);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(grid) !== JSON.stringify(initial);
  const set = (f: string, p: LimitPeriod, v: string) => setGrid((g) => ({ ...g, [tier]: { ...g[tier], [f]: { ...g[tier][f], [p]: v } } }));
  const save = async () => {
    setConfirm(false);
    setError(null);
    setBusy(true);
    try {
      const tiers: AdminLimits['limits'] = {};
      for (const t of l.tiers) {
        tiers[t.key] = {};
        for (const f of l.features) {
          const row: Partial<Record<LimitPeriod, number>> = {};
          for (const p of l.periods) { const v = grid[t.key][f.key][p]; if (v !== undefined && v !== '') row[p] = Number(v); }
          if (Object.keys(row).length) tiers[t.key][f.key] = row;
        }
      }
      const r = await AdminApi.updateLimits(tiers);
      toast.show(`Limits saved as version ${r.version}`);
      onSaved();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Card>
      <Txt variant="section">Limits{l.version ? ` · version ${l.version}` : ' · the defaults'}</Txt>
      <Text style={[styles.small, { marginTop: 4, marginBottom: space.md }]}>
        Empty means no limit. Limits apply only while the countdown runs; with payments off they replace any payment page. Safety, reporting, blocking, privacy, existing chats, support and requests for review are never limited. Uses are kept for 31 days, and longer only for a feature with a limit in total, so a limit in total set later counts the uses still kept.
      </Text>
      <FilterPills value={tier} onChange={setTier} options={l.tiers.map((t) => ({ key: t.key, label: t.label }))} />
      {l.tiers.find((t) => t.key === tier)?.note ? <Text style={[styles.small, { marginTop: space.sm }]}>{l.tiers.find((t) => t.key === tier)!.note}</Text> : null}
      <View pointerEvents={d.canChange ? 'auto' : 'none'} style={[{ marginTop: space.md }, !d.canChange && { opacity: 0.6 }]}>
        {wide ? (
          <View style={[styles.line, { paddingVertical: 4 }]}>
            <Text style={[styles.small, { flex: 1 }]}>Feature</Text>
            {l.periods.map((p) => <Text key={p} style={[styles.small, { width: 72, textAlign: 'right' }]}>{PERIOD_LABEL[p]}</Text>)}
          </View>
        ) : null}
        {l.features.map((f) => wide ? (
          <View key={f.key} style={styles.line}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.body, { color: colors.text }]}>{f.label}</Text>
              <Text style={styles.small}>{f.note}</Text>
            </View>
            {l.periods.map((p) => <NumberInput key={p} value={grid[tier]?.[f.key]?.[p] || ''} onChange={(v) => set(f.key, p, v)} label={`${f.label}, ${PERIOD_LABEL[p]}`} />)}
          </View>
        ) : (
          <View key={f.key} style={styles.run}>
            <Text style={[styles.body, { color: colors.text }]}>{f.label}</Text>
            <Text style={styles.small}>{f.note}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: 6 }}>
              {l.periods.map((p) => (
                <View key={p} style={{ width: '47%' }}>
                  <Text style={styles.small}>{PERIOD_LABEL[p]}</Text>
                  <NumberInput value={grid[tier]?.[f.key]?.[p] || ''} onChange={(v) => set(f.key, p, v)} label={`${f.label}, ${PERIOD_LABEL[p]}`} width={96} />
                </View>
              ))}
            </View>
          </View>
        ))}
      </View>
      {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginTop: space.md }} /> : null}
      {d.canChange ? <Button title="Save limits" onPress={() => setConfirm(true)} loading={busy} disabled={!dirty} full={false} style={{ marginTop: space.md, alignSelf: 'flex-start' }} /> : null}
      <ConfirmDialog visible={confirm} title="Save these limits?" message="They apply from the next request, to every member of each kind. Recorded in the audit log." confirmLabel="Save limits" onCancel={() => setConfirm(false)} onConfirm={save} />
    </Card>
  );
}

/** Team console > Free access. */
export function FreeAccessAdmin() {
  const { data, error, loading, reload } = useLoad(() => AdminApi.freeAccess());
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const d = data!;
  return (
    <View style={{ gap: space.lg }}>
      <Status d={d} />
      <Policy key={`p${d.policy.version}`} d={d} onSaved={reload} />
      <Extend d={d} onDone={reload} />
      <Runs d={d} onChanged={reload} />
      <Limits key={`l${d.limits.version}`} d={d} onSaved={reload} />
    </View>
  );
}

/** One member's free access and limits, inside Membership's member view: open one feature for a time. */
export function MemberFreeAccess({ userId }: { userId: string }) {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => AdminApi.memberFreeAccess(userId), [userId], { onFocus: false });
  const [feature, setFeature] = useState('');
  const [days, setDays] = useState('7');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const d = data!;
  const a = d.access;
  const open = async () => {
    setFormError(null);
    if (!feature) return setFormError('Choose a feature');
    if (reason.trim().length < 5) return setFormError('Say why, in at least 5 characters');
    setBusy(true);
    try { await AdminApi.openFeature(userId, { feature, days: Number(days), reason: reason.trim() }); toast.show('Opened'); setReason(''); setFeature(''); reload(); } catch (e) { setFormError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <View>
      <Text style={styles.label}>Free access</Text>
      <Text style={styles.body}>
        {a.lifetime ? 'No end date.' : a.until ? `Until ${formatDate(a.until)}${a.daysLeft !== null ? ` (${daysWords(a.daysLeft)} left)` : ''}.` : a.started ? 'Ended.' : 'Not started.'}
        {a.running ? '' : ' The countdown is stopped, so it does not end now.'}{a.extended ? ' Extended by the team before.' : ''}{a.waitlisted ? ' On the waitlist.' : ''}{a.extensionRequested ? ' Has asked for more time.' : ''}
      </Text>
      <Text style={styles.small}>To add days, use Free access &gt; Extend with this member's ID.</Text>
      {d.limits.items.length ? (
        <>
          <Text style={styles.label}>Limits now</Text>
          {d.limits.items.map((it) => (
            <Line key={it.feature} label={it.label} value={it.open ? 'Opened' : (Object.keys(it.limits) as LimitPeriod[]).map((p) => `${it.limits[p]!.used} of ${it.limits[p]!.limit} ${PERIOD_LABEL[p].toLowerCase()}`).join(' · ')} />
          ))}
        </>
      ) : null}
      {d.overrides.length ? (
        <>
          <Text style={styles.label}>Opened by the team</Text>
          {d.overrides.map((o) => (
            <View key={o.id} style={styles.run}>
              <Text style={styles.body}>{d.limits.items.find((x) => x.feature === o.feature)?.label || o.feature.replace(/_/g, ' ')} until {formatDate(o.expiresAt)} · {o.reason}</Text>
              <Button title="End now" variant="dangerOutline" size="sm" full={false} style={{ alignSelf: 'flex-start', marginTop: 6 }}
                onPress={async () => { try { await AdminApi.closeFeature(o.id); toast.show('Ended'); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); } }} />
            </View>
          ))}
        </>
      ) : null}
      <Text style={styles.label}>Open one feature without a limit, for a time</Text>
      <FilterPills value={feature || 'none'} onChange={(k) => setFeature(k === 'none' ? '' : k)}
        options={[{ key: 'none', label: 'Choose' }, ...['discover_pages', 'profile_views', 'interest_requests', 'new_conversations', 'saved_profiles', 'guide_requests', 'pen_publications'].map((k) => ({ key: k, label: k.replace(/_/g, ' ') }))]} />
      <View style={[styles.line, { borderBottomWidth: 0 }]}>
        <Text style={[styles.body, { flex: 1 }]}>For how many days (1 to 365)</Text>
        <NumberInput value={days} onChange={setDays} label="Days the feature stays open" />
      </View>
      <TextField label="Why (kept in the audit log)" value={reason} onChangeText={setReason} maxLength={300} />
      {formError ? <InfoNote tone="red" icon="alert-circle" text={formError} style={{ marginBottom: space.md }} /> : null}
      <Button title="Open the feature" variant="secondary" onPress={open} loading={busy} full={false} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.textSoft },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  label: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text, marginTop: space.md, marginBottom: 6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  run: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  preview: { marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
  num: { height: 38, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, paddingHorizontal: 10, fontFamily: fonts.semibold, fontSize: 14, color: colors.text, textAlign: 'right', backgroundColor: '#fff' },
});
