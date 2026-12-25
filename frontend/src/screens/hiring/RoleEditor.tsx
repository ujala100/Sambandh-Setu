import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, usePreventRemove, useRoute } from '@react-navigation/native';
import { colors, fonts, radius, space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { useLoad } from '../../hooks/useAsync';
import { ApiError, Hiring, errorMessage } from '../../careers/api';
import { useStaff } from '../../careers/CareersContext';
import { COMPENSATION_MESSAGE, formatDate, formatLocations, formatRange, nameOf, seatsText, timeAgo } from '../../careers/format';
import type { AuditEntry, HiringPermission, Partner, RoleAction, StaffMe, StaffMeta, StaffRole, TeamMember } from '../../careers/types';
import {
  Banner, BulletList, ConsoleLayout, EmptyState, ErrorState, KeyValueList, MetaLine, NoteDialog, Pager, Panel, PayText, Select, SkeletonList, StatusPill, Timeline,
  fieldError, isCode,
} from '../../careers/ui';
import { Button, CheckRow, ConfirmDialog, IconButton, Sheet, TextField, useToast } from '../../ui';
import type { IconName } from '../../ui';

/**
 * ConsoleRole (/careers/console/roles/:id/:section?). id 'new' starts a draft (optionally from a template);
 * any other id opens the role editor. Sections are tabs on wide screens and a list on phones. Every save
 * goes to the API, which checks permissions, the role's status (editLevel) and the version again.
 */

type Can = (p: HiringPermission) => boolean;
type SectionKey = 'basics' | 'locations' | 'description' | 'compensation' | 'process' | 'team' | 'translations' | 'readiness' | 'preview' | 'activity';
const SECTIONS: { key: SectionKey; label: string; icon: IconName; perm?: HiringPermission }[] = [
  { key: 'basics', label: 'Basics', icon: 'document-text-outline' },
  { key: 'locations', label: 'Locations', icon: 'location-outline' },
  { key: 'description', label: 'Description', icon: 'reader-outline' },
  { key: 'compensation', label: 'Compensation', icon: 'cash-outline' },
  { key: 'process', label: 'Process', icon: 'git-network-outline' },
  { key: 'team', label: 'Team', icon: 'people-outline' },
  { key: 'translations', label: 'Translations', icon: 'language-outline' },
  { key: 'readiness', label: 'Readiness', icon: 'checkmark-done-outline' },
  { key: 'preview', label: 'Preview', icon: 'eye-outline' },
  { key: 'activity', label: 'Activity', icon: 'time-outline', perm: 'audit.view' },
];

type DraftKey = 'basics' | 'locations' | 'description' | 'pay' | 'stages' | 'questions' | 'criteria' | 'team';
const DRAFT_KEYS: DraftKey[] = ['basics', 'locations', 'description', 'pay', 'stages', 'questions', 'criteria', 'team'];
const DRAFT_SECTION: Record<DraftKey, SectionKey> = {
  basics: 'basics', locations: 'locations', description: 'description', pay: 'compensation', stages: 'process', questions: 'process', criteria: 'process', team: 'team',
};
const DRAFT_NAMES: Record<DraftKey, string> = {
  basics: 'Basics', locations: 'Locations', description: 'Description', pay: 'Compensation', stages: 'Hiring stages', questions: 'Application questions',
  criteria: 'Scorecard criteria', team: 'Hiring team',
};
/** Readiness field (roles.js FIELD_LABELS keys) to the section where it is filled in. */
const FIELD_SECTION: Record<string, SectionKey> = {
  title: 'basics', family: 'basics', team: 'basics', level: 'basics', employmentType: 'basics', workMode: 'basics', reportsTo: 'basics', deadline: 'basics',
  owner: 'basics', contact: 'basics', duration: 'basics', hours: 'basics', startTiming: 'basics', partner: 'basics', locations: 'locations', summary: 'description',
  responsibilities: 'description', requirements: 'description', outcomes: 'description', preferred: 'description', benefits: 'description', skills: 'description',
  pay: 'compensation', stages: 'process', criteria: 'process',
};
/** Where a readiness blocker or warning (plain sentences from roles.js readiness) is fixed. */
const MESSAGE_SECTION: [RegExp, SectionKey][] = [
  [/^(Outcomes|Preferred qualifications|Benefits)\b|square brackets|Benefits are not confirmed/i, 'description'],
  [/^(Reporting line|Expected hours|Start timing)\b|deadline|hiring partner/i, 'basics'],
  [/^Scorecard criteria\b/i, 'process'],
  [/\bpay\b|compensation/i, 'compensation'],
];
const STATUS_NAMES: Record<string, string> = {
  requested: 'Requested', declined: 'Request declined', draft: 'Draft', in_review: 'Waiting for approval', approved: 'Approved',
  open: 'Open', paused: 'Paused', closed: 'Closed', archived: 'Archived',
};
const PRIMARY_ACTIONS = ['publish', 'approve', 'submit', 'resume', 'approve_request'];
const ACTION_ICONS: Record<string, IconName> = {
  decline_request: 'close-circle-outline', send_back: 'arrow-undo-outline', pause: 'pause-circle-outline', close: 'stop-circle-outline',
  to_draft: 'create-outline', archive: 'archive-outline', publish: 'rocket-outline', approve: 'checkmark-done-outline', submit: 'send-outline',
  resume: 'play-circle-outline', approve_request: 'checkmark-circle-outline',
};
/** Status changes that need a reason (roles.js TRANSITIONS note: true): what happens, in plain words. */
const NOTE_TEXT: Record<string, { title: string; message: string; confirm: string; label: string; destructive?: boolean }> = {
  decline_request: { title: 'Decline this request?', message: 'The person who asked for the role is told, with your reason.', confirm: 'Decline request', label: 'Reason', destructive: true },
  send_back: { title: 'Send back to draft?', message: 'The role goes back to draft so it can be changed, and it needs approval again before it can be published. The owner is told, with your reason.', confirm: 'Send back', label: 'What needs to change' },
  pause: { title: 'Pause this role?', message: 'The public page stays up, marked as paused, and nobody can apply until the role is resumed.', confirm: 'Pause role', label: 'Reason' },
  close: { title: 'Close this role?', message: 'The public page stays up, marked as closed, and nobody can apply. Applications already received stay in the pipeline.', confirm: 'Close role', label: 'Reason', destructive: true },
};
const CONFIRM_TEXT: Record<string, { title: string; message: string; confirm: string; destructive?: boolean }> = {
  publish: { title: 'Publish this role?', message: 'It appears on the public careers site straight away, and candidates can apply.', confirm: 'Publish' },
  resume: { title: 'Resume this role?', message: 'Candidates can apply again on the public page.', confirm: 'Resume' },
  archive: { title: 'Archive this role?', message: 'Archived roles have no public page and are hidden from the role list unless you filter for them.', confirm: 'Archive', destructive: true },
  to_draft: { title: 'Move back to draft?', message: 'The role is no longer shown on the public site. It needs approval again before it can be published.', confirm: 'Move to draft' },
};
const DONE: Record<string, string> = {
  approve_request: 'Request approved. The role is now a draft.', decline_request: 'Request declined', submit: 'Submitted for approval', send_back: 'Sent back to draft',
  approve: 'Role approved', publish: 'Role published', pause: 'Role paused', resume: 'Role resumed', close: 'Role closed', to_draft: 'Moved back to draft', archive: 'Role archived',
};
const QUESTION_TYPE_NAMES: Record<string, string> = {
  short_text: 'Short answer', long_text: 'Long answer', yes_no: 'Yes or no', single_choice: 'Choose one option', number: 'Number', url: 'Link',
};
const DUTIES = [
  { key: 'recruiter', label: 'Recruiters', one: 'a recruiter' },
  { key: 'hiring_manager', label: 'Hiring managers', one: 'a hiring manager' },
  { key: 'interviewer', label: 'Interviewers', one: 'an interviewer' },
];
/** Which hiring roles can take each duty (roles.js DUTY_ROLES). */
const DUTY_ROLES: Record<string, string[]> = {
  recruiter: ['owner', 'recruiting_admin', 'recruiter', 'partner'],
  hiring_manager: ['owner', 'recruiting_admin', 'recruiter', 'hiring_manager', 'partner'],
  interviewer: ['owner', 'recruiting_admin', 'recruiter', 'hiring_manager', 'interviewer', 'partner'],
};
const OWNER_ROLES = ['owner', 'recruiting_admin', 'recruiter', 'hiring_manager', 'partner'];
/** Columns named in a role.edit audit entry (roles.js COLUMNS). */
const COLUMN_LABELS: Record<string, string> = {
  external_id: 'External ID', title: 'Job title', family_key: 'Department', team_id: 'Team', level: 'Level', employment_type: 'Employment type', work_mode: 'Remote policy',
  region: 'Region', language: 'Main language', summary: 'Summary', responsibilities: 'Responsibilities', outcomes: 'Outcomes', requirements: 'Essential qualifications',
  preferred: 'Preferred qualifications', skills: 'Skills', benefits: 'Benefits', benefits_confirmed: 'Benefits confirmed', reports_to: 'Reports to', eligibility: 'Who can apply',
  duration: 'Contract duration', hours: 'Expected hours', start_timing: 'Start timing', openings: 'Openings', cv_required: 'CV required', contact_email: 'Hiring contact',
  deadline: 'Application deadline', partner_id: 'Hiring partner', owner_id: 'Role owner', request_reason: 'Reason for the request', locations: 'Locations',
};
const ACTION_NAMES: Record<string, string> = {
  'role.create': 'Created the role', 'role.request': 'Requested the role', 'role.duplicate': 'Created as a copy', 'role.edit': 'Edited the role',
  'role.stages': 'Changed the hiring stages', 'role.questions': 'Changed the application questions', 'role.criteria': 'Changed the scorecard criteria',
  'role.team': 'Changed the hiring team', 'role.translation': 'Saved a translation', 'role.translation_remove': 'Removed a translation',
  'role.approve_request': 'Approved the request', 'role.decline_request': 'Declined the request', 'role.submit': 'Submitted for approval', 'role.send_back': 'Sent back to draft',
  'role.approve': 'Approved the role', 'role.publish': 'Published the role', 'role.pause': 'Paused the role', 'role.resume': 'Resumed the role', 'role.close': 'Closed the role',
  'role.to_draft': 'Moved back to draft', 'role.archive': 'Archived the role', 'role.expire': 'Closed at its deadline', 'role.delete': 'Deleted the draft',
  'pay.edit': 'Changed the pay', 'pay.approve': 'Approved the pay', 'roles.bulk': 'Changed several roles', 'roles.import': 'Imported roles',
};

// ---------------- Drafts ----------------

type Basics = {
  title: string; family: string; teamId: string; level: string; employmentType: string; workMode: string; region: string; language: string; reportsTo: string;
  duration: string; hours: string; startTiming: string; openings: string; deadline: string; contactEmail: string; cvRequired: boolean; externalId: string;
  ownerId: string; partnerId: string; requestReason: string;
};
type Place = { country: string; region: string; city: string; timezone: string; details: string };
type Description = {
  summary: string; responsibilities: string; outcomes: string; requirements: string; preferred: string; skills: string; benefits: string; benefitsConfirmed: boolean; eligibility: string;
};
type PayRow = { key: string; country: string; kind: string; currency: string; min: string; max: string; period: string; note: string; isPublic: boolean; status: string };
type StageRow = { key: string; id: string; kind: string; name: string; candidateLabel: string; targetDays: string; needsScorecard: boolean };
type QuestionRow = { key: string; id: string; prompt: string; help: string; type: string; options: string; required: boolean };
type CriterionRow = { key: string; id: string; name: string; description: string };
type Seat = { memberId: string; duty: string; name: string; role: string; status: string };
type Drafts = {
  basics: Basics; locations: Place[]; description: Description; pay: PayRow[]; stages: StageRow[]; questions: QuestionRow[]; criteria: CriterionRow[]; team: Seat[];
};
const LIST_KEYS = ['responsibilities', 'outcomes', 'requirements', 'preferred', 'skills', 'benefits'] as const;

let seq = 0;
const newKey = () => `new-${++seq}`;
const cleanList = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
const toInt = (s: string) => {
  const c = s.replace(/[\s,]/g, '');
  return /^\d+$/.test(c) ? Number(c) : NaN;
};
const number = (n: number) => new Intl.NumberFormat('en-GB').format(n);
const plural = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;
const textOf = (x: unknown) => (typeof x === 'string' ? x : x && typeof x === 'object' && 'message' in x ? String((x as { message: unknown }).message) : '');
const withCurrent = (options: { value: string; label: string }[], value: string, label: string) =>
  (value && !options.some((o) => o.value === value) ? [...options, { value, label }] : options);
const opts = (list?: { key: string; name: string }[]) => (list || []).map((x) => ({ value: x.key, label: x.name }));

const fromRole = (r: StaffRole): Drafts => ({
  basics: {
    title: r.title || '', family: r.family?.key || '', teamId: r.team?.id || '', level: r.level || '', employmentType: r.employmentType || '', workMode: r.workMode || '',
    region: r.region || '', language: r.language || 'en', reportsTo: r.reportsTo || '', duration: r.duration || '', hours: r.hours || '', startTiming: r.startTiming || '',
    openings: String(r.openings ?? 1), deadline: r.deadline || '', contactEmail: r.contactEmail || '', cvRequired: !!r.cvRequired, externalId: r.externalId || '',
    ownerId: r.owner?.id || '', partnerId: r.partner?.id || '', requestReason: r.requestReason || '',
  },
  locations: (r.locations || []).map((l) => ({ country: l.country, region: l.region || '', city: l.city || '', timezone: l.timezone || '', details: l.details || '' })),
  description: {
    summary: r.summary || '', responsibilities: (r.responsibilities || []).join('\n'), outcomes: (r.outcomes || []).join('\n'), requirements: (r.requirements || []).join('\n'),
    preferred: (r.preferred || []).join('\n'), skills: (r.skills || []).join('\n'), benefits: (r.benefits || []).join('\n'), benefitsConfirmed: !!r.benefitsConfirmed,
    eligibility: r.eligibility || '',
  },
  pay: (r.pay || []).map((p, i) => ({
    key: p.id || `pay-${i}`, country: p.country || '', kind: p.kind || '', currency: p.currency || '', min: p.min == null ? '' : String(p.min), max: p.max == null ? '' : String(p.max),
    period: p.period || '', note: p.note || '', isPublic: p.isPublic !== false, status: p.status || '',
  })),
  stages: (r.stages || []).map((s) => ({
    key: s.id, id: s.id, kind: s.kind, name: s.name, candidateLabel: s.candidateLabel || '', targetDays: s.targetDays == null ? '' : String(s.targetDays), needsScorecard: !!s.needsScorecard,
  })),
  questions: (r.questions || []).map((q) => ({ key: q.id, id: q.id, prompt: q.prompt, help: q.help || '', type: q.type, options: (q.options || []).join('\n'), required: !!q.required })),
  criteria: (r.criteria || []).map((c) => ({ key: c.id, id: c.id, name: c.name, description: c.description || '' })),
  team: (r.hiringTeam || []).map((t) => ({ memberId: t.memberId, duty: t.duty, name: t.name || '', role: t.role || '', status: String((t as { status?: unknown }).status || '') })),
});

/** What counts as a change: trimmed text, lists without blank lines, the team as a set. */
const norm = (k: DraftKey, v: unknown): unknown => {
  if (k === 'basics') return Object.fromEntries(Object.entries(v as Basics).map(([f, x]) => [f, typeof x === 'string' ? x.trim() : x]));
  if (k === 'description') {
    const d = v as Description;
    return { summary: d.summary.trim(), eligibility: d.eligibility.trim(), benefitsConfirmed: d.benefitsConfirmed, ...Object.fromEntries(LIST_KEYS.map((l) => [l, cleanList(d[l])])) };
  }
  if (k === 'team') return (v as Seat[]).map((s) => `${s.memberId}:${s.duty}`).sort();
  if (k === 'pay') return (v as PayRow[]).map(({ key, status, ...rest }) => rest);
  if (k === 'stages' || k === 'questions' || k === 'criteria') return (v as { key: string }[]).map(({ key, ...rest }) => rest);
  return v;
};
const same = (k: DraftKey, a: unknown, b: unknown) => JSON.stringify(norm(k, a)) === JSON.stringify(norm(k, b));

/** Only the fields that changed, as updateRole reads them. */
const basicsBody = (b: Basics, o: Basics) => {
  const body: Record<string, unknown> = {};
  const changed = (k: keyof Basics) => String(b[k]).trim() !== String(o[k]).trim();
  for (const k of ['title', 'reportsTo', 'duration', 'hours', 'startTiming', 'contactEmail', 'externalId', 'requestReason'] as const) if (changed(k)) body[k] = String(b[k]).trim();
  for (const k of ['family', 'level', 'employmentType', 'workMode', 'region', 'language'] as const) if (b[k] !== o[k]) body[k] = b[k];
  if (b.teamId !== o.teamId) body.teamId = b.teamId || null;
  if (changed('openings')) body.openings = /^\d+$/.test(b.openings.trim()) ? Number(b.openings.trim()) : b.openings.trim();
  if (changed('deadline')) body.deadline = b.deadline.trim() || null;
  if (b.cvRequired !== o.cvRequired) body.cvRequired = b.cvRequired;
  if (b.ownerId && b.ownerId !== o.ownerId) body.ownerId = b.ownerId;
  if (b.partnerId !== o.partnerId) body.partnerId = b.partnerId || null;
  return body;
};

type Ctx = {
  role: StaffRole; meta: StaffMeta | null; drafts: Drafts; base: Drafts; can: Can; editAll: boolean; limited: boolean;
  members: TeamMember[] | null; partners: Partner[] | null; roleNames: Record<string, string>;
  update: <K extends DraftKey>(key: K, fn: (v: Drafts[K]) => Drafts[K]) => void;
  discard: (key: DraftKey) => void;
  busy: string; errors: Record<string, unknown>;
  save: (key: string, fn: () => Promise<StaffRole>, force: DraftKey[], done?: string) => Promise<boolean>;
  fail: (key: string, message: string) => void;
  apply: (r: StaffRole) => void;
  reload: (force?: DraftKey[]) => void;
  go: (s: SectionKey | null) => void;
  dirtyKeys: DraftKey[]; revision: number;
};

// ---------------- Screen ----------------

export function ConsoleRole() {
  const route = useRoute<any>();
  const id = String(route.params?.id || '');
  const section = typeof route.params?.section === 'string' ? route.params.section : '';
  const template = typeof route.params?.template === 'string' ? route.params.template : '';
  if (id === 'new') return <NewRole template={template} />;
  return <EditRole key={id} id={id} section={section} />;
}

// ---------------- New role ----------------

function NewRole({ template }: { template: string }) {
  return (
    <ConsoleLayout section="roles" title="New role" subtitle="Start a draft. Nothing is public until the role is approved and published." back={{ screen: 'ConsoleRoles', label: 'All roles' }}>
      {(staff) => <NewRoleForm staff={staff} template={template} />}
    </ConsoleLayout>
  );
}

function NewRoleForm({ staff, template }: { staff: StaffMe; template: string }) {
  const nav = useNavigation<any>();
  const toast = useToast();
  const allowed = staff.permissions.includes('roles.edit');
  const meta = useLoad(() => Hiring.meta(), [], { onFocus: false });
  const templates = useLoad(() => (allowed && template ? Hiring.templates() : Promise.resolve(null)), [allowed, template], { onFocus: false });
  const tpl = templates.data?.items.find((t) => t.id === template) || null;
  const [title, setTitle] = useState('');
  const [family, setFamily] = useState('');
  const [level, setLevel] = useState('');
  const [type, setType] = useState('');
  const [mode, setMode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (!tpl) return;
    setTitle((v) => v || tpl.name);
    setFamily((v) => v || tpl.family.key);
    setLevel((v) => v || tpl.level);
    setType((v) => v || tpl.employmentType);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tpl?.id]);

  if (!allowed) {
    return (
      <EmptyState icon="lock-closed-outline" title="Your hiring role cannot create roles"
        text={staff.permissions.includes('roles.request') ? 'You can ask for one instead: use "Request a role" on the roles page.' : `You are signed in as ${staff.actor.roleName}.`}
        action="All roles" onAction={() => nav.navigate('ConsoleRoles')} />
    );
  }

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = { title: title.trim(), family };
      if (tpl) body.templateId = tpl.id;
      // Only what was chosen: an empty value would replace the template's own.
      if (level) body.level = level;
      if (type) body.employmentType = type;
      if (mode) body.workMode = mode;
      const role = await Hiring.createRole(body);
      toast.show('Draft created', 'success');
      nav.setParams({ id: role.id, section: 'basics', template: undefined });
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  const errs = { title: fieldError(error, 'title'), family: fieldError(error, 'family'), level: fieldError(error, 'level'), employmentType: fieldError(error, 'employmentType'), workMode: fieldError(error, 'workMode') };
  const m = meta.data;
  return (
    <View style={{ gap: space.lg, maxWidth: 720 }}>
      {template && templates.loading && !templates.data ? <SkeletonList rows={1} /> : null}
      {template && templates.data && !tpl ? <Banner tone="warning" title="That template was not found" text="You can still start from a blank role." /> : null}
      {templates.error ? <Banner tone="warning" title="Could not load the template" text={templates.error} action="Try again" onAction={templates.reload} /> : null}
      {tpl ? (
        <Banner tone="info" title={`From the template "${tpl.name}"`}
          text="It fills in the summary, responsibilities, qualifications, skills and scorecard criteria. You add the locations, pay, deadline, openings and any benefits. Replace any text in [square brackets] before you submit the role." />
      ) : null}
      <Panel>
        <TextField label="Job title" required value={title} onChangeText={setTitle} maxLength={120} placeholder="For example: Backend engineer" error={errs.title} />
        <Select label="Department" required value={family} options={opts(m?.families)} onChange={setFamily} placeholder="Choose a department" error={errs.family} />
        <Select label="Level" optional value={level} options={opts(m?.levels)} onChange={setLevel} placeholder="Choose later" error={errs.level} />
        <Select label="Employment type" optional value={type} options={opts(m?.employmentTypes)} onChange={setType} placeholder="Choose later" error={errs.employmentType} />
        <Select label="Remote policy" optional value={mode} options={opts(m?.workModes)} onChange={setMode} placeholder="Choose later" error={errs.workMode} />
        {meta.error ? <Banner tone="warning" text={meta.error} action="Try again" onAction={meta.reload} style={{ marginBottom: space.md }} /> : null}
        {error && !Object.values(errs).some(Boolean) ? <Banner tone="error" text={errorMessage(error)} style={{ marginBottom: space.md }} /> : null}
        <Button title="Create draft" onPress={create} loading={busy} disabled={title.trim().length < 3 || !family} full={false} />
      </Panel>
      <Text style={styles.caption}>A draft is visible only in the hiring console. When it is complete, submit it for approval. Once approved, it can be published.</Text>
    </View>
  );
}

