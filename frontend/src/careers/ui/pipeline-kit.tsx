/**
 * Pieces shared by the pipeline screens (screens/hiring/Board.tsx, Applications.tsx, Application.tsx,
 * Interviews.tsx): labels for values the API sends, time-zone conversion for interviews, the
 * "check the wording" flow (409 CHECK_WORDING), moving an application to another stage (with the
 * scorecard gate), the conflict-of-interest question and the people who can be assigned.
 *
 * Rules the API enforces are mirrored here only to explain them before someone tries; the API
 * checks everything again (services/hiring/pipeline.js).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fonts, radius, space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { Button, IconName, Sheet, TextField } from '../../ui';
import { ApiError, errorMessage, Hiring } from '../api';
import { formatDateTime } from '../format';
import type { KeyName, Stage, StaffApplication, StaffMe, StaffMeta, TeamSeat } from '../types';
import { Banner, NoteDialog, careersStyles, fieldError, isCode } from './Bits';

// ---------------- Labels for values the API sends ----------------

/**
 * Interview modes the API accepts (services/hiring/applications.js INTERVIEW_MODES). Staff meta does
 * not list them, so this list is used unless a future meta adds `interviewModes`.
 */
export const INTERVIEW_MODES: KeyName[] = [
  { key: 'video', name: 'Video call' },
  { key: 'phone', name: 'Phone call' },
  { key: 'onsite', name: 'In person' },
  { key: 'take_home', name: 'Take-home task' },
];
export const interviewModes = (meta?: StaffMeta | null): KeyName[] => {
  const listed = (meta as (StaffMeta & { interviewModes?: KeyName[] }) | null | undefined)?.interviewModes;
  return Array.isArray(listed) && listed.length ? listed : INTERVIEW_MODES;
};
export const INTERVIEW_KINDS: KeyName[] = [{ key: 'interview', name: 'Interview' }, { key: 'assessment', name: 'Assessment' }];
export const INTERVIEW_STATUS: Record<string, string> = { scheduled: 'Scheduled', completed: 'Completed', cancelled: 'Cancelled', no_show: 'No-show' };
export const CANDIDATE_RESPONSE: Record<string, string> = {
  waiting: 'Waiting for the candidate to confirm',
  accepted: 'The candidate confirmed',
  change_requested: 'The candidate asked for a different time',
  reschedule: 'The candidate asked for a different time',
};
export const CONFLICT_STATUS: Record<string, string> = {
  unanswered: 'Conflict question not answered yet',
  pending: 'Conflict question not answered yet',
  none: 'No conflict of interest',
  declared: 'Declared a conflict of interest',
};
/** What happened to the email copy of a sent message (services/hiring/messages.js emailCopy). */
export const EMAIL_STATUS: Record<string, string> = {
  off: 'No email copy: email copies are switched off in hiring settings',
  unavailable: 'No email copy: email delivery is not set up, or the candidate has no email address',
  opted_out: 'No email copy: the candidate turned off email',
  sent: 'An email copy was sent',
  failed: 'The email copy could not be sent',
};
export const DOCUMENT_KIND: Record<string, string> = { cv: 'CV', cover_letter: 'Cover letter', portfolio: 'Portfolio' };

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "4 days in stage · target 3". Empty for closed applications (the API sends null). */
export const stageTimeText = (days: number | null | undefined, target?: number | null) =>
  days == null ? '' : `${plural(days, 'day')} in stage${target ? ` · target ${target}` : ''}`;

/** Interview ids whose conflict question the signed-in person still has to answer. The API sends ids; older shapes sent objects. */
export const conflictIds = (app: { conflictQuestion?: unknown } | null | undefined): string[] => {
  const list: unknown = app?.conflictQuestion;
  return (Array.isArray(list) ? (list as unknown[]) : [])
    .map((c) => (typeof c === 'string' ? c : (c as { interviewId?: string } | null)?.interviewId || ''))
    .filter(Boolean);
};

// ---------------- Messages: text left for a person to finish ----------------

const UNFINISHED = /\[[^\]\n]{2,}\]|\{\{[^}]*\}\}/g;
/** Text in [square brackets] or {{placeholders}}: the API refuses to send it (UNFINISHED_MESSAGE). */
export const unfinishedParts = (...texts: string[]) => [...new Set(texts.join('\n').match(UNFINISHED) || [])];