// ---------------- Role editor ----------------

function EditRole({ id, section }: { id: string; section: string }) {
  const nav = useNavigation<any>();
  const { staff } = useStaff();
  const { tablet } = useLayout();
  const toast = useToast();
  const ready = !!staff;
  const can = useCallback((p: HiringPermission) => !!staff?.permissions.includes(p), [staff]);
  const meta = useLoad(() => (ready ? Hiring.meta() : Promise.resolve(null)), [ready], { onFocus: false });
  const members = useLoad(() => (ready && can('team.manage') ? Hiring.team({ status: 'active,invited', pageSize: 100 }) : Promise.resolve(null)), [ready], { onFocus: false });
  const partners = useLoad(() => (ready && can('partners.manage') ? Hiring.partners({}) : Promise.resolve(null)), [ready], { onFocus: false });

  const [role, setRole] = useState<StaffRole | null>(null);
  const [drafts, setDrafts] = useState<Drafts | null>(null);
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const roleRef = useRef<StaffRole | null>(null);

  /** Takes a fresh role from the API. Sections without unsaved edits (or in `force`) follow it; edited ones are kept. */
  const apply = useCallback((next: StaffRole, force: DraftKey[] = []) => {
    const prev = roleRef.current ? fromRole(roleRef.current) : null;
    const fresh = fromRole(next);
    roleRef.current = next;
    setRole(next);
    setRevision((n) => n + 1);
    setDrafts((cur) => {
      if (!cur || !prev) return fresh;
      const out = { ...cur };
      for (const k of DRAFT_KEYS) if (force.includes(k) || same(k, cur[k], prev[k])) (out as Record<DraftKey, unknown>)[k] = fresh[k];
      return out;
    });
  }, []);

  const load = useCallback(async (force: DraftKey[] = []) => {
    try {
      apply(await Hiring.role(id), force);
      setLoadError(null);
    } catch (e) { setLoadError(e); } finally { setLoading(false); }
  }, [id, apply]);
  useEffect(() => { if (ready) load(); }, [ready, load]);
  const loadRef = useRef(load);
  loadRef.current = load;
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const seen = useRef(false);
  useFocusEffect(useCallback(() => {
    if (!seen.current) { seen.current = true; return; }
    if (readyRef.current) loadRef.current();
  }, []));

  const base = useMemo(() => (role ? fromRole(role) : null), [role]);
  const dirtyKeys = useMemo(() => (drafts && base ? DRAFT_KEYS.filter((k) => !same(k, drafts[k], base[k])) : []), [drafts, base]);
  const dirty = dirtyKeys.length > 0;

  // Unsaved changes: ask before leaving the page, and before closing the browser tab.
  const [leaving, setLeaving] = useState<any>(null);
  const [gone, setGone] = useState(false);
  usePreventRemove(dirty && !gone, ({ data }) => setLeaving(data.action));
  useEffect(() => { if (gone) nav.navigate('ConsoleRoles'); }, [gone, nav]);
  useEffect(() => {
    const w: any = Platform.OS === 'web' ? (globalThis as any).window : null;
    if (!w || !dirty) return undefined;
    const warn = (e: any) => { e.preventDefault(); e.returnValue = ''; };
    w.addEventListener('beforeunload', warn);
    return () => w.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const [busy, setBusy] = useState('');
  const [errors, setErrors] = useState<Record<string, unknown>>({});
  const save = useCallback(async (key: string, fn: () => Promise<StaffRole>, force: DraftKey[], done = 'Saved') => {
    setBusy(key);
    setErrors((x) => ({ ...x, [key]: null }));
    try {
      apply(await fn(), force);
      toast.show(done, 'success');
      return true;
    } catch (e) {
      setErrors((x) => ({ ...x, [key]: e }));
      return false;
    } finally { setBusy(''); }
  }, [apply, toast]);

  // Status changes
  type Pending = { action: RoleAction; step: 'dirty' | 'note' | 'confirm' | 'duplicate'; note?: string; message?: string };
  const [pending, setPending] = useState<Pending | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [more, setMore] = useState(false);
  const [dupConfirm, setDupConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  const runTransition = async (a: RoleAction, note = '', confirmDuplicate = false) => {
    setBusy('action');
    setActionError(null);
    setNoteError(null);
    try {
      const body: { action: string; note?: string; confirmDuplicate?: boolean } = { action: a.key };
      if (note) body.note = note;
      if (confirmDuplicate) body.confirmDuplicate = true;
      apply(await Hiring.transition(id, body));
      setPending(null);
      toast.show(DONE[a.key] || `${a.label}: done`, 'success');
    } catch (e) {
      if (isCode(e, 'POSSIBLE_DUPLICATE')) setPending({ action: a, step: 'duplicate', note, message: errorMessage(e) });
      else if (a.needsNote && fieldError(e, 'note')) setNoteError(fieldError(e, 'note') || errorMessage(e));
      else {
        setPending(null);
        setActionError(e);
        if (isCode(e, 'ROLE_NOT_READY', 'WRONG_STATUS')) load();
      }
    } finally { setBusy(''); }
  };
  const proceed = (a: RoleAction) => {
    if (a.needsNote) setPending({ action: a, step: 'note' });
    else if (CONFIRM_TEXT[a.key]) setPending({ action: a, step: 'confirm' });
    else { setPending(null); runTransition(a); }
  };
  const startAction = (a: RoleAction) => {
    setActionError(null);
    if (dirty) setPending({ action: a, step: 'dirty' });
    else proceed(a);
  };
  const duplicate = async () => {
    setBusy('duplicate');
    try {
      const copy = await Hiring.duplicateRole(id);
      setDupConfirm(false);
      toast.show('Copy created as a draft', 'success');
      nav.push('ConsoleRole', { id: copy.id });
    } catch (e) { setDupConfirm(false); setActionError(e); } finally { setBusy(''); }
  };
  const remove = async () => {
    setBusy('delete');
    try {
      await Hiring.deleteRole(id);
      setDeleteConfirm(false);
      toast.show('Draft deleted', 'success');
      setGone(true);
    } catch (e) { setDeleteConfirm(false); setActionError(e); } finally { setBusy(''); }
  };

  const go = (key: SectionKey | null) => nav.setParams({ section: key || undefined });
  const sections = SECTIONS.filter((s) => !s.perm || can(s.perm));
  const current: SectionKey | null = sections.find((s) => s.key === section)?.key || (tablet ? 'basics' : null);
  const editLevel = String(role?.editLevel || '');
  const editAll = editLevel === 'all';
  const limited = editLevel === 'limited' || editLevel === 'live';
  const roleNames = useMemo(() => Object.fromEntries((staff?.roles || []).map((r) => [r.key, r.name])), [staff]);
  const statusNames = meta.data?.roleStatuses || STATUS_NAMES;

  const ctx: Ctx | null = role && drafts && base ? {
    role, meta: meta.data, drafts, base, can, editAll, limited, members: members.data?.items || null, partners: partners.data?.items || null, roleNames,
    update: (key, fn) => setDrafts((d) => (d ? ({ ...d, [key]: fn(d[key]) } as Drafts) : d)),
    discard: (key) => setDrafts((d) => (d && base ? ({ ...d, [key]: base[key] } as Drafts) : d)),
    busy, errors, save,
    fail: (key, message) => setErrors((x) => ({ ...x, [key]: new Error(message) })),
    apply: (r) => apply(r),
    reload: (force = []) => { setErrors({}); load(force); },
    go, dirtyKeys, revision,
  } : null;

  const primary = role ? role.actions.filter((a) => PRIMARY_ACTIONS.includes(a.key)) : [];
  const secondary = role ? role.actions.filter((a) => !PRIMARY_ACTIONS.includes(a.key)) : [];
  const partnerOk = !role?.partner || (role.partner as { status?: string }).status === 'approved';
  const publicPage = !!role && ['open', 'paused', 'closed'].includes(role.status) && !!role.publishedAt && !role.moderationHold && partnerOk;
  const canDelete = !!role && can('roles.edit') && ['draft', 'requested', 'declined'].includes(role.status) && role.applications.total === 0;
  const extras: { key: string; label: string; text: string; icon: IconName; danger?: boolean; onPress: () => void }[] = [];
  if (role && can('roles.edit')) {
    extras.push({ key: 'duplicate', label: 'Duplicate this role', text: 'Creates a new draft with the same details.', icon: 'copy-outline', onPress: () => {
      setMore(false);
      if (dirty) setActionError(new Error('Save or discard your changes before duplicating, so the copy has what you expect.'));
      else setDupConfirm(true);
    } });
  }
  if (role && can('applications.view')) extras.push({ key: 'pipeline', label: 'Open the pipeline', text: 'Applications for this role, by stage.', icon: 'git-branch-outline', onPress: () => { setMore(false); nav.navigate('ConsoleBoard', { roleId: id }); } });
  if (role && publicPage) extras.push({ key: 'public', label: 'View the public page', text: 'As candidates see it.', icon: 'open-outline', onPress: () => { setMore(false); nav.navigate('CareersRole', { slug: role.slug }); } });
  if (canDelete) extras.push({ key: 'delete', label: 'Delete this draft', text: 'Removes it for good. Roles with applications are archived instead.', icon: 'trash-outline', danger: true, onPress: () => { setMore(false); setDeleteConfirm(true); } });

  const headerActions = role ? (
    <>
      {primary.map((a) => (
        <Button key={a.key} title={a.label} icon={ACTION_ICONS[a.key]} size="sm" full={false} onPress={() => startAction(a)} loading={busy === 'action' && pending === null} />
      ))}
      {secondary.length || extras.length ? <Button title="More actions" icon="ellipsis-horizontal" variant="outline" size="sm" full={false} onPress={() => setMore(true)} /> : null}
    </>
  ) : null;

  let body: React.ReactNode;
  if (!ctx || !role) {
    const notFound = loadError instanceof ApiError && loadError.status === 404;
    const refused = loadError instanceof ApiError && loadError.status === 403;
    body = loading || (!loadError && !role) ? <Panel><SkeletonList rows={5} /></Panel> : notFound ? (
      <EmptyState icon="search-outline" title="Role not found" text="It may have been deleted, or it is outside the roles your hiring role can see." action="All roles" onAction={() => nav.navigate('ConsoleRoles')} />
    ) : refused ? (
      <EmptyState icon="lock-closed-outline" title="You cannot open this role" text={errorMessage(loadError)} action="All roles" onAction={() => nav.navigate('ConsoleRoles')} />
    ) : (
      <Panel><ErrorState message={errorMessage(loadError)} onRetry={() => { setLoading(true); load(); }} /></Panel>
    );
  } else {
    const sectionBody = current ? <SectionBody section={current} ctx={ctx} /> : null;
    body = (
      <View style={{ gap: space.lg }}>
        <StatusStrip role={role} statusNames={statusNames} />
        {actionError ? (
          <ActionError error={actionError} onReadiness={() => { setActionError(null); go('readiness'); }} onReload={() => { setActionError(null); load(); }} onDismiss={() => setActionError(null)} />
        ) : null}
        {!editAll ? <LockBanner role={role} limited={limited} canTeam={can('roles.edit')} /> : null}
        {tablet ? <SectionTabs sections={sections} current={current} ctx={ctx} /> : null}
        {current ? (
          <View style={{ gap: space.md }}>
            {!tablet ? (
              <Pressable onPress={() => go(null)} accessibilityRole="link" style={styles.backLink}>
                <Ionicons name="arrow-back" size={16} color={colors.primaryText} />
                <Text style={styles.link}>All sections</Text>
              </Pressable>
            ) : null}
            <Text style={styles.sectionTitle} accessibilityRole="header">{SECTIONS.find((s) => s.key === current)?.label}</Text>
            {sectionBody}
          </View>
        ) : <SectionList sections={sections} ctx={ctx} />}
      </View>
    );
  }

  const noteText = pending ? NOTE_TEXT[pending.action.key] : undefined;
  const confirmText = pending ? CONFIRM_TEXT[pending.action.key] : undefined;
  return (
    <ConsoleLayout section="roles" title={role?.title || 'Role'} subtitle={role ? [role.ref, role.family?.name, role.team?.name].filter(Boolean).join(' · ') : undefined}
      back={{ screen: 'ConsoleRoles', label: 'All roles' }} actions={headerActions}>
      {() => (
        <>
          {body}
          <Sheet visible={more} onClose={() => setMore(false)} title="More actions" maxWidth={480}>
            <ScrollView style={{ maxHeight: 480 }}>
              {secondary.length ? <Text style={styles.groupLabel}>Change the status</Text> : null}
              {secondary.map((a) => (
                <MoreRow key={a.key} icon={ACTION_ICONS[a.key] || 'swap-horizontal-outline'} label={a.label} danger={['close', 'decline_request', 'archive'].includes(a.key)}
                  text={`Moves the role to ${statusNames[a.to] || a.to}${a.needsNote ? '. Needs a reason.' : '.'}`} onPress={() => { setMore(false); startAction(a); }} />
              ))}
              {extras.length ? <Text style={[styles.groupLabel, { marginTop: space.md }]}>Other</Text> : null}
              {extras.map((x) => <MoreRow key={x.key} icon={x.icon} label={x.label} text={x.text} danger={x.danger} onPress={x.onPress} />)}
            </ScrollView>
          </Sheet>
          <ConfirmDialog visible={pending?.step === 'dirty'} title="Save your changes first?" destructive confirmLabel="Discard changes and continue" cancelLabel="Keep editing"
            message={`You have unsaved changes in ${dirtyKeys.map((k) => DRAFT_NAMES[k]).join(', ')}. "${pending?.action.label || ''}" uses the saved role. Keep editing to save them, or discard them and continue.`}
            onConfirm={() => { const a = pending?.action; if (base) setDrafts(base); if (a) proceed(a); }} onCancel={() => setPending(null)} />
          <NoteDialog visible={pending?.step === 'note'} title={noteText?.title || pending?.action.label || ''} message={noteText?.message} confirmLabel={noteText?.confirm || pending?.action.label || 'Confirm'}
            noteLabel={noteText?.label || 'Reason'} required minLength={5} destructive={noteText?.destructive} busy={busy === 'action'} error={noteError}
            placeholder="At least 5 characters" onConfirm={(note) => { if (pending) runTransition(pending.action, note); }} onCancel={() => { setPending(null); setNoteError(null); }} />
          <ConfirmDialog visible={pending?.step === 'confirm'} title={confirmText?.title || pending?.action.label || ''} message={confirmText?.message} confirmLabel={confirmText?.confirm || 'Confirm'}
            destructive={confirmText?.destructive} busy={busy === 'action'} onConfirm={() => { if (pending) runTransition(pending.action); }} onCancel={() => setPending(null)} />
          <ConfirmDialog visible={pending?.step === 'duplicate'} title="This may be a duplicate" confirmLabel="It is a separate opening" busy={busy === 'action'}
            message={`${pending?.message || ''} The Readiness section lists the other roles.`} onConfirm={() => { if (pending) runTransition(pending.action, pending.note || '', true); }} onCancel={() => setPending(null)} />
          <ConfirmDialog visible={dupConfirm} title="Duplicate this role?" confirmLabel="Create a copy" icon="copy-outline" busy={busy === 'duplicate'} onConfirm={duplicate} onCancel={() => setDupConfirm(false)}
            message="A new draft is created with the same details, locations, hiring stages, questions and scorecard criteria. The deadline, external ID, hiring team and translations are not copied. Pay is copied as a draft that needs approval again, and you become the owner." />
          <ConfirmDialog visible={deleteConfirm} title="Delete this draft?" confirmLabel="Delete draft" destructive busy={busy === 'delete'} onConfirm={remove} onCancel={() => setDeleteConfirm(false)}
            message="The draft is removed for good. This cannot be undone." />
          <ConfirmDialog visible={!!leaving} title="Leave without saving?" confirmLabel="Leave without saving" cancelLabel="Stay" destructive
            message={`You have unsaved changes in ${dirtyKeys.map((k) => DRAFT_NAMES[k]).join(', ')}. If you leave now, they are lost.`}
            onConfirm={() => { const a = leaving; setLeaving(null); if (a) nav.dispatch(a); }} onCancel={() => setLeaving(null)} />
        </>
      )}
    </ConsoleLayout>
  );
}

function SectionBody({ section, ctx }: { section: SectionKey; ctx: Ctx }) {
  switch (section) {
    case 'basics': return <BasicsSection ctx={ctx} />;
    case 'locations': return <LocationsSection ctx={ctx} />;
    case 'description': return <DescriptionSection ctx={ctx} />;
    case 'compensation': return <CompensationSection ctx={ctx} />;
    case 'process': return <ProcessSection ctx={ctx} />;
    case 'team': return <TeamSection ctx={ctx} />;
    case 'translations': return <TranslationsSection ctx={ctx} />;
    case 'readiness': return <ReadinessSection ctx={ctx} />;
    case 'preview': return <PreviewSection ctx={ctx} />;
    case 'activity': return <ActivitySection ctx={ctx} />;
    default: return null;
  }
}

// ---------------- Page pieces ----------------

function StatusStrip({ role, statusNames }: { role: StaffRole; statusNames: Record<string, string> }) {
  const facts = [
    role.owner ? `Owner: ${role.owner.name}` : 'No owner',
    role.partner ? `With ${role.partner.name}` : '',
    plural(role.applications.active, 'active application', 'active applications'),
    role.seats?.total ? seatsText(role.seats).replace(/\.$/, '') : '',
    role.seats?.waitlisted ? `${plural(role.seats.waitlisted, 'offer', 'offers')} waiting for a seat` : '',
    role.updatedAt ? `Updated ${timeAgo(role.updatedAt)}` : '',
  ].filter(Boolean);
  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.strip}>
        <StatusPill status={role.status} label={role.statusName || statusNames[role.status] || role.status} />
        <Text style={[styles.caption, { flex: 1, minWidth: 200 }]}>{facts.join(' · ')}</Text>
      </View>
      {role.statusNote ? <Text style={styles.meta}>Note with the last status change: {role.statusNote}</Text> : null}
      {role.status === 'requested' ? (
        <Banner tone="info" title="This is a role request" text={role.requestReason ? `Why it is needed: ${role.requestReason}` : 'A recruiting administrator can approve it into a draft, or decline it.'} />
      ) : null}
      {role.moderationHold ? (
        <Banner tone="warning" title="Held for review" text="A listing report is being reviewed. The public page is hidden until a listing moderator releases it." />
      ) : null}
    </View>
  );
}

function LockBanner({ role, limited, canTeam }: { role: StaffRole; limited: boolean; canTeam: boolean }) {
  const toDraft = role.actions.some((a) => a.key === 'to_draft');
  const text = limited
    ? 'This role is live. You can change its deadline, openings and hiring contact. For other changes, ask a recruiting administrator or move it back to draft.'
    : ['in_review', 'approved'].includes(role.status)
      ? 'This role has been submitted for approval, so it is locked. Ask an approver to send it back to draft if something needs to change.'
      : ['closed', 'archived'].includes(role.status)
        ? `This role is ${role.status === 'closed' ? 'closed' : 'archived'}.${toDraft ? ' Move it back to draft to edit it.' : ''}`
        : ['open', 'paused'].includes(role.status)
          ? 'This role is live and your hiring role cannot change its details.'
          : 'Your hiring role can see this role but not change its details.';
  return <Banner tone="info" title={limited ? 'Only some details can change' : 'Read only'} text={`${text}${canTeam ? ' You can still change the hiring team.' : ''}`} />;
}

function ActionError({ error, onReadiness, onReload, onDismiss }: { error: unknown; onReadiness: () => void; onReload: () => void; onDismiss: () => void }) {
  if (isCode(error, 'ROLE_NOT_READY')) return <Banner tone="warning" title="Not ready yet" text={errorMessage(error)} action="See what is missing" onAction={onReadiness} />;
  if (isCode(error, 'WRONG_STATUS')) return <Banner tone="warning" title="The status has changed" text={errorMessage(error)} action="Reload" onAction={onReload} />;
  return <Banner tone="error" title="That did not work" text={errorMessage(error)} action="Dismiss" onAction={onDismiss} />;
}

function MoreRow({ icon, label, text, danger, onPress }: { icon: IconName; label: string; text?: string; danger?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={text ? `${label}. ${text}` : label}
      style={({ hovered }: any) => [styles.moreRow, hovered && { backgroundColor: danger ? colors.dangerSoft : colors.primarySoft }]}>
      <Ionicons name={icon} size={20} color={danger ? colors.danger : colors.primaryText} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.moreTitle, danger && { color: colors.danger }]}>{label}</Text>
        {text ? <Text style={styles.caption}>{text}</Text> : null}
      </View>
    </Pressable>
  );
}