// ---------------- Time zones ----------------

export const deviceZone = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
};
export const validZone = (tz: string) => {
  if (!tz || !tz.trim()) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz.trim() }); return true; } catch { return false; }
};

const pad = (n: number) => String(n).padStart(2, '0');

/** Calendar fields of an instant in a time zone. */
function fieldsIn(ms: number, timeZone: string) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  } as Intl.DateTimeFormatOptions);
  const out = { year: 0, month: 0, day: 0, hour: 0, minute: 0, second: 0 };
  if (typeof f.formatToParts === 'function') {
    for (const p of f.formatToParts(new Date(ms))) if (p.type in out) (out as Record<string, number>)[p.type] = Number(p.value);
  } else {
    const m = /(\d+)\/(\d+)\/(\d+),?\s+(\d+):(\d+):(\d+)/.exec(f.format(new Date(ms)));
    if (!m) throw new Error('Unreadable date');
    Object.assign(out, { month: +m[1], day: +m[2], year: +m[3], hour: +m[4], minute: +m[5], second: +m[6] });
  }
  out.hour %= 24;
  return out;
}
const offsetAt = (ms: number, timeZone: string) => {
  const p = fieldsIn(ms, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
};

/** A wall-clock date ("2026-12-26") and time ("10:30") in an IANA zone, as an instant. Null when it cannot be read. */
export function zonedToUtc(date: string, time: string, timeZone: string): Date | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec((date || '').trim());
  const t = /^(\d{1,2}):(\d{2})$/.exec((time || '').trim());
  if (!d || !t || !validZone(timeZone)) return null;
  const [y, mo, da, h, mi] = [+d[1], +d[2], +d[3], +t[1], +t[2]];
  if (mo < 1 || mo > 12 || da < 1 || h > 23 || mi > 59) return null;
  const wall = Date.UTC(y, mo - 1, da, h, mi);
  const check = new Date(wall);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== da) return null;
  try {
    const zone = timeZone.trim();
    let utc = wall - offsetAt(wall, zone);
    const again = wall - offsetAt(utc, zone);
    if (again !== utc) utc = again;
    return new Date(utc);
  } catch {
    return null;
  }
}

/** The wall-clock date and time of an instant in a zone, for editing ("2026-12-26", "10:30"). */
export function utcToZoned(iso: string | null | undefined, timeZone: string): { date: string; time: string } {
  if (!iso) return { date: '', time: '' };
  try {
    const p = fieldsIn(Date.parse(iso), timeZone);
    return { date: `${p.year}-${pad(p.month)}-${pad(p.day)}`, time: `${pad(p.hour)}:${pad(p.minute)}` };
  } catch {
    return { date: '', time: '' };
  }
}

/** When an interview is, in its own zone, and in the viewer's zone when that differs. */
export function interviewWhen(iso: string, timeZone: string) {
  const here = deviceZone();
  const main = formatDateTime(iso, timeZone || undefined);
  const local = timeZone && here && here !== timeZone ? formatDateTime(iso, here) : '';
  return { main, local };
}

/** Zones offered in pickers: the given ones first, then common ones. Any other IANA zone can be typed. */
export function zoneOptions(first: { zone?: string; note: string }[]) {
  const common = ['Asia/Kolkata', 'UTC', 'Asia/Dubai', 'Asia/Singapore', 'Asia/Tokyo', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Australia/Sydney'];
  const out: { value: string; label: string; description?: string }[] = [];
  for (const f of first) if (f.zone && validZone(f.zone) && !out.some((o) => o.value === f.zone)) out.push({ value: f.zone, label: f.zone, description: f.note });
  for (const z of common) if (!out.some((o) => o.value === z)) out.push({ value: z, label: z });
  return out;
}

// ---------------- Links ----------------

/** Opens a link a candidate gave (http or https only) in a new tab or the system browser. */
export async function openExternal(url: string) {
  if (!/^https?:\/\//i.test(url || '')) return;
  if (Platform.OS === 'web') { (globalThis as any).open?.(url, '_blank', 'noopener,noreferrer'); return; }
  await Linking.openURL(url);
}

// ---------------- Actions with the wording check ----------------

/** One try of an action. `confirmWording` is true when the person confirmed flagged wording is job-related. */
export type Attempt = (confirmWording: boolean) => Promise<unknown>;

/**
 * Runs an action with a busy flag. A 409 CHECK_WORDING keeps the attempt so the person can confirm
 * the wording is about the job (the attempt runs again with confirmWording) or go back and edit it.
 * Success handling belongs inside the attempt, so it runs on either path.
 */
export function useGuarded() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [wording, setWording] = useState<{ message: string; attempt: Attempt } | null>(null);
  const run = useCallback(async (attempt: Attempt, confirm = false): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await attempt(confirm);
      setWording(null);
      return true;
    } catch (e) {
      if (!confirm && isCode(e, 'CHECK_WORDING')) setWording({ message: errorMessage(e), attempt });
      else { setWording(null); setError(e); }
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  const confirm = useCallback(() => (wording ? run(wording.attempt, true) : Promise.resolve(false)), [wording, run]);
  const dismiss = useCallback(() => setWording(null), []);
  const reset = useCallback(() => { setError(null); setWording(null); }, []);
  return { busy, error, wording, run, confirm, dismiss, reset, setError };
}
export type Guarded = ReturnType<typeof useGuarded>;

/** A refusal built on the device, shown like an API validation error (so fieldError works). */
export const refuse = (message: string, field?: string) => new ApiError(400, 'VALIDATION_ERROR', message, field ? [{ field, message }] : []);

/**
 * The wording check (with "Confirm it is job-related" / "Edit the text") or the error of the last try.
 * Errors about a field listed in `fields` are left to that field.
 */
export function GuardNotice({ guard, fields, onReload, style }: { guard: Guarded; fields?: string[]; onReload?: () => void; style?: any }) {
  if (guard.wording) {
    return (
      <Banner tone="warning" title="Check the wording" text={guard.wording.message} style={[{ marginBottom: space.md }, style]}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm }}>
          <Button title="Confirm it is job-related" size="sm" full={false} loading={guard.busy} onPress={guard.confirm} />
          <Button title="Edit the text" size="sm" variant="ghost" full={false} onPress={guard.dismiss} />
        </View>
      </Banner>
    );
  }
  const e = guard.error;
  if (!e) return null;
  if (fields?.length && e instanceof ApiError && e.details?.some((d: any) => fields.some((f) => d?.field === f || String(d?.field || '').startsWith(`${f}.`)))) return null;
  const reload = isCode(e, 'CHANGED') && onReload;
  return <Banner tone="error" text={errorMessage(e)} action={reload ? 'Reload' : undefined} onAction={reload ? onReload : undefined} style={[{ marginBottom: space.md }, style]} />;
}

// ---------------- Small pieces ----------------

const FLAG = {
  danger: { fg: colors.danger, bg: colors.dangerSoft, line: '#F3C9C9' },
  warning: { fg: '#7A5418', bg: colors.warningSoft, line: '#F1DDBB' },
  info: { fg: colors.primaryText, bg: colors.primarySoft, line: colors.primaryLine },
  success: { fg: colors.success, bg: colors.successSoft, line: '#D3E5D6' },
  muted: { fg: colors.textSoft, bg: '#F1EEE8', line: colors.border },
} as const;