const missingFor = (ctx: Ctx, key: SectionKey) => {
  const r = ctx.role.readiness;
  const missing = ((r?.missing || []) as { field?: string }[]).filter((m) => m.field && FIELD_SECTION[m.field] === key).length;
  if (key === 'readiness') return (r?.missing || []).length + (r?.blockers || []).length;
  return missing;
};
const dirtyFor = (ctx: Ctx, key: SectionKey) => ctx.dirtyKeys.some((k) => DRAFT_SECTION[k] === key);

function SectionTabs({ sections, current, ctx }: { sections: typeof SECTIONS; current: SectionKey | null; ctx: Ctx }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {sections.map((s) => {
          const on = s.key === current;
          const d = dirtyFor(ctx, s.key);
          const n = missingFor(ctx, s.key);
          return (
            <Pressable key={s.key} onPress={() => ctx.go(s.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
              accessibilityLabel={`${s.label}${d ? ', unsaved changes' : ''}${n ? `, ${n} to fix` : ''}`}
              style={({ hovered }: any) => [styles.tab, on && styles.tabOn, hovered && !on && { backgroundColor: colors.primarySoft }]}>
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{s.label}</Text>
              {d ? <View style={styles.dirtyDot} /> : null}
              {n ? <View style={styles.countPill}><Text style={styles.countText}>{n}</Text></View> : null}
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

function SectionList({ sections, ctx }: { sections: typeof SECTIONS; ctx: Ctx }) {
  const r = ctx.role;
  const summary: Record<SectionKey, string> = {
    basics: 'Title, family, level, deadline and people',
    locations: formatLocations(r.locations, 3) || 'No location yet',
    description: 'Summary, responsibilities and qualifications',
    compensation: r.pay.length ? plural(r.pay.length, 'pay range', 'pay ranges') : 'No pay yet',
    process: `${plural(r.stages.length, 'stage', 'stages')} · ${plural(r.questions.length, 'question', 'questions')} · ${plural(r.criteria.length, 'criterion', 'criteria')}`,
    team: r.hiringTeam.length ? plural(r.hiringTeam.length, 'person', 'people') : 'Nobody added yet',
    translations: r.translations.length ? plural(r.translations.length, 'translation', 'translations') : 'None',
    readiness: r.readiness?.ready ? 'Ready' : 'Not ready yet',
    preview: 'How the public page will look',
    activity: 'What changed, when and by whom',
  };
  return (
    <View style={styles.sectionList} accessibilityRole="list">
      {sections.map((s, i) => {
        const d = dirtyFor(ctx, s.key);
        const n = missingFor(ctx, s.key);
        return (
          <Pressable key={s.key} onPress={() => ctx.go(s.key)} accessibilityRole="link"
            accessibilityLabel={`${s.label}. ${summary[s.key]}${d ? '. Unsaved changes' : ''}${n ? `. ${n} to fix` : ''}`}
            style={({ pressed }: any) => [styles.sectionRow, i > 0 && styles.sectionBorder, pressed && { backgroundColor: colors.primarySoft }]}>
            <Ionicons name={s.icon} size={20} color={colors.primaryText} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.moreTitle}>{s.label}</Text>
              <Text style={styles.caption} numberOfLines={1}>{summary[s.key]}</Text>
            </View>
            {d ? <Text style={styles.unsaved}>Unsaved</Text> : null}
            {n ? <View style={styles.countPill}><Text style={styles.countText}>{n} to fix</Text></View> : null}
            <Ionicons name="chevron-forward" size={18} color={colors.faint} />
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------------- Form pieces ----------------

function Grid({ children }: { children: React.ReactNode }) {
  const { tablet } = useLayout();
  return (
    <View style={styles.grid}>
      {React.Children.map(children, (c) => (c ? <View style={{ flexGrow: 1, flexBasis: tablet ? 280 : '100%', minWidth: 0 }}>{c}</View> : null))}
    </View>
  );
}

function PanelTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={{ marginBottom: space.md }}>
      <Text style={styles.panelTitle} accessibilityRole="header">{title}</Text>
      {subtitle ? <Text style={styles.meta}>{subtitle}</Text> : null}
    </View>
  );
}

function ReadOnly({ label, value }: { label: string; value?: string | null }) {
  return (
    <View style={styles.readOnly}>
      <Text style={styles.roLabel}>{label}</Text>
      <Text style={[styles.roValue, !value && { color: colors.faint }]}>{value || 'Not set'}</Text>
    </View>
  );
}

type FieldProps = {
  label: string; value: string; onChange: (v: string) => void; locked?: boolean; error?: string; helper?: string; multiline?: boolean; required?: boolean; optional?: boolean;
  maxLength?: number; placeholder?: string; keyboardType?: 'default' | 'number-pad' | 'email-address'; counter?: number; autoCapitalize?: 'none' | 'sentences' | 'characters';
};
function Field({ label, value, onChange, locked, ...rest }: FieldProps) {
  if (locked) return <ReadOnly label={label} value={value} />;
  return <TextField label={label} value={value} onChangeText={onChange} {...rest} />;
}

function Pick({ label, value, options, onChange, locked, placeholder, error, required, optional }: {
  label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; locked?: boolean; placeholder?: string; error?: string;
  required?: boolean; optional?: boolean;
}) {
  if (locked) return <ReadOnly label={label} value={options.find((o) => o.value === value)?.label || value} />;
  return <Select label={label} value={value} options={options} onChange={onChange} placeholder={placeholder} error={error} required={required} optional={optional} />;
}

function ListField({ label, value, onChange, locked, helper, error, placeholder }: {
  label: string; value: string; onChange: (v: string) => void; locked?: boolean; helper?: string; error?: string; placeholder?: string;
}) {
  if (locked) {
    const items = cleanList(value);
    return (
      <View style={styles.readOnly}>
        <Text style={styles.roLabel}>{label}</Text>
        {items.length ? <BulletList items={items} /> : <Text style={[styles.roValue, { color: colors.faint }]}>Not set</Text>}
      </View>
    );
  }
  return <TextField label={label} value={value} onChangeText={onChange} multiline helper={helper} error={error} placeholder={placeholder} />;
}

function SaveBar({ dirty, busy, onSave, onDiscard, label }: { dirty: boolean; busy: boolean; onSave: () => void; onDiscard: () => void; label: string }) {
  return (
    <View style={[styles.saveBar, dirty && styles.saveBarOn]}>
      <Ionicons name={dirty ? 'ellipse' : 'checkmark-circle-outline'} size={dirty ? 10 : 16} color={dirty ? colors.warning : colors.success} />
      <Text style={[styles.meta, { flex: 1 }]}>{dirty ? 'Unsaved changes' : 'Everything here is saved'}</Text>
      {dirty ? <Button title="Discard" variant="ghost" size="sm" full={false} onPress={onDiscard} disabled={busy} /> : null}
      <Button title={label} size="sm" full={false} loading={busy} disabled={!dirty} onPress={onSave} />
    </View>
  );
}

/** A save error for one part of the role, with the right way out. */
function SectionError({ error, onReload }: { error: unknown; onReload: (discard: boolean) => void }) {
  if (!error) return null;
  if (isCode(error, 'STALE_VERSION')) {
    return (
      <Banner tone="warning" title="Someone else changed this role" text="Reload to see their changes. If you keep your edits, saving changes only the fields you edited.">
        <View style={styles.bannerActions}>
          <Button title="Reload, keep my edits" size="sm" variant="outline" full={false} onPress={() => onReload(false)} />
          <Button title="Reload, discard my edits" size="sm" variant="ghost" full={false} onPress={() => onReload(true)} />
        </View>
      </Banner>
    );
  }
  if (isCode(error, 'SENSITIVE_QUESTION')) return <Banner tone="error" title="This cannot be saved" text={errorMessage(error)} />;
  if (isCode(error, 'ROLE_LOCKED')) return <Banner tone="warning" title="This role is locked" text={errorMessage(error)} action="Reload" onAction={() => onReload(false)} />;
  if (isCode(error, 'STAGE_IN_USE')) return <Banner tone="warning" title="That stage still has applications" text={errorMessage(error)} />;
  return <Banner tone="error" title="Not saved" text={errorMessage(error)} />;
}

function Tag({ text, tone }: { text: string; tone: 'good' | 'wait' | 'plain' }) {
  const t = tone === 'good' ? { bg: colors.successSoft, fg: colors.success } : tone === 'wait' ? { bg: colors.warningSoft, fg: '#7A5418' } : { bg: '#F1EEE8', fg: colors.textSoft };
  return (
    <View style={[styles.tag, { backgroundColor: t.bg }]}>
      <Text style={[styles.tagText, { color: t.fg }]}>{text}</Text>
    </View>
  );
}

const move = <T,>(list: T[], i: number, d: -1 | 1) => {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
};

function RowTools({ label, index, count, onMove, onRemove }: { label: string; index: number; count: number; onMove: (d: -1 | 1) => void; onRemove: () => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2 }}>
      <IconButton icon="arrow-up" label={`Move ${label} up`} onPress={index > 0 ? () => onMove(-1) : undefined} size={36} color={index > 0 ? colors.textSoft : colors.faint} />
      <IconButton icon="arrow-down" label={`Move ${label} down`} onPress={index < count - 1 ? () => onMove(1) : undefined} size={36} color={index < count - 1 ? colors.textSoft : colors.faint} />
      <IconButton icon="trash-outline" label={`Remove ${label}`} onPress={onRemove} size={36} color={colors.danger} />
    </View>
  );
}

// ---------------- Basics ----------------

function BasicsSection({ ctx }: { ctx: Ctx }) {
  const { role, meta, drafts, base, editAll, limited, can } = ctx;
  const b = drafts.basics;
  const lockAll = !editAll;
  const lockLive = !(editAll || limited);
  const err = (f: string) => fieldError(ctx.errors.basics, f);
  const set = <K extends keyof Basics>(k: K) => (v: Basics[K]) => ctx.update('basics', (x) => ({ ...x, [k]: v }) as Basics);
  const setFamily = (v: string) => ctx.update('basics', (x) => ({ ...x, family: v, teamId: (meta?.teams || []).some((t) => t.id === x.teamId && t.family === v) ? x.teamId : '' }));
  const needsDuration = !!meta?.employmentTypes.find((t) => t.key === b.employmentType)?.needsDuration;
  const teamOpts = withCurrent([{ value: '', label: 'No team' }, ...(meta?.teams || []).filter((t) => t.family === b.family).map((t) => ({ value: t.id, label: t.name }))], b.teamId, role.team?.name || 'Current team');
  const owners = (ctx.members || []).filter((p) => OWNER_ROLES.includes(p.role) && p.status === 'active');
  const ownerOpts = withCurrent(owners.map((p) => ({ value: p.id, label: `${p.name} · ${p.roleName}` })), b.ownerId, role.owner?.name || 'Current owner');
  const partnerOpts = withCurrent([{ value: '', label: 'No hiring partner' }, ...(ctx.partners || []).map((p) => ({ value: p.id, label: p.status === 'approved' ? p.name : `${p.name} (${p.statusName})` }))],
    b.partnerId, role.partner?.name || 'Current partner');
  const saveBasics = () => {
    const body = basicsBody(b, base.basics);
    if (!Object.keys(body).length) return;
    ctx.save('basics', () => Hiring.updateRole(role.id, { ...body, version: role.version }), ['basics'], 'Basics saved');
  };
  const editable = !lockAll || !lockLive;
  return (
    <View style={{ gap: space.lg }}>
      <SectionError error={ctx.errors.basics} onReload={(discard) => ctx.reload(discard ? ['basics'] : [])} />
      <Panel>
        <PanelTitle title="The role" />
        <Grid>
          <Field label="Job title" required value={b.title} onChange={set('title')} locked={lockAll} maxLength={120} error={err('title')} />
          <Pick label="Department" required value={b.family} options={opts(meta?.families)} onChange={setFamily} locked={lockAll} placeholder="Choose a department" error={err('family')} />
          <Pick label="Team" optional value={b.teamId} options={teamOpts} onChange={set('teamId')} locked={lockAll} placeholder="No team" error={err('teamId')} />
          <Pick label="Level" value={b.level} options={opts(meta?.levels)} onChange={set('level')} locked={lockAll} placeholder="Choose a level" error={err('level')} />
          <Pick label="Employment type" value={b.employmentType} options={opts(meta?.employmentTypes)} onChange={set('employmentType')} locked={lockAll} placeholder="Choose a type" error={err('employmentType')} />
          <Pick label="Remote policy" value={b.workMode} options={opts(meta?.workModes)} onChange={set('workMode')} locked={lockAll} placeholder="Choose one" error={err('workMode')} />
          {needsDuration || b.duration ? (
            <Field label="Contract duration" value={b.duration} onChange={set('duration')} locked={lockAll} maxLength={80} placeholder="For example: 6 months" error={err('duration')}
              helper={needsDuration ? 'Needed for this type of employment before the role can be submitted.' : undefined} />
          ) : null}
          <Field label="Expected hours" optional value={b.hours} onChange={set('hours')} locked={lockAll} maxLength={80} placeholder="For example: 40 hours a week" error={err('hours')} />
          <Field label="Start timing" optional value={b.startTiming} onChange={set('startTiming')} locked={lockAll} maxLength={80} placeholder="For example: Within two months" error={err('startTiming')} />
          <Field label="Reports to" optional value={b.reportsTo} onChange={set('reportsTo')} locked={lockAll} maxLength={120} placeholder="For example: Engineering manager" error={err('reportsTo')} />
          <Pick label="Region" optional value={b.region} options={[{ value: '', label: 'No region' }, ...(meta?.regions || []).map((r) => ({ value: r, label: r }))]} onChange={set('region')} locked={lockAll} placeholder="No region" error={err('region')} />
          <Pick label="Main language" value={b.language} options={opts(meta?.languages)} onChange={set('language')} locked={lockAll} error={err('language')} />
        </Grid>
      </Panel>
      <Panel>
        <PanelTitle title="Applications" subtitle={limited ? 'These can change while the role is live.' : undefined} />
        <Grid>
          <Field label="Openings" value={b.openings} onChange={set('openings')} locked={lockLive} keyboardType="number-pad" maxLength={3} error={err('openings')}
            helper={role.seats && role.seats.filled + role.seats.reserved > 0
              ? `A whole number from 1 to 500, and at least ${role.seats.filled + role.seats.reserved}: ${role.seats.filled} filled and ${role.seats.reserved} held by offers. Each opening is a seat an offer can hold.`
              : 'A whole number from 1 to 500. Each opening is a seat an offer can hold.'} />
          <Field label="Application deadline" value={b.deadline} onChange={set('deadline')} locked={lockLive} maxLength={10} placeholder="YYYY-MM-DD"
            helper="Up to one year ahead. Open roles close automatically after this date." error={err('deadline')} />
          <Field label="Hiring contact email" optional value={b.contactEmail} onChange={set('contactEmail')} locked={lockLive} keyboardType="email-address" autoCapitalize="none"
            helper="Shown to candidates. Leave empty to use the hiring contact from Settings." error={err('contactEmail')} />
          <Field label="External ID" optional value={b.externalId} onChange={set('externalId')} locked={lockAll} maxLength={80} helper="Your own reference, for example from another system." error={err('externalId')} />
        </Grid>
        {lockAll ? <ReadOnly label="CV" value={b.cvRequired ? 'Candidates must attach a CV' : 'A CV is optional'} /> : (
          <CheckRow label="Candidates must attach a CV" checked={b.cvRequired} onPress={() => set('cvRequired')(!b.cvRequired)} />
        )}
      </Panel>
      <Panel>
        <PanelTitle title="People" />
        <Grid>
          {can('team.manage') && !lockAll ? (
            <Pick label="Role owner" required value={b.ownerId} options={ownerOpts} onChange={set('ownerId')} placeholder="Choose the owner" error={err('ownerId')} />
          ) : <ReadOnly label="Role owner" value={role.owner?.name} />}
          {can('partners.manage') && !lockAll ? (
            <Pick label="Hiring partner" optional value={b.partnerId} options={partnerOpts} onChange={set('partnerId')} placeholder="No hiring partner" error={err('partnerId')} />
          ) : <ReadOnly label="Hiring partner" value={role.partner?.name || 'None'} />}
        </Grid>
        {!can('team.manage') && !lockAll ? <Text style={styles.caption}>To change the owner, ask someone who manages the hiring team.</Text> : null}
        {['requested', 'declined'].includes(role.status) || b.requestReason ? (
          <Field label="Why this role is needed" value={b.requestReason} onChange={set('requestReason')} locked={lockAll} multiline maxLength={1000} error={err('requestReason')} />
        ) : null}
        <Text style={styles.caption}>Created by {role.people.createdBy || 'someone who has left'}{role.people.submittedBy ? ` · submitted by ${role.people.submittedBy}` : ''}{role.people.approvedBy ? ` · approved by ${role.people.approvedBy}` : ''}{role.people.publishedBy ? ` · published by ${role.people.publishedBy}` : ''}</Text>
      </Panel>
      {editable ? <SaveBar dirty={ctx.dirtyKeys.includes('basics')} busy={ctx.busy === 'basics'} onSave={saveBasics} onDiscard={() => ctx.discard('basics')} label="Save basics" /> : null}
    </View>
  );
}

// ---------------- Locations ----------------

function LocationsSection({ ctx }: { ctx: Ctx }) {
  const { role, meta, drafts, editAll } = ctx;
  const rows = drafts.locations;
  const locked = !editAll;
  const countries = (meta?.countries || []).map((c) => ({ value: c.code, label: c.name }));
  const setRow = (i: number, patch: Partial<Place>) => ctx.update('locations', (list) => list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const add = (country = '') => ctx.update('locations', (list) => [...list, { country, region: '', city: '', timezone: '', details: '' }]);
  const save = () => {
    const missing = rows.findIndex((l) => !l.country);
    if (missing >= 0) { ctx.fail('locations', `Location ${missing + 1}: choose a country.`); return; }
    ctx.save('locations', () => Hiring.updateRole(role.id, {
      version: role.version,
      locations: rows.map((l) => ({ country: l.country, region: l.region.trim(), city: l.city.trim(), timezone: l.timezone.trim(), details: l.details.trim() })),
    }), ['locations'], 'Locations saved');
  };
  const name = (code: string) => countries.find((c) => c.value === code)?.label || code;
  return (
    <View style={{ gap: space.lg }}>
      <Text style={styles.meta}>Where the person can work from. Each location needs a country. Use Worldwide for a role open to people anywhere.</Text>
      <SectionError error={ctx.errors.locations} onReload={(discard) => ctx.reload(discard ? ['locations'] : [])} />
      {!rows.length ? <Panel><Text style={styles.meta}>No location yet. A role needs at least one before it can be submitted.</Text></Panel> : null}
      {rows.map((l, i) => (
        <Panel key={i}>
          <View style={styles.rowHead}>
            <Text style={styles.panelTitle}>{l.country ? [l.city, name(l.country)].filter(Boolean).join(', ') : `Location ${i + 1}`}</Text>
            {!locked ? <IconButton icon="trash-outline" label={`Remove location ${i + 1}`} onPress={() => ctx.update('locations', (list) => list.filter((_, j) => j !== i))} size={36} color={colors.danger} /> : null}
          </View>
          <Grid>
            <Pick label="Country" required value={l.country} options={countries} onChange={(v) => setRow(i, { country: v })} locked={locked} placeholder="Choose a country" />
            <Field label="City" optional value={l.city} onChange={(v) => setRow(i, { city: v })} locked={locked} maxLength={60} />
            <Field label="State or region" optional value={l.region} onChange={(v) => setRow(i, { region: v })} locked={locked} maxLength={60} />
            <Field label="Time zone" optional value={l.timezone} onChange={(v) => setRow(i, { timezone: v })} locked={locked} autoCapitalize="none" placeholder="Asia/Kolkata"
              helper="A time zone name such as Asia/Kolkata or Europe/London." />
          </Grid>
          <Field label="Details" optional value={l.details} onChange={(v) => setRow(i, { details: v })} locked={locked} multiline maxLength={300} placeholder="For example: two days a week in the office" />
        </Panel>
      ))}
      {!locked ? (
        <View style={styles.buttonRow}>
          <Button title="Add a location" icon="add" variant="outline" size="sm" full={false} onPress={() => add()} disabled={rows.length >= 30} />
          {!rows.some((l) => l.country === 'WW') ? <Button title="Add Worldwide" icon="globe-outline" variant="ghost" size="sm" full={false} onPress={() => add('WW')} disabled={rows.length >= 30} /> : null}
        </View>
      ) : null}
      {!locked ? <SaveBar dirty={ctx.dirtyKeys.includes('locations')} busy={ctx.busy === 'locations'} onSave={save} onDiscard={() => ctx.discard('locations')} label="Save locations" /> : null}
    </View>
  );
}

// ---------------- Description ----------------

function DescriptionSection({ ctx }: { ctx: Ctx }) {
  const { role, drafts, base, editAll } = ctx;
  const d = drafts.description;
  const locked = !editAll;
  const set = <K extends keyof Description>(k: K) => (v: Description[K]) => ctx.update('description', (x) => ({ ...x, [k]: v }) as Description);
  const err = (f: string) => fieldError(ctx.errors.description, f);
  const n = (s: string) => cleanList(s).length;
  const save = () => {
    const o = base.description;
    const body: Record<string, unknown> = { version: role.version };
    if (d.summary.trim() !== o.summary.trim()) body.summary = d.summary.trim();
    if (d.eligibility.trim() !== o.eligibility.trim()) body.eligibility = d.eligibility.trim();
    for (const k of LIST_KEYS) if (JSON.stringify(cleanList(d[k])) !== JSON.stringify(cleanList(o[k]))) body[k] = cleanList(d[k]);
    if (d.benefitsConfirmed !== o.benefitsConfirmed) body.benefitsConfirmed = d.benefitsConfirmed;
    ctx.save('description', () => Hiring.updateRole(role.id, body), ['description'], 'Description saved');
  };
  return (
    <View style={{ gap: space.lg }}>
      <SectionError error={ctx.errors.description} onReload={(discard) => ctx.reload(discard ? ['description'] : [])} />
      <Panel>
        <Field label="Summary" value={d.summary} onChange={set('summary')} locked={locked} multiline maxLength={1200} counter={1200} error={err('summary')}
          helper="Two or three sentences about the role. At least 60 characters before it can be submitted." />
        <ListField label="Responsibilities" value={d.responsibilities} onChange={set('responsibilities')} locked={locked} error={err('responsibilities')}
          helper={`One per line, up to 20. At least 3 before the role can be submitted. Now: ${n(d.responsibilities)}.`} />
        <ListField label="Outcomes" value={d.outcomes} onChange={set('outcomes')} locked={locked} error={err('outcomes')} helper="What success looks like. One per line, up to 20." />
        <ListField label="Essential qualifications" value={d.requirements} onChange={set('requirements')} locked={locked} error={err('requirements')}
          helper={`One per line, up to 20. At least 2 before the role can be submitted. Now: ${n(d.requirements)}.`} />
        <ListField label="Preferred qualifications" value={d.preferred} onChange={set('preferred')} locked={locked} error={err('preferred')} helper="Good to have, not required. One per line, up to 20." />
        <ListField label="Skills" value={d.skills} onChange={set('skills')} locked={locked} error={err('skills')} helper="One per line, up to 25, each up to 60 characters." />
        <Field label="Who can apply" optional value={d.eligibility} onChange={set('eligibility')} locked={locked} multiline maxLength={600} error={err('eligibility')}
          helper="For example, the right to work in a country. Keep it to what the job needs." />
      </Panel>
      <Panel>
        <ListField label="Benefits" value={d.benefits} onChange={set('benefits')} locked={locked} error={err('benefits')} helper="One per line, up to 20." />
        {locked ? <ReadOnly label="Benefits confirmed" value={d.benefitsConfirmed ? 'Yes' : 'No'} /> : (
          <CheckRow label="These benefits are confirmed" description="Benefits are shown publicly only once they are confirmed." checked={d.benefitsConfirmed} onPress={() => set('benefitsConfirmed')(!d.benefitsConfirmed)} />
        )}
      </Panel>
      {!locked ? <SaveBar dirty={ctx.dirtyKeys.includes('description')} busy={ctx.busy === 'description'} onSave={save} onDiscard={() => ctx.discard('description')} label="Save description" /> : null}
    </View>
  );
}

// ---------------- Compensation ----------------

function CompensationSection({ ctx }: { ctx: Ctx }) {
  const { role, meta, drafts, can } = ctx;
  const live = ['open', 'paused'].includes(role.status);
  const editable = ctx.editAll && (!live || can('pay.approve'));
  const rows = drafts.pay;
  const waiting = role.pay.filter((p) => p.status === 'draft').length;
  const shown = role.pay.filter((p) => p.status === 'approved' && p.isPublic);
  const placeCodes = role.locations.map((l) => l.country);
  const all = (meta?.countries || []).map((c) => ({ value: c.code, label: c.name }));
  const countryOpts = [{ value: '', label: 'All locations' }, ...all.filter((c) => placeCodes.includes(c.value)), ...all.filter((c) => !placeCodes.includes(c.value))];
  const setRow = (i: number, patch: Partial<PayRow>) => ctx.update('pay', (list) => list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const add = () => ctx.update('pay', (list) => [...list, {
    key: newKey(), country: list.some((p) => p.country === (placeCodes[0] || '')) ? '' : placeCodes[0] || '', kind: 'salary', currency: '', min: '', max: '', period: 'year', note: '', isPublic: true, status: '',
  }]);
  const save = () => {
    const badNumber = rows.findIndex((p) => !Number.isFinite(toInt(p.min)) || !Number.isFinite(toInt(p.max)));
    if (badNumber >= 0) { ctx.fail('pay', `Range ${badNumber + 1}: enter the lowest and highest pay as whole numbers, without decimals.`); return; }
    const badCurrency = rows.findIndex((p) => meta?.currencies?.length && !meta.currencies.includes(p.currency.trim().toUpperCase()));
    if (badCurrency >= 0) { ctx.fail('pay', `Range ${badCurrency + 1}: use a three-letter currency code, for example INR, USD or EUR.`); return; }
    ctx.save('pay', () => Hiring.savePay(role.id, rows.map((p) => ({
      country: p.country, kind: p.kind, currency: p.currency.trim().toUpperCase(), min: toInt(p.min), max: toInt(p.max), period: p.period, note: p.note.trim(), isPublic: p.isPublic,
    }))), ['pay'], live && rows.length ? 'Pay saved and approved' : 'Pay saved');
  };
  const approve = () => ctx.save('approve', () => Hiring.approvePay(role.id), [], 'Pay approved');
  const status = (p: PayRow) => (p.status === 'approved' ? <Tag text="Approved" tone="good" /> : p.status === 'draft' ? <Tag text="Draft, waiting for approval" tone="wait" /> : <Tag text="Not saved yet" tone="plain" />);
  const kinds = opts(meta?.payKinds);
  const periods = opts(meta?.payPeriods);
  return (
    <View style={{ gap: space.lg }}>
      <Panel>
        <PanelTitle title="What candidates see" />
        {shown.length ? shown.map((p, i) => (
          <Text key={p.id || i} style={styles.bodyText}>{p.countryName || 'All locations'}: {formatRange(p)}{p.note ? ` (${p.note})` : ''}</Text>
        )) : <Text style={styles.bodyText}>{COMPENSATION_MESSAGE}</Text>}
        <Text style={[styles.caption, { marginTop: space.sm }]}>
          A pay range appears on the public page only after it is approved and when "Show on the public page" is on. Until then candidates see "{COMPENSATION_MESSAGE}". Pay that is not approved is never shown publicly.
        </Text>
      </Panel>
      {role.canApprovePay ? (
        <Banner tone="warning" title={`${plural(waiting, 'pay range', 'pay ranges')} waiting for your approval`}
          text={`The person who entered the pay cannot approve it themselves (the platform owner can).${ctx.dirtyKeys.includes('pay') ? ' Approval applies to the saved ranges, not to your unsaved changes.' : ''}`}>
          <View style={styles.bannerActions}>
            <Button title="Approve pay" icon="checkmark-done-outline" size="sm" full={false} loading={ctx.busy === 'approve'} onPress={approve} />
          </View>
        </Banner>
      ) : waiting ? (
        <Banner tone="info" title={`${plural(waiting, 'pay range', 'pay ranges')} waiting for approval`} text="Someone whose hiring role can approve pay needs to approve it before it can be shown or the role can be submitted." />
      ) : null}
      {ctx.errors.approve ? <Banner tone="error" title="Not approved" text={errorMessage(ctx.errors.approve)} /> : null}
      {live ? (
        <Text style={styles.meta}>
          {can('pay.approve') ? 'This role is live. Ranges you save here are approved straight away.' : 'This role is live. Changing its pay needs a hiring role that can approve pay.'}
        </Text>
      ) : editable ? <Text style={styles.meta}>Use one range for each country, or one for all locations. Changed ranges become drafts and need approval again.</Text> : null}
      <SectionError error={ctx.errors.pay} onReload={(discard) => ctx.reload(discard ? ['pay'] : [])} />
      {!rows.length ? <Panel><Text style={styles.meta}>No pay range yet. A role needs one before it can be submitted.</Text></Panel> : null}
      {rows.map((p, i) => (
        <Panel key={p.key}>
          <View style={styles.rowHead}>
            <Text style={styles.panelTitle}>{countryOpts.find((c) => c.value === p.country)?.label || 'All locations'}</Text>
            {status(p)}
            <View style={{ flex: 1 }} />
            {editable ? <IconButton icon="trash-outline" label={`Remove pay range ${i + 1}`} onPress={() => ctx.update('pay', (list) => list.filter((_, j) => j !== i))} size={36} color={colors.danger} /> : null}
          </View>
          {editable ? (
            <>
              <Grid>
                <Select label="Country" value={p.country} options={countryOpts} onChange={(v) => setRow(i, { country: v })} />
                <Select label="Type of pay" value={p.kind} options={kinds} onChange={(v) => setRow(i, { kind: v })} placeholder="Choose one" />
                <TextField label="Currency" value={p.currency} onChangeText={(v) => setRow(i, { currency: v.toUpperCase() })} maxLength={3} autoCapitalize="characters" placeholder="INR"
                  helper="Three letters, for example INR, USD or EUR." />
                <Select label="How often" value={p.period} options={periods} onChange={(v) => setRow(i, { period: v })} placeholder="Choose one" />
                <TextField label="Lowest" value={p.min} onChangeText={(v) => setRow(i, { min: v })} keyboardType="number-pad" placeholder="Whole number" />
                <TextField label="Highest" value={p.max} onChangeText={(v) => setRow(i, { max: v })} keyboardType="number-pad" placeholder="Whole number" />
              </Grid>
              <TextField label="Note" optional value={p.note} onChangeText={(v) => setRow(i, { note: v })} maxLength={200} placeholder="For example: plus an annual bonus" />
              <CheckRow label="Show on the public page" description="Only once it is approved." checked={p.isPublic} onPress={() => setRow(i, { isPublic: !p.isPublic })} />
            </>
          ) : (
            <Text style={styles.bodyText}>
              {Number.isFinite(toInt(p.min)) && Number.isFinite(toInt(p.max)) ? formatRange({ min: toInt(p.min), max: toInt(p.max), currency: p.currency, period: p.period }) : 'Incomplete range'}
              {` · ${nameOf(meta?.payKinds, p.kind, p.kind)} · ${p.isPublic ? 'shown once approved' : 'not shown publicly'}`}{p.note ? ` · ${p.note}` : ''}
            </Text>
          )}
        </Panel>
      ))}
      {editable ? (
        <>
          <View style={styles.buttonRow}>
            <Button title="Add a pay range" icon="add" variant="outline" size="sm" full={false} onPress={add} disabled={rows.length >= 20} />
          </View>
          <SaveBar dirty={ctx.dirtyKeys.includes('pay')} busy={ctx.busy === 'pay'} onSave={save} onDiscard={() => ctx.discard('pay')} label="Save pay" />
        </>
      ) : null}
    </View>
  );
}

// ---------------- Process ----------------

function ProcessSection({ ctx }: { ctx: Ctx }) {
  return (
    <View style={{ gap: space.xl }}>
      <StagesEditor ctx={ctx} />
      <QuestionsEditor ctx={ctx} />
      <CriteriaEditor ctx={ctx} />
    </View>
  );
}

function StagesEditor({ ctx }: { ctx: Ctx }) {
  const { role, meta, drafts, editAll } = ctx;
  const rows = drafts.stages;
  const locked = !editAll;
  const kinds = Object.entries(meta?.stageKinds || {}).map(([value, label]) => ({ value, label }));
  const setRow = (i: number, patch: Partial<StageRow>) => ctx.update('stages', (list) => list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const save = () => {
    const bad = rows.findIndex((s) => s.targetDays.trim() && !/^\d+$/.test(s.targetDays.trim()));
    if (bad >= 0) { ctx.fail('stages', `Stage ${bad + 1}: target days must be a whole number from 1 to 90, or empty.`); return; }
    ctx.save('stages', () => Hiring.saveStages(role.id, rows.map((s) => ({
      id: s.id || undefined, kind: s.kind, name: s.name.trim(), candidateLabel: s.candidateLabel.trim(), targetDays: s.targetDays.trim() ? Number(s.targetDays.trim()) : null, needsScorecard: s.needsScorecard,
    }))), ['stages'], 'Hiring stages saved');
  };
  return (
    <View style={{ gap: space.md }}>
      <PanelTitle title="Hiring stages" subtitle="The first stage must be Applied, there must be a Decision stage, and Offer comes after Decision. 2 to 15 stages. Candidates see the label for candidates, not the internal name." />
      <SectionError error={ctx.errors.stages} onReload={(discard) => ctx.reload(discard ? ['stages'] : [])} />
      {rows.map((s, i) => (
        <Panel key={s.key}>
          <View style={styles.rowHead}>
            <Text style={[styles.panelTitle, { flex: 1 }]}>{i + 1}. {s.name || 'New stage'}</Text>
            {!locked ? <RowTools label={s.name || `stage ${i + 1}`} index={i} count={rows.length} onMove={(d) => ctx.update('stages', (list) => move(list, i, d))}
              onRemove={() => ctx.update('stages', (list) => list.filter((_, j) => j !== i))} /> : null}
          </View>
          {locked ? (
            <Text style={styles.meta}>
              {[kinds.find((k) => k.value === s.kind)?.label || s.kind, `candidates see "${s.candidateLabel || s.name}"`, s.targetDays ? `target ${s.targetDays} days` : 'no target', s.needsScorecard ? 'scorecard stage' : ''].filter(Boolean).join(' · ')}
            </Text>
          ) : (
            <>
              <Grid>
                <Select label="Type" value={s.kind} options={kinds} onChange={(v) => setRow(i, { kind: v })} />
                <TextField label="Name" value={s.name} onChangeText={(v) => setRow(i, { name: v })} maxLength={60} />
                <TextField label="Label for candidates" optional value={s.candidateLabel} onChangeText={(v) => setRow(i, { candidateLabel: v })} maxLength={60} placeholder={s.name} />
                <TextField label="Target days" optional value={s.targetDays} onChangeText={(v) => setRow(i, { targetDays: v })} keyboardType="number-pad" maxLength={2}
                  helper="1 to 90. Applications in this stage for longer are marked overdue." />
              </Grid>
              <CheckRow label="Scorecard stage" checked={s.needsScorecard} onPress={() => setRow(i, { needsScorecard: !s.needsScorecard })}
                description="Before an application moves to Decision or Offer, someone must submit a scorecard or explain why it is not needed." />
            </>
          )}
        </Panel>
      ))}
      {!locked ? (
        <>
          <View style={styles.buttonRow}>
            <Button title="Add a stage" icon="add" variant="outline" size="sm" full={false} disabled={rows.length >= 15}
              onPress={() => ctx.update('stages', (list) => [...list, { key: newKey(), id: '', kind: 'review', name: '', candidateLabel: '', targetDays: '', needsScorecard: false }])} />
          </View>
          <SaveBar dirty={ctx.dirtyKeys.includes('stages')} busy={ctx.busy === 'stages'} onSave={save} onDiscard={() => ctx.discard('stages')} label="Save stages" />
        </>
      ) : null}
    </View>
  );
}

const SENSITIVE_NOTE = 'Questions and criteria about government ID numbers, bank or payment details, payment from applicants, religion, caste, ethnicity or nationality, marital or family status, age, gender or sexual orientation, health or disability, political views or union membership, salary history, or photos are refused. To check the right to work somewhere, ask a yes or no question.';

function QuestionsEditor({ ctx }: { ctx: Ctx }) {
  const { role, meta, drafts, editAll } = ctx;
  const rows = drafts.questions;
  const locked = !editAll;
  const types = (meta?.questionTypes || Object.keys(QUESTION_TYPE_NAMES)).map((t) => ({ value: t, label: QUESTION_TYPE_NAMES[t] || t }));
  const setRow = (i: number, patch: Partial<QuestionRow>) => ctx.update('questions', (list) => list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const save = () => {
    const few = rows.findIndex((q) => q.type === 'single_choice' && cleanList(q.options).length < 2);
    if (few >= 0) { ctx.fail('questions', `Question ${few + 1}: add at least two choices, one per line.`); return; }
    ctx.save('questions', () => Hiring.saveQuestions(role.id, rows.map((q) => ({
      id: q.id || undefined, prompt: q.prompt.trim(), help: q.help.trim(), type: q.type, options: q.type === 'single_choice' ? cleanList(q.options) : [], required: q.required,
    }))), ['questions'], 'Questions saved');
  };
  return (
    <View style={{ gap: space.md }}>
      <PanelTitle title="Application questions" subtitle="Up to 12. Ask only what the job needs." />
      <Banner tone="info" text={SENSITIVE_NOTE} />
      <SectionError error={ctx.errors.questions} onReload={(discard) => ctx.reload(discard ? ['questions'] : [])} />
      {!rows.length ? <Text style={styles.meta}>No questions. Candidates apply with their details, CV and answers to nothing else.</Text> : null}
      {rows.map((q, i) => (
        <Panel key={q.key}>
          <View style={styles.rowHead}>
            <Text style={[styles.panelTitle, { flex: 1 }]}>Question {i + 1}</Text>
            {!locked ? <RowTools label={`question ${i + 1}`} index={i} count={rows.length} onMove={(d) => ctx.update('questions', (list) => move(list, i, d))}
              onRemove={() => ctx.update('questions', (list) => list.filter((_, j) => j !== i))} /> : null}
          </View>
          {locked ? (
            <View style={{ gap: 4 }}>
              <Text style={styles.bodyText}>{q.prompt}</Text>
              <Text style={styles.caption}>{[QUESTION_TYPE_NAMES[q.type] || q.type, q.required ? 'required' : 'optional', q.type === 'single_choice' ? cleanList(q.options).join(' / ') : ''].filter(Boolean).join(' · ')}</Text>
            </View>
          ) : (
            <>
              <TextField label="Question" value={q.prompt} onChangeText={(v) => setRow(i, { prompt: v })} maxLength={300} placeholder="For example: Can you work in IST hours?" />
              <TextField label="Help text" optional value={q.help} onChangeText={(v) => setRow(i, { help: v })} maxLength={300} />
              <Select label="Answer type" value={q.type} options={types} onChange={(v) => setRow(i, { type: v })} />
              {q.type === 'single_choice' ? (
                <TextField label="Choices" value={q.options} onChangeText={(v) => setRow(i, { options: v })} multiline helper="One per line. 2 to 12 choices." />
              ) : null}
              <CheckRow label="Required" checked={q.required} onPress={() => setRow(i, { required: !q.required })} />
            </>
          )}
        </Panel>
      ))}
      {!locked ? (
        <>
          <Text style={styles.caption}>If candidates have already answered a question, changing its wording, type or choices keeps the old version with their answers and adds your new one.</Text>
          <View style={styles.buttonRow}>
            <Button title="Add a question" icon="add" variant="outline" size="sm" full={false} disabled={rows.length >= 12}
              onPress={() => ctx.update('questions', (list) => [...list, { key: newKey(), id: '', prompt: '', help: '', type: 'short_text', options: '', required: false }])} />
          </View>
          <SaveBar dirty={ctx.dirtyKeys.includes('questions')} busy={ctx.busy === 'questions'} onSave={save} onDiscard={() => ctx.discard('questions')} label="Save questions" />
        </>
      ) : null}
    </View>
  );
}

function CriteriaEditor({ ctx }: { ctx: Ctx }) {
  const { role, drafts, editAll } = ctx;
  const rows = drafts.criteria;
  const locked = !editAll;
  const setRow = (i: number, patch: Partial<CriterionRow>) => ctx.update('criteria', (list) => list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const save = () => ctx.save('criteria', () => Hiring.saveCriteria(role.id, rows.map((c) => ({ id: c.id || undefined, name: c.name.trim(), description: c.description.trim() }))), ['criteria'], 'Criteria saved');
  return (
    <View style={{ gap: space.md }}>
      <PanelTitle title="Scorecard criteria" subtitle="What interviewers score. Up to 12. The same rules as for questions apply." />
      <SectionError error={ctx.errors.criteria} onReload={(discard) => ctx.reload(discard ? ['criteria'] : [])} />
      {!rows.length ? <Text style={styles.meta}>No criteria yet. They help reviewers score the same things for everyone.</Text> : null}
      {rows.map((c, i) => (
        <Panel key={c.key}>
          <View style={styles.rowHead}>
            <Text style={[styles.panelTitle, { flex: 1 }]}>{c.name || `Criterion ${i + 1}`}</Text>
            {!locked ? <RowTools label={c.name || `criterion ${i + 1}`} index={i} count={rows.length} onMove={(d) => ctx.update('criteria', (list) => move(list, i, d))}
              onRemove={() => ctx.update('criteria', (list) => list.filter((_, j) => j !== i))} /> : null}
          </View>
          {locked ? (c.description ? <Text style={styles.meta}>{c.description}</Text> : null) : (
            <Grid>
              <TextField label="Name" value={c.name} onChangeText={(v) => setRow(i, { name: v })} maxLength={80} placeholder="For example: Problem solving" />
              <TextField label="What good looks like" optional value={c.description} onChangeText={(v) => setRow(i, { description: v })} maxLength={300} />
            </Grid>
          )}
        </Panel>
      ))}
      {!locked ? (
        <>
          <View style={styles.buttonRow}>
            <Button title="Add a criterion" icon="add" variant="outline" size="sm" full={false} disabled={rows.length >= 12}
              onPress={() => ctx.update('criteria', (list) => [...list, { key: newKey(), id: '', name: '', description: '' }])} />
          </View>
          <SaveBar dirty={ctx.dirtyKeys.includes('criteria')} busy={ctx.busy === 'criteria'} onSave={save} onDiscard={() => ctx.discard('criteria')} label="Save criteria" />
        </>
      ) : null}
    </View>
  );
}

// ---------------- Team ----------------

function TeamSection({ ctx }: { ctx: Ctx }) {
  const { role, drafts, can, members, roleNames } = ctx;
  const editable = can('roles.edit');
  const manage = can('team.manage');
  const seats = drafts.team;
  const save = () => ctx.save('team', () => Hiring.saveTeam(role.id, seats.map((s) => ({ memberId: s.memberId, duty: s.duty }))), ['team'], 'Hiring team saved');
  const add = (memberId: string, duty: string) => {
    const m = (members || []).find((p) => p.id === memberId);
    if (!m) return;
    ctx.update('team', (list) => (list.some((s) => s.memberId === memberId && s.duty === duty) ? list : [...list, { memberId, duty, name: m.name, role: m.role, status: m.status }]));
  };
  return (
    <View style={{ gap: space.lg }}>
      <Text style={styles.meta}>
        People whose hiring role covers only their assigned roles can see this role once they are on its team. Interviewers see only the interviews they are on the panel for. The role owner is {role.owner?.name || 'not set'}; change the owner in Basics.
      </Text>
      <SectionError error={ctx.errors.team} onReload={(discard) => ctx.reload(discard ? ['team'] : [])} />
      {editable && !manage ? (
        <Banner tone="info" text="Your hiring role cannot see the list of hiring team members, so you cannot add people here. You can remove people, and a recruiting administrator can add them." />
      ) : null}
      {members === null && manage ? <SkeletonList rows={1} /> : null}
      {DUTIES.map((d) => {
        const list = seats.filter((s) => s.duty === d.key);
        const choices = (members || []).filter((p) => ['active', 'invited'].includes(p.status) && DUTY_ROLES[d.key].includes(p.role)
          && (p.role !== 'partner' || (!!role.partner && p.partner?.id === role.partner.id)) && !list.some((s) => s.memberId === p.id))
          .map((p) => ({ value: p.id, label: `${p.name} · ${p.roleName}${p.status === 'invited' ? ' (invited)' : ''}` }));
        return (
          <Panel key={d.key}>
            <PanelTitle title={d.label} />
            {!list.length ? <Text style={[styles.meta, { marginBottom: space.sm }]}>Nobody yet.</Text> : list.map((s) => (
              <View key={`${s.memberId}:${s.duty}`} style={styles.seat}>
                <Ionicons name="person-circle-outline" size={22} color={colors.textSoft} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.moreTitle}>{s.name || 'Former colleague'}</Text>
                  <Text style={styles.caption}>{[roleNames[s.role] || s.role, s.status && s.status !== 'active' ? s.status : ''].filter(Boolean).join(' · ')}</Text>
                </View>
                {editable ? (
                  <IconButton icon="close" label={`Remove ${s.name} as ${d.one}`} size={36} color={colors.danger}
                    onPress={() => ctx.update('team', (all) => all.filter((x) => !(x.memberId === s.memberId && x.duty === s.duty)))} />
                ) : null}
              </View>
            ))}
            {editable && manage && members ? (
              choices.length ? <Select label={`Add ${d.one}`} value="" options={choices} onChange={(v) => add(v, d.key)} placeholder="Choose a person" style={{ marginTop: space.sm }} />
                : <Text style={styles.caption}>Everyone who can take this part is already here.</Text>
            ) : null}
          </Panel>
        );
      })}
      {editable ? <SaveBar dirty={ctx.dirtyKeys.includes('team')} busy={ctx.busy === 'team'} onSave={save} onDiscard={() => ctx.discard('team')} label="Save team" /> : null}
    </View>
  );
}

// ---------------- Translations ----------------

type TranslationForm = { title: string; summary: string; responsibilities: string; outcomes: string; requirements: string; preferred: string; benefits: string; eligibility: string };
const arr = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);

function TranslationsSection({ ctx }: { ctx: Ctx }) {
  const { role, meta, editAll } = ctx;
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const langName = (k: string) => nameOf(meta?.languages, k, k);
  const available = (meta?.languages || []).filter((l) => l.key !== role.language && !role.translations.some((t) => t.language === l.key));
  const doRemove = async () => {
    if (!removing) return;
    setBusy(true);
    setError(null);
    try { ctx.apply(await Hiring.deleteTranslation(role.id, removing)); setRemoving(null); } catch (e) { setRemoving(null); setError(e); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: space.lg }}>
      <Text style={styles.meta}>
        The main language is {langName(role.language)}. Candidates can read the role in these languages too. Parts you leave empty in a translation show in the main language.
      </Text>
      {error ? <Banner tone="error" title="Not removed" text={errorMessage(error)} /> : null}
      {!role.translations.length ? <Panel><Text style={styles.meta}>No translations yet.</Text></Panel> : (
        <Panel style={{ padding: 0, overflow: 'hidden' }}>
          {role.translations.map((t, i) => (
            <View key={t.language} style={[styles.seat, { paddingHorizontal: space.lg, paddingVertical: space.md }, i > 0 && styles.sectionBorder]}>
              <Ionicons name="language-outline" size={20} color={colors.primaryText} />
              <View style={{ flex: 1 }}>
                <Text style={styles.moreTitle}>{langName(t.language)}</Text>
                <Text style={styles.caption} numberOfLines={1}>{t.title}</Text>
              </View>
              {editAll ? (
                <>
                  <Button title="Edit" variant="ghost" size="sm" full={false} onPress={() => setEditing(t.language)} />
                  <IconButton icon="trash-outline" label={`Remove the ${langName(t.language)} translation`} size={36} color={colors.danger} onPress={() => setRemoving(t.language)} />
                </>
              ) : null}
            </View>
          ))}
        </Panel>
      )}
      {editAll ? (
        available.length ? (
          <View style={{ maxWidth: 420 }}>
            <Select label="Add a translation" value={adding} options={available.map((l) => ({ value: l.key, label: l.name }))} placeholder="Choose a language"
              onChange={(v) => { setAdding(''); setEditing(v); }} />
          </View>
        ) : null
      ) : <Text style={styles.caption}>Translations can be changed while the role can be fully edited.</Text>}
      <TranslationSheet language={editing} ctx={ctx} onClose={() => setEditing(null)} />
      <ConfirmDialog visible={!!removing} title="Remove this translation?" destructive confirmLabel="Remove" busy={busy} onConfirm={doRemove} onCancel={() => setRemoving(null)}
        message={removing ? `Candidates will no longer be able to read the role in ${langName(removing)}.` : undefined} />
    </View>
  );
}

function TranslationSheet({ language, ctx, onClose }: { language: string | null; ctx: Ctx; onClose: () => void }) {
  const { role, meta } = ctx;
  const empty: TranslationForm = { title: '', summary: '', responsibilities: '', outcomes: '', requirements: '', preferred: '', benefits: '', eligibility: '' };
  const [form, setForm] = useState<TranslationForm>(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (!language) return;
    const t = role.translations.find((x) => x.language === language);
    setError(null);
    setForm(t ? {
      title: String(t.title || ''), summary: String(t.summary || ''), responsibilities: arr(t.responsibilities).join('\n'), outcomes: arr(t.outcomes).join('\n'),
      requirements: arr(t.requirements).join('\n'), preferred: arr(t.preferred).join('\n'), benefits: arr(t.benefits).join('\n'), eligibility: String(t.eligibility || ''),
    } : empty);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);
  const set = (k: keyof TranslationForm) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const save = async () => {
    if (!language) return;
    setBusy(true);
    setError(null);
    try {
      ctx.apply(await Hiring.saveTranslation(role.id, language, {
        title: form.title.trim(), summary: form.summary.trim(), eligibility: form.eligibility.trim(), responsibilities: cleanList(form.responsibilities),
        outcomes: cleanList(form.outcomes), requirements: cleanList(form.requirements), preferred: cleanList(form.preferred), benefits: cleanList(form.benefits),
      }));
      onClose();
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  const err = (f: string) => fieldError(error, f);
  return (
    <Sheet visible={!!language} onClose={onClose} title={language ? `${nameOf(meta?.languages, language, language)} translation` : 'Translation'} maxWidth={640}>
      <ScrollView style={{ maxHeight: 560 }} keyboardShouldPersistTaps="handled">
        <Text style={[styles.meta, { marginBottom: space.md }]}>Lists take one item per line. Anything left empty shows in the main language.</Text>
        <TextField label="Job title" required value={form.title} onChangeText={set('title')} maxLength={120} placeholder={role.title} error={err('title')} />
        <TextField label="Summary" optional value={form.summary} onChangeText={set('summary')} multiline maxLength={1200} error={err('summary')} />
        <TextField label="Responsibilities" optional value={form.responsibilities} onChangeText={set('responsibilities')} multiline error={err('responsibilities')} />
        <TextField label="Outcomes" optional value={form.outcomes} onChangeText={set('outcomes')} multiline error={err('outcomes')} />
        <TextField label="Essential qualifications" optional value={form.requirements} onChangeText={set('requirements')} multiline error={err('requirements')} />
        <TextField label="Preferred qualifications" optional value={form.preferred} onChangeText={set('preferred')} multiline error={err('preferred')} />
        <TextField label="Benefits" optional value={form.benefits} onChangeText={set('benefits')} multiline error={err('benefits')} />
        <TextField label="Who can apply" optional value={form.eligibility} onChangeText={set('eligibility')} multiline maxLength={600} error={err('eligibility')} />
        {error && !['title', 'summary', 'responsibilities', 'outcomes', 'requirements', 'preferred', 'benefits', 'eligibility'].some((f) => err(f)) ? (
          <Banner tone="error" text={errorMessage(error)} style={{ marginBottom: space.md }} />
        ) : null}
        <Button title="Save translation" onPress={save} loading={busy} disabled={form.title.trim().length < 2} />
      </ScrollView>
    </Sheet>
  );
}

// ---------------- Readiness ----------------

function ReadinessSection({ ctx }: { ctx: Ctx }) {
  const nav = useNavigation<any>();
  const r = ctx.role.readiness;
  const missing = ((r?.missing || []) as { field?: string; label?: string; message?: string }[]).map((m) => ({ field: m.field || '', label: m.label || m.message || m.field || '' }));
  const blockers = ((r?.blockers || []) as unknown[]).map(textOf).filter(Boolean);
  const warnings = ((r?.warnings || []) as unknown[]).map(textOf).filter(Boolean);
  const duplicates = r?.duplicates || [];
  const where = (message: string) => MESSAGE_SECTION.find(([re]) => re.test(message))?.[1];
  const label = (key: SectionKey) => SECTIONS.find((s) => s.key === key)?.label || key;
  const Item = ({ icon, color, text, section }: { icon: IconName; color: string; text: string; section?: SectionKey }) => (
    <View style={styles.checkItem}>
      <Ionicons name={icon} size={18} color={color} style={{ marginTop: 1 }} />
      <Text style={[styles.bodyText, { flex: 1 }]}>{text}</Text>
      {section ? (
        <Pressable onPress={() => ctx.go(section)} accessibilityRole="link" accessibilityLabel={`Go to ${label(section)} for: ${text}`} style={styles.goLink}>
          <Text style={styles.link}>{label(section)}</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.primaryText} />
        </Pressable>
      ) : null}
    </View>
  );
  return (
    <View style={{ gap: space.lg }}>
      {r?.ready ? (
        <Banner tone="success" title="Ready" text="Nothing is missing and nothing blocks this role. The check runs again when the role is submitted, approved, published or resumed." />
      ) : (
        <Banner tone="warning" title="Not ready yet" text="Fix what is missing and what blocks the role. The check runs again when the role is submitted, approved, published or resumed." />
      )}
      {ctx.dirtyKeys.length ? <Text style={styles.meta}>This reflects the saved role. Save your changes to update it.</Text> : null}
      {missing.length ? (
        <Panel>
          <PanelTitle title={`Missing (${missing.length})`} />
          {missing.map((m) => <Item key={m.field || m.label} icon="ellipse-outline" color={colors.danger} text={m.label} section={FIELD_SECTION[m.field]} />)}
        </Panel>
      ) : null}
      {blockers.length ? (
        <Panel>
          <PanelTitle title={`Blocking (${blockers.length})`} />
          {blockers.map((b) => <Item key={b} icon="close-circle-outline" color={colors.danger} text={b} section={where(b)} />)}
        </Panel>
      ) : null}
      {warnings.length ? (
        <Panel>
          <PanelTitle title={`Worth a look (${warnings.length})`} subtitle="These do not block the role." />
          {warnings.map((w) => <Item key={w} icon="alert-circle-outline" color={colors.warning} text={w} section={/duplicate/i.test(w) ? undefined : where(w)} />)}
        </Panel>
      ) : null}
      {duplicates.length ? (
        <Panel>
          <PanelTitle title="Possible duplicates" subtitle="Roles with the same title, partner and place. Approving or publishing asks you to confirm this is a separate opening." />
          {duplicates.map((d) => (
            <Pressable key={d.id} onPress={() => nav.push('ConsoleRole', { id: d.id })} accessibilityRole="link" style={({ hovered }: any) => [styles.dupRow, hovered && { backgroundColor: colors.primarySoft }]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.moreTitle}>{d.title}</Text>
                <Text style={styles.caption}>{d.ref} · {d.statusName || (ctx.meta?.roleStatuses || STATUS_NAMES)[d.status] || d.status}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.faint} />
            </Pressable>
          ))}
        </Panel>
      ) : null}
    </View>
  );
}

// ---------------- Preview ----------------

function PreviewSection({ ctx }: { ctx: Ctx }) {
  const { role } = ctx;
  const langs = [role.language, ...role.translations.map((t) => t.language)].filter((v, i, a) => !!v && a.indexOf(v) === i);
  const [lang, setLang] = useState(role.language);
  const preview = useLoad(() => Hiring.preview(role.id, lang && lang !== role.language ? lang : undefined), [role.id, lang, ctx.revision], { onFocus: false });
  const p = preview.data;
  const published = ['open', 'paused', 'closed'].includes(role.status) && !!role.publishedAt;
  const Block = ({ title, items }: { title: string; items: string[] }) => (items.length ? (
    <View style={{ gap: 6 }}>
      <Text style={styles.previewHeading} accessibilityRole="header">{title}</Text>
      <BulletList items={items} />
    </View>
  ) : null);
  return (
    <View style={{ gap: space.lg }}>
      <Banner tone="info" title="Preview"
        text={published ? 'The public page as candidates see it, without the apply button.' : 'This role is not published, so it has no public page yet. This is how the page will look once it is published.'} />
      {langs.length > 1 ? (
        <View style={styles.buttonRow} accessibilityLabel="Language">
          {langs.map((l) => (
            <Pressable key={l} onPress={() => setLang(l)} accessibilityRole="button" accessibilityState={{ selected: l === lang }} style={[styles.langChip, l === lang && styles.langChipOn]}>
              <Text style={[styles.langText, l === lang && { color: '#fff' }]}>{nameOf(ctx.meta?.languages, l, l)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {ctx.dirtyKeys.length ? <Text style={styles.meta}>The preview shows the saved role. Save your changes to see them here.</Text> : null}
      {preview.loading && !p ? <Panel><SkeletonList rows={4} /></Panel> : preview.error && !p ? <Panel><ErrorState message={preview.error} onRetry={preview.reload} /></Panel> : p ? (
        <Panel style={{ gap: space.lg, opacity: preview.loading ? 0.6 : 1 }}>
          <View style={{ gap: 6 }}>
            <Text style={styles.caption}>{[p.family?.name, p.team].filter(Boolean).join(' · ')}</Text>
            <Text style={styles.previewTitle} accessibilityRole="header">{p.title}</Text>
            {p.partner ? <Text style={styles.meta}>Hiring with {p.partner.name}</Text> : null}
            {published ? <StatusPill status={p.status} label={p.statusName} style={{ alignSelf: 'flex-start' }} /> : null}
          </View>
          <View style={{ gap: 6 }}>
            <MetaLine icon="location-outline" text={formatLocations(p.locations, 4) || 'Location to be added'} />
            <MetaLine icon="briefcase-outline" text={[p.workModeName, p.employmentTypeName, p.levelName].filter(Boolean).join(' · ')} />
            <PayText pay={p.pay} />
            <MetaLine icon="calendar-outline" text={p.deadline ? `Apply by ${formatDate(p.deadline)}` : 'No deadline yet'} />
          </View>
          {p.summary ? <Text style={styles.bodyText}>{p.summary}</Text> : null}
          <Block title="What you will do" items={p.responsibilities} />
          <Block title="What success looks like" items={p.outcomes} />
          <Block title="What you need" items={p.requirements} />
          <Block title="Good to have" items={p.preferred} />
          {p.skills.length ? (
            <View style={{ gap: 6 }}>
              <Text style={styles.previewHeading} accessibilityRole="header">Skills</Text>
              <Text style={styles.bodyText}>{p.skills.join(' · ')}</Text>
            </View>
          ) : null}
          <Block title="Benefits" items={p.benefits} />
          {p.eligibility ? (
            <View style={{ gap: 6 }}>
              <Text style={styles.previewHeading} accessibilityRole="header">Who can apply</Text>
              <Text style={styles.bodyText}>{p.eligibility}</Text>
            </View>
          ) : null}
          <KeyValueList items={[
            { label: 'Reports to', value: p.reportsTo }, { label: 'Expected hours', value: p.hours }, { label: 'Start', value: p.startTiming },
            { label: 'Contract duration', value: p.duration }, { label: 'Openings', value: p.openings ? String(p.openings) : '' }, { label: 'CV', value: p.cvRequired ? 'Required' : 'Optional' },
          ]} />
          {p.steps.length ? (
            <View style={{ gap: 6 }}>
              <Text style={styles.previewHeading} accessibilityRole="header">How we hire</Text>
              {p.steps.map((s, i) => <Text key={`${i}-${s}`} style={styles.bodyText}>{i + 1}. {s}</Text>)}
            </View>
          ) : null}
          {p.contactEmail ? <Text style={styles.meta}>Questions about the role: {p.contactEmail}</Text> : null}
          <View style={{ gap: 4 }}>
            <Button title="Apply" disabled full={false} onPress={() => undefined} accessibilityLabel="Apply, switched off in the preview" />
            <Text style={styles.caption}>Applying is switched off in the preview.</Text>
          </View>
        </Panel>
      ) : null}
    </View>
  );
}

// ---------------- Activity ----------------

function ActivitySection({ ctx }: { ctx: Ctx }) {
  const [page, setPage] = useState(1);
  const [kind, setKind] = useState('');
  const audit = useLoad(() => Hiring.audit({ roleId: ctx.role.id, page, pageSize: 20, action: kind || undefined }), [ctx.role.id, page, kind, ctx.revision], { onFocus: false });
  const names = ctx.meta?.roleStatuses || STATUS_NAMES;
  const lang = (k: string) => nameOf(ctx.meta?.languages, k, k);
  const KINDS = [{ key: '', label: 'Everything for this role' }, { key: 'role', label: 'Role changes' }, { key: 'pay', label: 'Pay' }];
  const describe = (a: AuditEntry): string | undefined => {
    const d = (a.detail || {}) as Record<string, unknown>;
    const note = typeof d.note === 'string' && d.note ? d.note : '';
    if (a.action === 'role.edit' && Array.isArray(d.changed)) return `Changed: ${(d.changed as string[]).map((c) => COLUMN_LABELS[c] || c.replace(/_/g, ' ')).join(', ')}`;
    if (a.action.startsWith('role.') && typeof d.from === 'string' && typeof d.to === 'string') return `${names[d.from] || d.from} → ${names[d.to] || d.to}${note ? `. Reason: ${note}` : ''}`;
    if (a.action === 'role.duplicate' && typeof d.copiedFrom === 'string') return `Copied from ${d.copiedFrom}`;
    if (a.action === 'pay.edit' && Array.isArray(d.ranges)) return `${plural(d.ranges.length, 'pay range', 'pay ranges')} saved`;
    if ((a.action === 'role.translation' || a.action === 'role.translation_remove') && typeof d.language === 'string') return lang(d.language);
    if (a.action === 'role.stages' && Array.isArray(d.stages)) return (d.stages as unknown[]).map(String).join(' → ');
    if (a.action === 'role.criteria' && Array.isArray(d.criteria)) return (d.criteria as unknown[]).map(String).join(', ');
    if (a.action === 'role.team' && Array.isArray(d.team)) return `${plural(d.team.length, 'person', 'people')} on the team`;
    return note || undefined;
  };
  const title = (action: string) => ACTION_NAMES[action] || (action.charAt(0).toUpperCase() + action.slice(1)).replace(/[._]/g, ' ');
  const items = (audit.data?.items || []).map((a) => ({ title: title(a.action), at: a.at, by: [a.actor?.name, a.actor?.roleName].filter(Boolean).join(', '), note: describe(a) }));
  return (
    <View style={{ gap: space.lg }}>
      <View style={styles.buttonRow} accessibilityLabel="Show">
        {KINDS.map((k) => (
          <Pressable key={k.key || 'all'} onPress={() => { setKind(k.key); setPage(1); }} accessibilityRole="button" accessibilityState={{ selected: k.key === kind }}
            style={[styles.langChip, k.key === kind && styles.langChipOn]}>
            <Text style={[styles.langText, k.key === kind && { color: '#fff' }]}>{k.label}</Text>
          </Pressable>
        ))}
      </View>
      {audit.loading && !audit.data ? <Panel><SkeletonList rows={4} /></Panel> : audit.error && !audit.data ? <Panel><ErrorState message={audit.error} onRetry={audit.reload} /></Panel> : !items.length ? (
        <EmptyState icon="time-outline" title="Nothing recorded yet" text="Changes to this role appear here, newest first." />
      ) : (
        <Panel style={{ opacity: audit.loading ? 0.6 : 1 }}>
          <Timeline items={items} />
          {audit.data ? <Pager page={audit.data.page} totalPages={audit.data.totalPages} onChange={setPage} label="Activity pages" /> : null}
        </Panel>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  meta: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.muted },
  caption: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  bodyText: { fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 22, color: colors.text },
  link: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.primaryText },
  groupLabel: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.muted, marginBottom: space.sm },
  sectionTitle: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 27, color: colors.text },
  panelTitle: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.text },
  backLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 36 },
  strip: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md },
  tabs: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: radius.card, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 38, paddingHorizontal: 12, borderRadius: radius.sm },
  tabOn: { backgroundColor: colors.primary },
  tabText: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.textSoft },
  tabTextOn: { color: '#fff' },
  dirtyDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.warning },
  countPill: { minWidth: 20, paddingHorizontal: 6, height: 20, borderRadius: 10, backgroundColor: colors.warningSoft, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: fonts.semibold, fontSize: 11.5, color: '#7A5418' },
  sectionList: { borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 60 },
  sectionBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  unsaved: { fontFamily: fonts.semibold, fontSize: 12, color: '#7A5418' },
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.sm, borderRadius: radius.sm, minHeight: 52 },
  moreTitle: { fontFamily: fonts.semibold, fontSize: 14.5, lineHeight: 20, color: colors.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg },
  readOnly: { marginBottom: space.lg, gap: 4 },
  roLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textSoft },
  roValue: { fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 21, color: colors.text },
  saveBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  saveBarOn: { borderColor: '#F1DDBB', backgroundColor: colors.warningSoft },
  bannerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md, flexWrap: 'wrap' },
  tag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  tagText: { fontFamily: fonts.semibold, fontSize: 12 },
  seat: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 6 },
  checkItem: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingVertical: 6 },
  goLink: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 28 },
  dupRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, paddingHorizontal: 4, borderRadius: radius.sm, minHeight: 48 },
  previewTitle: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 36, color: colors.text },
  previewHeading: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.text },
  langChip: { minHeight: 36, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, justifyContent: 'center' },
  langChipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  langText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
});