/** A small label such as "Overdue" or "Restricted". */
export function Flag({ label, tone = 'muted', icon }: { label: string; tone?: keyof typeof FLAG; icon?: IconName }) {
  const t = FLAG[tone];
  return (
    <View style={[styles.flag, { backgroundColor: t.bg, borderColor: t.line }]} accessibilityLabel={label}>
      {icon ? <Ionicons name={icon} size={12} color={t.fg} /> : null}
      <Text style={[styles.flagText, { color: t.fg }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

/** A radio choice that can be unavailable, with the reason under it. */
export function ChoiceRow({ label, description, note, selected, disabled, onPress }: {
  label: string; description?: string; note?: string | null; selected: boolean; disabled?: boolean; onPress: () => void;
}) {
  return (
    // react-native-web 0.21 ignores accessibilityState: the checked state goes in an ARIA prop (React Native reads it too), and Pressable's disabled sets aria-disabled.
    <Pressable onPress={disabled ? undefined : onPress} disabled={!!disabled} accessibilityRole="radio" aria-checked={selected}
      accessibilityLabel={[label, description, note].filter(Boolean).join('. ')}
      style={({ hovered }: any) => [styles.choice, selected && styles.choiceOn, hovered && !selected && !disabled && styles.choiceHover, disabled && { opacity: 0.6 }]}>
      <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.radioDot} /> : null}</View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.choiceLabel}>{label}</Text>
        {description ? <Text style={styles.choiceDesc}>{description}</Text> : null}
        {note ? <Text style={[styles.choiceDesc, { color: colors.muted }]}>{note}</Text> : null}
      </View>
    </Pressable>
  );
}

// ---------------- Moving an application ----------------

export type MovePerms = { manage: boolean; decide: boolean };
const SCORECARD_GATE = ['decision', 'offer'];

/**
 * Why the signed-in person cannot move an application to this stage, or null. The move route needs
 * applications.decide; moves to stages other than Offer also need applications.manage.
 */
export function moveBlockedReason(target: Pick<Stage, 'kind'>, perms: MovePerms): string | null {
  if (target.kind === 'offer') return perms.decide ? null : 'Moving to the Offer stage needs permission to record decisions.';
  if (!perms.decide) return 'Your hiring role cannot move applications between stages.';
  if (!perms.manage) return 'Your hiring role can move applications only to the Offer stage.';
  return null;
}

export type MoveFormProps = {
  appId: string;
  currentStageId?: string | null;
  stages: Stage[];
  stageKinds?: Record<string, string>;
  /** Submitted scorecards, when known (the application page knows; the board does not). */
  scorecardCount?: number;
  perms: MovePerms;
  onMoved: (app: StaffApplication) => void;
  onCancel?: () => void;
  /** Extra fields for the request, such as a message to the candidate. */
  extraBody?: () => Record<string, unknown> | null | undefined;
  /** True while the extra fields cannot be sent (for example an unfinished message). */
  extraBlocked?: string | null;
  /** Offered when someone else changed the application meanwhile (409 CHANGED). */
  onReload?: () => void;
  children?: React.ReactNode;
};

/**
 * Choose a stage, add an optional note, and give a reason when the role's pipeline has scorecard
 * stages but no scorecard has been submitted yet (409 SCORECARD_NEEDED).
 */
export function MoveForm({ appId, currentStageId, stages, stageKinds, scorecardCount, perms, onMoved, onCancel, extraBody, extraBlocked, onReload, children }: MoveFormProps) {
  const [target, setTarget] = useState('');
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [asked, setAsked] = useState(false);
  const guard = useGuarded();
  const chosen = stages.find((s) => s.id === target) || null;
  const gated = !!chosen && SCORECARD_GATE.includes(chosen.kind) && stages.some((s) => s.needsScorecard);
  const reasonRequired = gated && (scorecardCount === 0 || asked);
  const reasonShown = gated && (scorecardCount === undefined || scorecardCount === 0 || asked);
  const blocked = chosen ? moveBlockedReason(chosen, perms) : null;
  const short = reasonRequired && reason.trim().length < 10;

  const submit = () => guard.run(async (confirm) => {
    try {
      const res = await Hiring.move(appId, {
        stageId: target,
        ...(note.trim() ? { note: note.trim() } : {}),
        ...(reasonShown && reason.trim() ? { withoutScorecardReason: reason.trim() } : {}),
        ...(extraBody?.() || {}),
        ...(confirm ? { confirmWording: true } : {}),
      });
      onMoved(res);
    } catch (e) {
      if (isCode(e, 'SCORECARD_NEEDED')) setAsked(true);
      throw e;
    }
  });

  return (
    <View>
      <Text style={[careersStyles.label, { marginBottom: space.sm }]} accessibilityRole="header">Move to</Text>
      <View style={{ gap: space.sm, marginBottom: space.lg }} accessibilityRole="radiogroup" accessibilityLabel="Stages">
        {stages.map((s) => {
          const current = s.id === currentStageId;
          const why = current ? 'This is the current stage.' : moveBlockedReason(s, perms);
          const details = [stageKinds?.[s.kind] && stageKinds[s.kind] !== s.name ? stageKinds[s.kind] : '', s.candidateLabel ? `Candidate sees "${s.candidateLabel}"` : '', s.needsScorecard ? 'Scorecard stage' : ''].filter(Boolean).join(' · ');
          return (
            <ChoiceRow key={s.id} label={s.name} description={details} note={why} selected={target === s.id} disabled={!!why}
              onPress={() => { setTarget(s.id); guard.reset(); }} />
          );
        })}
      </View>
      {chosen ? (
        <>
          <TextField label="Note for the hiring team" optional value={note} onChangeText={setNote} multiline maxLength={500}
            helper="Kept in this application's history." error={fieldError(guard.error, 'note')} />
          {reasonShown ? (
            <TextField label="Why this step does not need a scorecard" required={reasonRequired} optional={!reasonRequired} value={reason} onChangeText={setReason} multiline maxLength={300}
              helper={reasonRequired ? 'No scorecard has been submitted for this application. At least 10 characters.' : 'Needed only if no scorecard has been submitted yet. At least 10 characters.'}
              error={fieldError(guard.error, 'withoutScorecardReason')} />
          ) : null}
          {children}
        </>
      ) : null}
      <GuardNotice guard={guard} fields={['note', 'withoutScorecardReason']} onReload={onReload} />
      {blocked ? <Text style={[careersStyles.caption, { marginBottom: space.sm }]}>{blocked}</Text> : null}
      {extraBlocked && chosen ? <Text style={[careersStyles.caption, { marginBottom: space.sm }]}>{extraBlocked}</Text> : null}
      <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        {onCancel ? <Button title="Cancel" variant="ghost" full={false} onPress={onCancel} /> : null}
        <Button title={chosen ? `Move to ${chosen.name}` : 'Choose a stage'} full={false} loading={guard.busy} disabled={!chosen || !!blocked || short || !!extraBlocked} onPress={submit} />
      </View>
    </View>
  );
}

/** The move form in a sheet (the board's "Move" menu). */
export function MoveSheet({ visible, onClose, title, restricted, ...form }: MoveFormProps & { visible: boolean; onClose: () => void; title: string; restricted?: boolean }) {
  const { height } = useLayout();
  return (
    <Sheet visible={visible} onClose={onClose} title={title} maxWidth={560}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView style={{ maxHeight: Math.max(320, Math.round(height * 0.72)) }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: space.lg }}>
          {restricted ? (
            <View style={{ gap: space.md }}>
              <Banner tone="warning" title="Processing is restricted" text="The candidate asked us to restrict the use of their data. Stage moves are paused until a privacy administrator lifts the restriction." />
              <Button title="Close" variant="ghost" onPress={onClose} />
            </View>
          ) : (
            <MoveForm key={form.appId} {...form} onCancel={onClose} />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Sheet>
  );
}

// ---------------- Conflict of interest ----------------

/**
 * A panel member says whether they have a conflict of interest before they see the candidate
 * (POST /hiring/interviews/:id/conflict). A declared conflict cannot be taken back by the person.
 */
export function ConflictQuestion({ interviewId, title, when, onAnswered, style }: {
  interviewId: string; title: string; when?: string; onAnswered: (answer: 'none' | 'declared') => void; style?: any;
}) {
  const [declaring, setDeclaring] = useState(false);
  const guard = useGuarded();
  const answer = (conflict: 'none' | 'declared', note?: string) => guard.run(async () => {
    await Hiring.answerConflict(interviewId, { conflict, ...(note ? { note } : {}) });
    setDeclaring(false);
    onAnswered(conflict);
  });
  return (
    <Banner tone="warning" title={`Conflict of interest: ${title}`} style={[{ marginBottom: space.md }, style]}
      text="Before you see this candidate's details, say whether you have a conflict of interest, for example if you know them personally or have worked closely with them.">
      {when ? <Text style={[careersStyles.caption, { marginTop: 4 }]}>{when}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm }}>
        <Button title="I have no conflict" size="sm" full={false} loading={guard.busy && !declaring} onPress={() => answer('none')} accessibilityLabel={`I have no conflict of interest for ${title}`} />
        <Button title="I have a conflict" size="sm" variant="outline" full={false} onPress={() => { guard.reset(); setDeclaring(true); }} accessibilityLabel={`I have a conflict of interest for ${title}`} />
      </View>
      {guard.error && !declaring ? <Text style={[careersStyles.caption, { color: colors.danger, marginTop: space.sm }]} accessibilityLiveRegion="polite">{errorMessage(guard.error)}</Text> : null}
      <NoteDialog visible={declaring} title="Declare a conflict of interest" confirmLabel="Declare the conflict" destructive busy={guard.busy}
        message="The recruiter is told and you are taken off this interview. You cannot undo this yourself: ask the recruiter if it was a mistake."
        noteLabel="What is the conflict?" placeholder="For example: we worked together last year." error={guard.error ? errorMessage(guard.error) : null}
        onConfirm={(note) => answer('declared', note)} onCancel={() => setDeclaring(false)} />
    </Banner>
  );
}

// ---------------- People who can be assigned ----------------

export type MemberOption = { id: string; name: string; role: string; roleName: string };
/** Hiring roles the API accepts for each assignment (pipeline.js updateApplication, PANEL_ROLES). */
export const RECRUITER_ROLES = ['owner', 'recruiting_admin', 'recruiter', 'partner'];
export const MANAGER_ROLES = ['owner', 'recruiting_admin', 'recruiter', 'hiring_manager', 'partner'];
export const PANEL_ROLES = ['owner', 'recruiting_admin', 'recruiter', 'hiring_manager', 'interviewer', 'partner'];

/**
 * Active people who may be given this role's applications or panel seats. The whole team list needs
 * team.manage (GET /hiring/team); the role's own hiring team (GET /hiring/roles/:id) is added when
 * the person may view roles. The signed-in person is always included.
 */
export async function loadMembers(staff: StaffMe, roleId: string): Promise<{ items: MemberOption[]; source: 'team' | 'role' | 'self' }> {
  const out = new Map<string, MemberOption>();
  const nameOfRole = (key: string) => staff.roles.find((r) => r.key === key)?.name || key;
  let source: 'team' | 'role' | 'self' = 'self';
  let failure: unknown = null;
  if (staff.permissions.includes('team.manage')) {
    try {
      const list = await Hiring.team({ status: 'active', pageSize: 100 });
      for (const m of list.items) if (m.status === 'active') out.set(m.id, { id: m.id, name: m.name, role: m.role, roleName: m.roleName || nameOfRole(m.role) });
      source = 'team';
    } catch (e) { failure = e; }
  }
  if (staff.permissions.includes('roles.view') && roleId) {
    try {
      const role = await Hiring.role(roleId);
      for (const seat of (role.hiringTeam || []) as (TeamSeat & { status?: string })[]) {
        if (out.has(seat.memberId) || (seat.status && seat.status !== 'active')) continue;
        out.set(seat.memberId, { id: seat.memberId, name: seat.name || 'Team member', role: seat.role || '', roleName: seat.roleName || nameOfRole(seat.role || '') });
      }
      if (source === 'self') source = 'role';
    } catch (e) { failure = failure || e; }
  }
  if (!out.size && failure) throw failure;
  const a = staff.actor;
  if (!out.has(a.id)) out.set(a.id, { id: a.id, name: a.name, role: a.role, roleName: a.roleName });
  return { items: [...out.values()].sort((x, y) => x.name.localeCompare(y.name)), source };
}

/** loadMembers once `enabled` is true. */
export function useMembers(staff: StaffMe | null | undefined, roleId: string, enabled: boolean) {
  const [state, setState] = useState<{ items: MemberOption[]; source: 'team' | 'role' | 'self' | ''; loading: boolean; error: string | null }>({ items: [], source: '', loading: false, error: null });
  const key = staff && enabled && roleId ? `${staff.actor.id}:${roleId}` : '';
  useEffect(() => {
    if (!key || !staff) return undefined;
    let live = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    loadMembers(staff, roleId)
      .then((r) => { if (live) setState({ items: r.items, source: r.source, loading: false, error: null }); })
      .catch((e) => { if (live) setState({ items: [], source: '', loading: false, error: errorMessage(e) }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state;
}

const styles = StyleSheet.create({
  flag: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  flagText: { fontFamily: fonts.semibold, fontSize: 11.5 },
  choice: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: space.md, borderRadius: radius.input, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, minHeight: 48 },
  choiceOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  choiceHover: { borderColor: colors.primaryLine },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  choiceLabel: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  choiceDesc: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.textSoft, marginTop: 2 },
});
