import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius, space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { useLoad } from '../../hooks/useAsync';
import { Button, CheckRow, ConfirmDialog, EmptyState, ErrorState, Segmented, SelectField, Skeleton, TextField, UnderlineTabs, useToast } from '../../ui';
import { ApiError, errorMessage, Hiring, openFileLink } from '../../careers/api';
import { useCareers } from '../../careers/CareersContext';
import { fileSize, formatDate, formatDateTime, nameOf, timeAgo } from '../../careers/format';
import type { HistoryEntry, MessageTemplate, Scorecard, StaffApplication, StaffInterview, StaffMe, StaffMessage, StaffMeta } from '../../careers/types';
import { Banner, ConsoleLayout, KeyValueList, Panel, Section, StatusPill, Timeline, careersStyles, fieldError } from '../../careers/ui';
import {
  CANDIDATE_RESPONSE, CONFLICT_STATUS, ChoiceRow, ConflictQuestion, DOCUMENT_KIND, EMAIL_STATUS, Flag, GuardNotice, INTERVIEW_KINDS, INTERVIEW_STATUS,
  MANAGER_ROLES, MoveForm, PANEL_ROLES, RECRUITER_ROLES, conflictIds, deviceZone, interviewModes, interviewWhen, openExternal, plural, refuse,
  stageTimeText, unfinishedParts, useGuarded, useMembers, utcToZoned, validZone, zoneOptions, zonedToUtc,
} from '../../careers/ui/pipeline-kit';
import { OfferTab } from './ApplicationOffer';

// ---------------- What GET /hiring/applications/:id sends ----------------
// (services/hiring/pipeline.js getApplication; a few fields differ from careers/types.ts)

type Background = { workAuthorisation: string; noticePeriod: string; availability: string; education: string; employment: string; publications: string; certifications: string };
type Candidate = {
  name: string; country?: string; timezone?: string; links?: string[]; experience?: string; email?: string; phone?: string; adjustments?: string;
  background?: Background; payExpectation?: string;
};
const BACKGROUND_ROWS: [keyof Background, string][] = [
  ['workAuthorisation', 'Right to work where the role is based'], ['noticePeriod', 'When they could start'], ['availability', 'Availability'],
  ['education', 'Education'], ['employment', 'Work history'], ['publications', 'Research and publications'], ['certifications', 'Certifications'],
];
type Seat = { memberId: string; name: string; conflict: string; conflictNote?: string };
type Interview = Omit<StaffInterview, 'panel'> & { panel: Seat[] };
type Message = StaffMessage & { author?: string };
type Card = Scorecard & { recommendationName?: string };
type Decision = { code?: string; outcome?: string; reason?: string; reasonName?: string; note?: string; by?: string; at?: string | null };
type Duplicate = { id: string; ref: string; status: string; reason?: string };
type App = Omit<StaffApplication, 'candidate' | 'stage' | 'daysInStage' | 'decision' | 'conflictQuestion' | 'interviews' | 'messages' | 'scorecards' | 'myScorecards' | 'duplicates'> & {
  /** Only `name` while the details are hidden (panel member before the conflict question, auditor, erased). */
  candidate: Candidate;
  stage: StaffApplication['stage'] | null;
  daysInStage: number | null;
  decision: Decision | null;
  conflictQuestion: unknown[];
  interviews: Interview[];
  messages: Message[];
  scorecards: Card[];
  myScorecards: Card[];
  duplicates: Duplicate[];
};
const asApp = (a: StaffApplication): App => a as unknown as App;
type Saved = (res: StaffApplication) => void;
type Members = ReturnType<typeof useMembers>;

type TabKey = 'overview' | 'timeline' | 'notes' | 'interviews' | 'scorecards' | 'messages' | 'offer' | 'decision';
type Draft = { subject: string; body: string; templateKey: string };
const EMPTY_DRAFT: Draft = { subject: '', body: '', templateKey: '' };

const RESTRICTED_TEXT = 'The candidate asked us to restrict the use of their data. Stage moves, decisions, interview scheduling and messages are paused until a privacy administrator lifts the restriction.';
const ERASED_TEXT = "This candidate's personal data has been erased. A record without personal data stays: the reference, role, status, stage, dates and the history without notes.";
const STATUS_NAMES: Record<string, string> = { active: 'In progress', hired: 'Hired', not_selected: 'Not selected', offer_declined: 'Offer declined', withdrawn: 'Withdrawn' };

const kindName = (k: string) => INTERVIEW_KINDS.find((x) => x.key === k)?.name || 'Interview';
/** The API sends the candidate's details (links among them) only to people who may see them. */
const showsCandidate = (a: App) => Array.isArray(a.candidate.links);
const msgBody = (d: Draft) => ({ subject: d.subject.trim(), body: d.body.trim(), ...(d.templateKey ? { templateKey: d.templateKey } : {}) });
const nextText = (a: App) => [a.nextAction, a.nextActionAt ? `by ${formatDate(a.nextActionAt)}` : ''].filter(Boolean).join(' · ');

/** The API's rules for a message that is sent (services/hiring/messages.js cleanMessage), checked first on the device. */
function messageProblem(d: Draft, exempt: string[] = []): ApiError | null {
  const subject = d.subject.trim();
  const body = d.body.trim();
  if (subject.length < 3) return refuse('Write a subject of at least 3 characters', 'subject');
  if (body.length < 10) return refuse('Write a message of at least 10 characters', 'message');
  if (unfinishedParts(subject, body).some((p) => !exempt.includes(p))) return refuse('Replace the text in [square brackets] before sending.', 'message');
  return null;
}

/**
 * ConsoleApplication (/careers/console/applications/:id): one application for the people working on
 * it. The header says where it stands and who owns it; the tabs hold the candidate's details, the
 * history, notes, interviews, scorecards, messages, and the stage and decision controls.
 *
 * People decide. Nothing on this page adds up scores or orders candidates by them.
 */
export function ConsoleApplication({ route, navigation }: any) {
  const id = String(route.params?.id || '');
  const { staff, can } = useCareers();
  const app = useLoad<App | null>(() => (staff && id ? Hiring.application(id).then(asApp) : Promise.resolve(null)), [id, staff?.actor.id]);
  const meta = useLoad<StaffMeta | null>(() => (staff ? Hiring.meta() : Promise.resolve(null)), [staff?.actor.id], { onFocus: false });
  const viewer = can('applications.view');
  const data = app.data && app.data.id === id ? app.data : null;

  const hiddenForPanel = !!data && !showsCandidate(data) && staff?.actor.scope === 'panel' && !data.erased;
  const title = !data ? 'Application' : hiddenForPanel ? `Application ${data.ref}` : data.candidate.name || `Application ${data.ref}`;
  const subtitle = data ? [title.includes(data.ref) ? '' : data.ref, data.role.title, data.role.ref].filter(Boolean).join(' · ') : undefined;
  const actions = data && viewer ? (
    <>
      <Button title="Pipeline board" icon="albums-outline" variant="ghost" size="sm" full={false} onPress={() => navigation.navigate('ConsoleBoard', { roleId: data.role.id })} />
      {can('roles.view') ? <Button title="Role" icon="briefcase-outline" variant="ghost" size="sm" full={false} onPress={() => navigation.navigate('ConsoleRole', { id: data.role.id })} /> : null}
    </>
  ) : undefined;

  return (
    <ConsoleLayout section={viewer ? 'applications' : 'interviews'} title={title} subtitle={subtitle} actions={actions}
      back={viewer ? { screen: 'ConsoleApplications', label: 'Applications' } : { screen: 'ConsoleInterviews', label: 'Your interviews' }}>
      {(s) => {
        if (!id) {
          return <EmptyState icon="document-text-outline" title="No application chosen" text="Open an application from the list or from your interviews." />;
        }
        if (!data) {
          if (app.error && !app.loading) return <ErrorState message={app.error} onRetry={app.reload} />;
          return <PageSkeleton />;
        }
        return (
          <ApplicationBody key={data.id} staff={s} app={data} setApp={(a) => app.setData(a)} loadError={app.error} reload={app.reload}
            meta={meta.data} route={route} navigation={navigation} />
        );
      }}
    </ConsoleLayout>
  );
}

function PageSkeleton() {
  return (
    <View style={{ gap: space.md }} accessibilityLabel="Loading the application">
      <Skeleton height={110} radius={12} />
      <Skeleton height={40} width="70%" />
      <Skeleton height={180} radius={12} />
      <Skeleton height={140} radius={12} />
    </View>
  );
}

function ApplicationBody({ staff, app, setApp, loadError, reload, meta, route, navigation }: {
  staff: StaffMe; app: App; setApp: (a: App) => void; loadError: string | null; reload: () => void; meta: StaffMeta | null; route: any; navigation: any;
}) {
  const { width } = useLayout();
  const twoCol = width >= 1200;
  const toast = useToast();
  const [roleFilled, setRoleFilled] = useState(false);
  const viewer = staff.permissions.includes('applications.view');
  const staffView = viewer && staff.actor.role !== 'auditor';
  const members = useMembers(staff, app.role.id, app.can.manage && app.status === 'active' && !app.erased);
  const saved: Saved = (res) => setApp(asApp(res));
  const statusName = (s: string) => meta?.applicationStatuses?.[s] || STATUS_NAMES[s] || s;

  /** After a conflict answer: a declared conflict can end this person's access (404). */
  const refetch = async () => {
    try {
      setApp(asApp(await Hiring.application(app.id)));
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        toast.show('You no longer have access to this application.', 'info');
        navigation.navigate(viewer ? 'ConsoleApplications' : 'ConsoleInterviews');
      } else reload();
    }
  };

  const tabs: { key: TabKey; label: string }[] = [{ key: 'overview', label: 'Overview' }];
  if (viewer) tabs.push({ key: 'timeline', label: 'Timeline' });
  if (staffView) tabs.push({ key: 'notes', label: app.notes.length ? `Notes (${app.notes.length})` : 'Notes' });
  tabs.push({ key: 'interviews', label: app.interviews.length ? `Interviews (${app.interviews.length})` : 'Interviews' });
  tabs.push({ key: 'scorecards', label: 'Scorecards' });
  if (staffView) tabs.push({ key: 'messages', label: 'Messages' });
  if (viewer && (app.offers?.length || app.stage?.kind === 'offer')) tabs.push({ key: 'offer', label: 'Offer' });
  if (viewer) tabs.push({ key: 'decision', label: 'Stage and decision' });
  const asked = String(route.params?.tab || '') as TabKey;
  const tab: TabKey = tabs.some((t) => t.key === asked) ? asked : 'overview';
  const setTab = (t: TabKey) => navigation.setParams({ tab: t === 'overview' ? undefined : t });

  const waiting = conflictIds(app);
  const banners = (
    <>
      {loadError ? <Banner tone="error" text={`The latest changes could not be loaded: ${loadError}`} action="Retry" onAction={reload} style={{ marginBottom: space.md }} /> : null}
      {app.erased ? <Banner tone="info" title="Personal data erased" text={ERASED_TEXT} style={{ marginBottom: space.md }} /> : null}
      {app.restricted ? <Banner tone="warning" title="Processing is restricted" text={RESTRICTED_TEXT} style={{ marginBottom: space.md }} /> : null}
      {waiting.map((iid) => {
        const i = app.interviews.find((x) => x.id === iid);
        return (
          <ConflictQuestion key={iid} interviewId={iid} title={i ? `${i.title} (${kindName(i.kind).toLowerCase()})` : 'Interview'}
            when={i ? interviewWhen(i.startsAt, i.timezone).main : undefined}
            onAnswered={(a) => { toast.show(a === 'none' ? 'Thank you. Your answer is recorded.' : 'Conflict declared. The recruiter has been told.'); refetch(); }} />
        );
      })}
      {roleFilled ? (
        <Banner tone="success" title="Every opening is filled" style={{ marginBottom: space.md }}
          text="With this hire, every opening for this role is filled. The role stays open until someone closes it."
          action={staff.permissions.includes('roles.view') ? 'Open the role' : undefined} onAction={() => navigation.navigate('ConsoleRole', { id: app.role.id })} />
      ) : null}
      {app.duplicates.length ? (
        <Banner tone="info" title="Possibly the same person" style={{ marginBottom: space.md }}
          text="These applications to the same role share a phone number or a file. Check before you act: nothing is decided from this.">
          <View style={{ gap: 6, marginTop: space.sm }}>
            {app.duplicates.map((d) => (
              <Pressable key={d.id} onPress={() => navigation.push('ConsoleApplication', { id: d.id })} accessibilityRole="link" accessibilityLabel={`Open application ${d.ref}`}>
                {({ hovered }: any) => (
                  <Text style={[careersStyles.link, hovered && { textDecorationLine: 'underline' }]}>
                    {[d.ref, statusName(d.status), d.reason].filter(Boolean).join(' · ')}
                  </Text>
                )}
              </Pressable>
            ))}
          </View>
        </Banner>
      ) : null}
    </>
  );

  const summary = <Summary app={app} staff={staff} members={members} onSaved={saved} twoCol={twoCol} />;
  const content = (
    <View>
      <UnderlineTabs options={tabs} value={tab} onChange={setTab} style={{ marginBottom: space.lg }} />
      {tab === 'overview' ? <OverviewTab app={app} staff={staff} /> : null}
      {tab === 'timeline' ? <TimelineTab app={app} statusName={statusName} /> : null}
      {tab === 'notes' ? <NotesTab app={app} onSaved={saved} /> : null}
      {tab === 'interviews' ? <InterviewsTab app={app} staff={staff} meta={meta} members={members} onSaved={saved} /> : null}
      {tab === 'scorecards' ? <ScorecardsTab app={app} staff={staff} meta={meta} onSaved={saved} /> : null}
      {tab === 'messages' ? <MessagesTab app={app} onSaved={saved} /> : null}
      {tab === 'offer' ? (
        <OfferTab app={app} meta={meta} onSaved={saved} onReload={reload} onOpenDecision={() => setTab('decision')}
          readOnly={staff.actor.role === 'auditor' ? 'Your hiring role can view this application but not change it.' : ''} />
      ) : null}
      {tab === 'decision' ? <DecisionTab app={app} staff={staff} meta={meta} onSaved={saved} onReload={reload} onRoleFilled={() => setRoleFilled(true)} /> : null}
    </View>
  );

  return (
    <View>
      {banners}
      {twoCol ? (
        <View style={{ flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' }}>
          <View style={{ flex: 1, minWidth: 0 }}>{content}</View>
          <View style={{ width: 340 }}>{summary}</View>
        </View>
      ) : (
        <View>{summary}{content}</View>
      )}
    </View>
  );
}

// ---------------- Header: where it stands and who owns it ----------------

function Facts({ items }: { items: { label: string; value?: React.ReactNode }[] }) {
  const shown = items.filter((i) => i.value !== undefined && i.value !== null && i.value !== '');
  return (
    <View style={{ gap: space.md }}>
      {shown.map((i) => (
        <View key={i.label} style={{ gap: 2 }}>
          <Text style={styles.factLabel}>{i.label}</Text>
          {typeof i.value === 'string' || typeof i.value === 'number' ? <Text style={styles.value} selectable>{i.value}</Text> : i.value}
        </View>
      ))}
    </View>
  );
}

function Summary({ app, staff, members, onSaved, twoCol }: { app: App; staff: StaffMe; members: Members; onSaved: Saved; twoCol: boolean }) {
  const toast = useToast();
  const assign = useGuarded();
  const next = useGuarded();
  const staffView = staff.permissions.includes('applications.view') && staff.actor.role !== 'auditor';
  const editable = app.can.manage && app.status === 'active' && !app.erased;
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState(app.nextAction || '');
  const [due, setDue] = useState(app.nextActionAt || '');
  useEffect(() => { setAction(app.nextAction || ''); setDue(app.nextActionAt || ''); }, [app.nextAction, app.nextActionAt]);
  const time = stageTimeText(app.daysInStage, app.stage?.targetDays);
  const editors = editable && (twoCol || open);
  const changed = action.trim() !== (app.nextAction || '') || due.trim() !== (app.nextActionAt || '');

  const people = (roles: string[], current: { id: string; name: string } | null) => {
    const list = members.items.filter((m) => roles.includes(m.role)).map((m) => ({ value: m.id, label: m.name, description: m.roleName }));
    if (current && !list.some((o) => o.value === current.id)) list.unshift({ value: current.id, label: current.name || 'Assigned person', description: 'Assigned now' });
    return [{ value: '', label: 'Not assigned', description: '' }, ...list];
  };
  const setPerson = (field: 'recruiterId' | 'managerId', value: string) => assign.run(async () => {
    const res = await Hiring.updateApplication(app.id, { [field]: value || null });
    onSaved(res);
    toast.show(value ? 'Assignment saved' : 'Assignment removed');
  });
  const saveNext = () => next.run(async () => {
    const d = due.trim();
    if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw refuse('Enter the date as YYYY-MM-DD', 'nextActionAt');
    const res = await Hiring.updateApplication(app.id, { nextAction: action.trim(), nextActionAt: d || null });
    onSaved(res);
    toast.show('Next action saved');
  });

  return (
    <Panel style={{ marginBottom: space.lg }}>
      <View style={[styles.row, { marginBottom: space.md }]}>
        <StatusPill kind="application" status={app.status} label={app.statusName} />
        {app.overdue ? <Flag label="Past the stage target" tone="danger" icon="time-outline" /> : null}
        {app.restricted ? <Flag label="Processing restricted" tone="warning" icon="lock-closed-outline" /> : null}
        {app.erased ? <Flag label="Data erased" tone="muted" /> : null}
      </View>
      <Facts items={[
        { label: 'Stage', value: app.stage ? [app.stage.name, time].filter(Boolean).join(' · ') : 'No stage' },
        { label: 'Submitted', value: formatDate(app.submittedAt) },
        { label: 'Source', value: app.source },
        { label: 'Closed', value: formatDate(app.closedAt) },
        { label: 'Data kept until', value: formatDate(app.retainUntil) },
        ...(editors ? [] : [
          { label: 'Recruiter', value: app.recruiter?.name || 'Not assigned' },
          { label: 'Hiring manager', value: app.manager?.name || 'Not assigned' },
          ...(staffView ? [{ label: 'Next action', value: nextText(app) || 'None set' }] : []),
        ]),
      ]} />
      {editors ? (
        <View style={{ marginTop: space.lg }}>
          <SelectField label="Recruiter" title="Recruiter" value={app.recruiter?.id || ''} options={people(RECRUITER_ROLES, app.recruiter)} placeholder="Not assigned"
            onChange={(v) => { if (v !== (app.recruiter?.id || '')) setPerson('recruiterId', v); }} error={fieldError(assign.error, 'recruiterId')} />
          <SelectField label="Hiring manager" title="Hiring manager" value={app.manager?.id || ''} options={people(MANAGER_ROLES, app.manager)} placeholder="Not assigned"
            onChange={(v) => { if (v !== (app.manager?.id || '')) setPerson('managerId', v); }} error={fieldError(assign.error, 'managerId')} />
          {members.loading ? <Text style={[careersStyles.caption, styles.under]}>Loading the hiring team</Text>
            : members.error ? <Text style={[careersStyles.caption, styles.under, { color: colors.danger }]}>The hiring team could not be loaded: {members.error}</Text>
              : members.source && members.source !== 'team' ? <Text style={[careersStyles.caption, styles.under]}>Showing this role's hiring team. To assign someone else, add them to the role's team first.</Text> : null}
          {assign.busy ? <Text style={[careersStyles.caption, { marginBottom: space.md }]} accessibilityLiveRegion="polite">Saving the assignment</Text> : null}
          <GuardNotice guard={assign} fields={['recruiterId', 'managerId']} />
          <TextField label="Next action" optional value={action} onChangeText={setAction} maxLength={200} placeholder="What happens next"
            error={fieldError(next.error, 'nextAction')} />
          <TextField label="Next action date" optional value={due} onChangeText={setDue} maxLength={10} placeholder="YYYY-MM-DD" autoCapitalize="none" autoCorrect={false}
            helper="Both are cleared when the application moves to another stage." error={fieldError(next.error, 'nextActionAt')} />
          <GuardNotice guard={next} fields={['nextAction', 'nextActionAt']} />
          <View style={styles.actions}>
            <Button title="Save next action" size="sm" full={false} loading={next.busy} disabled={!changed} onPress={saveNext} />
          </View>
        </View>
      ) : null}
      {editable && !twoCol ? (
        <Button title={open ? 'Close the editor' : 'Change assignment or next action'} icon={open ? 'chevron-up' : 'create-outline'} variant="ghost" size="sm" full={false}
          onPress={() => setOpen((v) => !v)} style={{ marginTop: space.md, alignSelf: 'flex-start' }} />
      ) : null}
    </Panel>
  );
}

// ---------------- Overview ----------------

function OverviewTab({ app, staff }: { app: App; staff: StaffMe }) {
  const toast = useToast();
  const [opening, setOpening] = useState('');
  const [cvUrl, setCvUrl] = useState('');
  const c = app.candidate;
  if (!showsCandidate(app)) {
    const text = app.erased ? ERASED_TEXT
      : staff.actor.role === 'auditor' ? "Auditors see an application's reference, stages and history, not the candidate's details or files."
        : "Answer the conflict-of-interest question at the top of this page to see the candidate's details.";
    return <EmptyState icon="eye-off-outline" title="Candidate details are hidden" text={text} />;
  }
  const open = async (docId: string) => {
    setOpening(docId);
    try {
      const { url } = await Hiring.documentLink(app.id, docId);
      await openFileLink(url);
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      setOpening('');
    }
  };
  const openCv = async () => {
    setOpening('cv');
    try {
      const { url } = await Hiring.cvLink(app.id);
      setCvUrl(url);
      await openExternal(url);
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      setOpening('');
    }
  };
  const links = c.links || [];
  return (
    <View>
      <Section title="Candidate">
        <Panel>
          <KeyValueList items={[
            { label: 'Name', value: c.name },
            { label: 'Email', value: c.email },
            { label: 'Phone', value: c.phone },
            { label: 'Country', value: c.country },
            { label: 'Time zone', value: c.timezone },
          ]} />
          {app.contactHidden ? <Text style={[careersStyles.caption, { marginTop: space.md }]}>Email and phone are shown only to people whose hiring role can view applications.</Text> : null}
        </Panel>
      </Section>

      <Section title="Experience">
        <Panel><Text style={styles.pre} selectable>{c.experience || 'The candidate did not add a summary of their experience.'}</Text></Panel>
      </Section>

      {c.background ? (
        <Section title="Background">
          <Panel style={{ gap: space.md }}>
            {BACKGROUND_ROWS.map(([k, label]) => (
              <View key={k} style={{ gap: 2 }}>
                <Text style={careersStyles.label}>{label}</Text>
                <Text style={[styles.pre, !c.background?.[k] && { color: colors.faint }]} selectable>{c.background?.[k] || 'Not given'}</Text>
              </View>
            ))}
          </Panel>
        </Section>
      ) : null}

      {links.length ? (
        <Section title="Links">
          <Panel style={{ gap: space.sm }}>
            {links.map((url) => (/^https?:\/\//i.test(url) ? (
              <Pressable key={url} onPress={() => openExternal(url)} accessibilityRole="link" accessibilityLabel={`Open ${url}`}>
                {({ hovered }: any) => <Text style={[careersStyles.link, hovered && { textDecorationLine: 'underline' }]} numberOfLines={2}>{url}</Text>}
              </Pressable>
            ) : <Text key={url} style={styles.value} selectable>{url}</Text>))}
          </Panel>
        </Section>
      ) : null}

      {app.answers.length ? (
        <Section title="Answers">
          <Panel style={{ gap: space.md }}>
            {app.answers.map((a, i) => (
              <View key={`${i}-${a.question}`} style={{ gap: 2 }}>
                <Text style={careersStyles.label}>{a.question}</Text>
                <Text style={styles.pre} selectable>{a.type === 'yes_no' ? (a.value === 'yes' ? 'Yes' : a.value === 'no' ? 'No' : a.value || 'No answer') : a.value || 'No answer'}</Text>
              </View>
            ))}
          </Panel>
        </Section>
      ) : null}

      {c.payExpectation ? (
        <Section title="Pay expectations" subtitle="Shown only to people who manage applications, not to interview panels.">
          <Panel><Text style={styles.pre} selectable>{c.payExpectation}</Text></Panel>
        </Section>
      ) : null}

      {c.adjustments ? (
        <Section title="Adjustments requested" subtitle="Shown only to people who manage applications, so the process can be arranged.">
          <Panel><Text style={styles.pre} selectable>{c.adjustments}</Text></Panel>
        </Section>
      ) : null}

      <Section title="CV" subtitle="The candidate shared their CV as a link to their own cloud storage. Opening it is recorded in the audit log.">
        {app.cv ? (
          <Panel style={styles.fileRow}>
            <View style={{ flex: 1, minWidth: 180 }}>
              <Text style={styles.strong}>{app.cv.service ? `CV in ${app.cv.service}` : 'CV link'}</Text>
              <Text style={careersStyles.caption} numberOfLines={2}>{app.cv.host}</Text>
              {cvUrl ? (
                <Pressable onPress={() => openExternal(cvUrl)} accessibilityRole="link" accessibilityLabel="Open the CV link again" style={{ marginTop: 6 }}>
                  {({ hovered }: any) => <Text style={[careersStyles.link, hovered && { textDecorationLine: 'underline' }]} numberOfLines={2}>{cvUrl}</Text>}
                </Pressable>
              ) : null}
            </View>
            <Button title="Open CV" icon="open-outline" variant="outline" size="sm" full={false} loading={opening === 'cv'} onPress={openCv}
              accessibilityLabel={app.cv.service ? `Open the CV in ${app.cv.service}` : 'Open the CV link'} />
          </Panel>
        ) : <Text style={careersStyles.meta}>No CV link was added to this application.</Text>}
        {app.cv ? <Text style={[careersStyles.caption, { marginTop: space.sm }]}>If the file asks you to request access, message the candidate and ask them to share it so anyone with the link can view it.</Text> : null}
      </Section>

      <Section title="Files" subtitle="Files uploaded before CV links. A file opens with a link that works for two minutes. Opening a file is recorded in the audit log.">
        {app.documents.length ? (
          <View style={{ gap: space.sm }}>
            {app.documents.map((d) => (
              <Panel key={d.id} style={styles.fileRow}>
                <View style={{ flex: 1, minWidth: 180 }}>
                  <Text style={styles.strong}>{DOCUMENT_KIND[d.kind] || d.kind}</Text>
                  <Text style={careersStyles.caption} numberOfLines={2}>{[d.filename, d.type, fileSize(d.sizeBytes), formatDate(d.createdAt)].filter(Boolean).join(' · ')}</Text>
                  {!d.scanned ? <View style={{ marginTop: 6 }}><Flag label="Not virus-scanned" tone="warning" icon="alert-circle-outline" /></View> : null}
                </View>
                <Button title="Open" icon="open-outline" variant="outline" size="sm" full={false} loading={opening === d.id} onPress={() => open(d.id)}
                  accessibilityLabel={`Open ${DOCUMENT_KIND[d.kind] || d.kind}: ${d.filename}`} />
              </Panel>
            ))}
          </View>
        ) : <Text style={careersStyles.meta}>No files were added to this application.</Text>}
      </Section>
    </View>
  );
}

// ---------------- Timeline ----------------

const OFFER_HISTORY: Record<string, string> = {
  draft: 'Offer prepared', pending: 'Offer sent for approval', approved: 'Offer approved', rejected: 'Offer sent back for changes', extended: 'Offer sent to the candidate',
  waitlisted: 'Offer put on the waitlist for a seat', accepted: 'Offer accepted', declined: 'Offer declined', withdrawn: 'Offer withdrawn', expired: 'Offer lapsed: no reply by the date',
};

function historyTitle(h: HistoryEntry, statusName: (s: string) => string) {
  switch (h.type) {
    case 'submitted': return h.to ? `Application submitted · ${h.to}` : 'Application submitted';
    case 'stage': return h.from ? `Moved from ${h.from} to ${h.to}` : `Moved to ${h.to}`;
    case 'decision': return `Decision: ${statusName(h.toStatus)}`;
    case 'reopened': return h.to ? `Decision reopened · back in ${h.to}` : 'Decision reopened';
    case 'interview': return 'Interview or assessment scheduled';
    case 'withdrawn': return 'Application withdrawn';
    case 'erased': return 'Personal data erased';
    case 'offer': return OFFER_HISTORY[h.toStatus] || 'Offer';
    default: return h.type;
  }
}

function TimelineTab({ app, statusName }: { app: App; statusName: (s: string) => string }) {
  if (!app.history.length) return <EmptyState icon="time-outline" title="No history yet" text="Stage moves, interviews and decisions appear here." />;
  const items = app.history.map((h, i) => ({
    title: historyTitle(h, statusName), at: h.at, by: h.by, note: h.note,
    tone: (i === app.history.length - 1 ? 'current' : 'done') as 'current' | 'done',
  }));
  return <Panel><Timeline items={items} /></Panel>;
}

// ---------------- Notes ----------------

function NotesTab({ app, onSaved }: { app: App; onSaved: Saved }) {
  const toast = useToast();
  const guard = useGuarded();
  const [body, setBody] = useState('');
  const allowed = app.can.note && !app.erased;
  const why = app.erased ? "Notes cannot be added after the candidate's data is erased." : 'Your hiring role cannot add notes.';
  const add = () => guard.run(async (confirm) => {
    const text = body.trim();
    if (text.length < 2) throw refuse('Write a note of at least 2 characters', 'note');
    const res = await Hiring.addNote(app.id, { body: text, ...(confirm ? { confirmWording: true } : {}) });
    onSaved(res);
    setBody('');
    toast.show('Note added');
  });
  return (
    <View>
      {allowed ? (
        <Panel style={{ marginBottom: space.lg }}>
          <TextField label="Add a note" value={body} onChangeText={(v) => { setBody(v); if (guard.wording) guard.dismiss(); }} multiline maxLength={3000} counter={3000}
            helper="Keep notes to the job and the evidence. A full copy of the candidate's data, which they can ask for, includes notes." error={fieldError(guard.error, 'note')} />
          <GuardNotice guard={guard} fields={['note']} />
          <View style={styles.actions}>
            <Button title="Add note" full={false} loading={guard.busy} disabled={body.trim().length < 2} onPress={add} />
          </View>
        </Panel>
      ) : <Text style={[careersStyles.meta, { marginBottom: space.lg }]}>{why}</Text>}
      {app.notes.length ? (
        <View style={{ gap: space.sm }} accessibilityRole="list">
          {app.notes.map((n) => (
            <Panel key={n.id}>
              <Text style={careersStyles.caption}>{[n.author || 'Former colleague', formatDateTime(n.at)].filter(Boolean).join(' · ')}</Text>
              <Text style={[styles.pre, { marginTop: 4 }]} selectable>{n.body}</Text>
            </Panel>
          ))}
        </View>
      ) : <EmptyState icon="document-text-outline" title="No notes yet" text="Notes are for the hiring team: what you checked, what you learned, and why." />}
    </View>
  );
}

// ---------------- Messages to the candidate (shared by several forms) ----------------

function MessageFields({ appId, canTemplates, value, onChange, error, suggest, exempt = [], note }: {
  appId: string; canTemplates: boolean; value: Draft; onChange: (d: Draft) => void; error?: unknown; suggest?: string; exempt?: string[]; note?: string;
}) {
  const [templates, setTemplates] = useState<MessageTemplate[] | null>(null);
  const [loadError, setLoadError] = useState('');
  useEffect(() => {
    if (!canTemplates) return undefined;
    let live = true;
    Hiring.messageTemplatesFor(appId)
      .then((r) => { if (live) setTemplates(r.items); })
      .catch((e) => { if (live) setLoadError(errorMessage(e)); });
    return () => { live = false; };
  }, [appId, canTemplates]);
  const options = useMemo(() => {
    const list = (templates || []).map((t) => ({ value: t.key, label: t.key === suggest ? `${t.name} (suggested)` : t.name }));
    const at = list.findIndex((o) => o.value === suggest);
    if (at > 0) list.unshift(...list.splice(at, 1));
    return list;
  }, [templates, suggest]);
  const unfinished = unfinishedParts(value.subject, value.body).filter((p) => !exempt.includes(p));
  const pick = (key: string) => {
    const t = templates?.find((x) => x.key === key);
    if (t) onChange({ subject: t.subject, body: t.body, templateKey: t.key });
  };
  return (
    <View>
      {canTemplates ? (
        templates ? (options.length ? (
          <SelectField label="Start from a template" optional title="Templates" value={value.templateKey} options={options} placeholder="Choose a template" onChange={pick} />
        ) : null) : loadError ? (
          <Text style={[careersStyles.caption, { marginBottom: space.md }]}>Templates could not be loaded: {loadError}</Text>
        ) : <Skeleton height={48} style={{ marginBottom: space.lg }} />
      ) : null}
      <TextField label="Subject" value={value.subject} onChangeText={(v) => onChange({ ...value, subject: v })} maxLength={160} error={fieldError(error, 'subject')} />
      <TextField label="Message" value={value.body} onChangeText={(v) => onChange({ ...value, body: v })} multiline maxLength={5000} counter={5000}
        helper={note} error={fieldError(error, 'message')} />
      {unfinished.length ? (
        <Banner tone="warning" title="Finish the message before it is sent" style={{ marginBottom: space.md }}
          text={`Replace the text in square brackets: ${unfinished.join(', ')}`} />
      ) : null}
    </View>
  );
}

// ---------------- Interviews ----------------

function InterviewsTab({ app, staff, meta, members, onSaved }: { app: App; staff: StaffMe; meta: StaffMeta | null; members: Members; onSaved: Saved }) {
  const [form, setForm] = useState('');
  const viewer = staff.permissions.includes('applications.view');
  const canManage = app.can.manage && !app.erased;
  const canSchedule = canManage && app.status === 'active' && !app.restricted;
  const why = !app.can.manage ? 'Your hiring role cannot schedule interviews.'
    : app.erased ? "Interviews cannot be scheduled after the candidate's data is erased."
      : app.status !== 'active' ? `This application is closed (${app.statusName.toLowerCase()}), so no new interviews can be scheduled.`
        : app.restricted ? 'Scheduling is paused while processing is restricted.' : '';
  const done = (res: StaffApplication) => { onSaved(res); setForm(''); };
  return (
    <View>
      {form === 'new' ? (
        <InterviewForm app={app} meta={meta} members={members} onDone={done} onCancel={() => setForm('')} />
      ) : canSchedule ? (
        <View style={[styles.row, { marginBottom: space.lg }]}>
          <Button title="Schedule an interview or assessment" icon="add" full={false} onPress={() => setForm('new')} />
        </View>
      ) : viewer && why ? <Text style={[careersStyles.meta, { marginBottom: space.lg }]}>{why}</Text> : null}

      {!app.interviews.length ? (
        <EmptyState icon="calendar-outline" title="No interviews yet" text="Interviews and assessments for this application appear here." />
      ) : app.interviews.map((i) => (form === i.id ? (
        <InterviewForm key={i.id} app={app} meta={meta} members={members} existing={i} onDone={done} onCancel={() => setForm('')} />
      ) : (
        <InterviewCard key={i.id} interview={i} app={app} staff={staff} canManage={canManage} onEdit={() => setForm(i.id)} onSaved={onSaved} />
      )))}
    </View>
  );
}

const STATUS_STEPS: Record<string, { title: string; message: string; confirm: string; done: string }> = {
  cancelled: { title: 'Cancel this interview?', message: 'The candidate and the panel are told that it is cancelled. This cannot be undone.', confirm: 'Cancel the interview', done: 'Interview cancelled' },
  completed: { title: 'Mark it as completed?', message: 'This closes the interview. Nobody is notified.', confirm: 'Mark as completed', done: 'Marked as completed' },
  no_show: { title: 'Record a no-show?', message: 'This records that the candidate did not attend and closes the interview. Nobody is notified.', confirm: 'Record a no-show', done: 'No-show recorded' },
};

function InterviewCard({ interview: i, app, staff, canManage, onEdit, onSaved }: {
  interview: Interview; app: App; staff: StaffMe; canManage: boolean; onEdit: () => void; onSaved: Saved;
}) {
  const toast = useToast();
  const guard = useGuarded();
  const [step, setStep] = useState('');
  const when = interviewWhen(i.startsAt, i.timezone);
  const scheduled = i.status === 'scheduled';
  const started = (Date.parse(i.startsAt) || 0) <= Date.now();
  const facts = [kindName(i.kind), i.modeName, i.durationMin ? plural(i.durationMin, 'minute') : ''].filter(Boolean).join(' · ');
  const close = (status: string) => guard.run(async () => {
    const res = await Hiring.updateInterview(i.id, { status });
    onSaved(res);
    toast.show(STATUS_STEPS[status]?.done || 'Saved');
  });
  const current = STATUS_STEPS[step];
  return (
    <Panel style={{ marginBottom: space.md }}>
      <View style={styles.row}>
        <Text style={[careersStyles.h3, { flexShrink: 1 }]} accessibilityRole="header">{i.title}</Text>
        <Flag label={INTERVIEW_STATUS[i.status] || i.status} tone={scheduled ? 'info' : i.status === 'completed' ? 'success' : 'muted'} />
      </View>
      <Text style={[styles.value, { marginTop: 4 }]}>{when.main}</Text>
      {when.local ? <Text style={careersStyles.caption}>Your time: {when.local}</Text> : null}
      {facts ? <Text style={careersStyles.caption}>{facts}</Text> : null}
      {i.location ? (
        <View style={{ marginTop: space.sm }}>
          <Text style={careersStyles.label}>Where or how to join</Text>
          {/^https?:\/\//i.test(i.location) ? (
            <Pressable onPress={() => openExternal(i.location)} accessibilityRole="link" accessibilityLabel={`Open ${i.location}`}>
              <Text style={careersStyles.link} numberOfLines={2}>{i.location}</Text>
            </Pressable>
          ) : <Text style={styles.value} selectable>{i.location}</Text>}
        </View>
      ) : null}
      {i.instructions ? (
        <View style={{ marginTop: space.sm }}>
          <Text style={careersStyles.label}>Instructions for the candidate</Text>
          <Text style={styles.pre} selectable>{i.instructions}</Text>
        </View>
      ) : null}
      {scheduled ? <Text style={[careersStyles.meta, { marginTop: space.sm }]}>{CANDIDATE_RESPONSE[i.candidateResponse] || i.candidateResponse}</Text> : null}
      {i.candidateNote ? <Text style={[styles.pre, { marginTop: 2 }]} selectable>The candidate wrote: {i.candidateNote}</Text> : null}

      <View style={{ marginTop: space.md, gap: 6 }}>
        <Text style={careersStyles.label}>Panel</Text>
        {i.panel.length ? i.panel.map((p) => (
          <View key={p.memberId} style={{ gap: 2 }}>
            <View style={styles.row}>
              <Text style={styles.value}>{p.name || 'Team member'}{p.memberId === staff.actor.id ? ' (you)' : ''}</Text>
              <Flag label={CONFLICT_STATUS[p.conflict] || p.conflict} tone={p.conflict === 'declared' ? 'danger' : p.conflict === 'none' ? 'success' : 'warning'} />
            </View>
            {p.conflictNote ? <Text style={careersStyles.caption}>Their note: {p.conflictNote}</Text> : null}
          </View>
        )) : <Text style={careersStyles.meta}>Nobody is on the panel.</Text>}
      </View>

      {canManage && scheduled ? (
        <View style={[styles.row, { marginTop: space.md }]}>
          {!app.restricted && app.status === 'active' ? <Button title="Change details" icon="create-outline" variant="outline" size="sm" full={false} onPress={onEdit} /> : null}
          {started ? <Button title="Mark as completed" variant="outline" size="sm" full={false} onPress={() => { guard.reset(); setStep('completed'); }} /> : null}
          {started ? <Button title="No-show" variant="ghost" size="sm" full={false} onPress={() => { guard.reset(); setStep('no_show'); }} /> : null}
          <Button title="Cancel the interview" variant="dangerOutline" size="sm" full={false} onPress={() => { guard.reset(); setStep('cancelled'); }} />
        </View>
      ) : null}
      {canManage && scheduled && app.restricted ? <Text style={[careersStyles.caption, { marginTop: space.sm }]}>While processing is restricted, an interview can be closed but not changed.</Text> : null}
      <GuardNotice guard={guard} style={{ marginTop: space.md, marginBottom: 0 }} />
      <ConfirmDialog visible={!!current} title={current?.title || ''} message={current?.message} confirmLabel={current?.confirm || 'Confirm'} cancelLabel="Keep it"
        destructive={step === 'cancelled'} busy={guard.busy} onConfirm={async () => { await close(step); setStep(''); }} onCancel={() => setStep('')} />
    </Panel>
  );
}

function InterviewForm({ app, meta, members, existing, onDone, onCancel }: {
  app: App; meta: StaffMeta | null; members: Members; existing?: Interview; onDone: (res: StaffApplication) => void; onCancel: () => void;
}) {
  const guard = useGuarded();
  const toast = useToast();
  const here = deviceZone();
  const candZone = app.candidate.timezone && validZone(app.candidate.timezone) ? app.candidate.timezone : '';
  const start = useMemo(() => (existing ? utcToZoned(existing.startsAt, existing.timezone) : { date: '', time: '' }), [existing]);
  const [kind, setKind] = useState<'interview' | 'assessment'>(existing?.kind === 'assessment' ? 'assessment' : 'interview');
  const [title, setTitle] = useState(existing?.title || '');
  const [mode, setMode] = useState(existing?.mode || 'video');
  const [date, setDate] = useState(start.date);
  const [time, setTime] = useState(start.time);
  const [zone, setZone] = useState(existing?.timezone || here);
  const [duration, setDuration] = useState(existing?.durationMin ? String(existing.durationMin) : '');
  const [location, setLocation] = useState(existing?.location || '');
  const [instructions, setInstructions] = useState(existing?.instructions || '');
  const [panel, setPanel] = useState<string[]>(existing ? existing.panel.map((p) => p.memberId) : []);
  const [withMessage, setWithMessage] = useState(false);
  const [message, setMessage] = useState<Draft>(EMPTY_DRAFT);

  const instant = zonedToUtc(date, time, zone);
  const iso = instant ? instant.toISOString() : '';
  const timeChanged = !existing || date !== start.date || time !== start.time || zone !== existing.timezone;
  const whenForCandidate = iso ? formatDateTime(iso, candZone || zone) : '';
  const filled = app.interviews.some((i) => i.status === 'scheduled');
  const zones = zoneOptions([{ zone: candZone, note: "The candidate's time zone" }, { zone: here, note: 'Your time zone' }, { zone: existing?.timezone, note: 'Time zone of this interview' }]);
  const choices = useMemo(() => {
    const list = members.items.filter((m) => PANEL_ROLES.includes(m.role)).map((m) => ({ id: m.id, name: m.name, note: m.roleName, conflict: '' }));
    for (const s of existing?.panel || []) {
      const known = list.find((x) => x.id === s.memberId);
      if (known) known.conflict = s.conflict;
      else list.push({ id: s.memberId, name: s.name || 'Team member', note: '', conflict: s.conflict });
    }
    return list;
  }, [members.items, existing]);

  const toggle = (memberId: string) => setPanel((p) => (p.includes(memberId) ? p.filter((x) => x !== memberId) : p.length >= 8 ? p : [...p, memberId]));
  const changeMessage = (d: Draft) => { setMessage(d); if (guard.wording) guard.dismiss(); };

  const submit = () => guard.run(async (confirm) => {
    if (title.trim().length < 3) throw refuse('Give it a title of at least 3 characters', 'title');
    if (!validZone(zone)) throw refuse('Choose a time zone such as Asia/Kolkata', 'timezone');
    if (timeChanged) {
      if (!instant) throw refuse('Enter the date as YYYY-MM-DD and the time as HH:MM (24-hour clock)', 'startsAt');
      if (instant.getTime() <= Date.now()) throw refuse('Choose a time in the future', 'startsAt');
    }
    const minutes = duration.trim() ? Number(duration.trim()) : null;
    if (minutes !== null && (!Number.isInteger(minutes) || minutes < 10 || minutes > 20160)) throw refuse('Enter the length in whole minutes, from 10 to 20160', 'durationMin');
    let msg: ReturnType<typeof msgBody> | null = null;
    if (withMessage) {
      const ready = { ...message, subject: message.subject.split('[when]').join(whenForCandidate), body: message.body.split('[when]').join(whenForCandidate) };
      const problem = messageProblem(ready);
      if (problem) throw problem;
      msg = msgBody(ready);
    }
    const body: Record<string, unknown> = {};
    if (!existing) {
      Object.assign(body, { kind, title: title.trim(), mode, startsAt: iso, timezone: zone, durationMin: minutes, location: location.trim(), instructions: instructions.trim(), panel });
    } else {
      if (kind !== existing.kind) body.kind = kind;
      if (title.trim() !== existing.title) body.title = title.trim();
      if (mode !== existing.mode) body.mode = mode;
      if (timeChanged) { body.startsAt = iso; body.timezone = zone; }
      if (minutes !== (existing.durationMin ?? null)) body.durationMin = minutes;
      if (location.trim() !== (existing.location || '')) body.location = location.trim();
      if (instructions.trim() !== (existing.instructions || '')) body.instructions = instructions.trim();
      if ([...panel].sort().join(',') !== existing.panel.map((p) => p.memberId).sort().join(',')) body.panel = panel;
      if (!Object.keys(body).length && !msg) throw refuse('Nothing has changed yet.');
    }
    if (msg) body.message = msg;
    if (confirm) body.confirmWording = true;
    const res = existing ? await Hiring.updateInterview(existing.id, body) : await Hiring.scheduleInterview(app.id, body);
    toast.show(existing ? 'Interview updated' : `${kindName(kind)} scheduled`);
    onDone(res);
  });

  const err = (f: string) => fieldError(guard.error, f);
  const whenNote = `In the message, [when] becomes ${whenForCandidate || 'the time chosen above'}.${filled ? ' Templates fill in the time of the next interview already scheduled, so check the When line.' : ''}`;
  return (
    <Panel style={{ marginBottom: space.lg, borderColor: colors.primaryLine }}>
      <Text style={[careersStyles.h3, { marginBottom: space.md }]} accessibilityRole="header">{existing ? `Change ${existing.title}` : 'Schedule an interview or assessment'}</Text>
      <Segmented value={kind} onChange={setKind} style={{ marginBottom: space.lg, maxWidth: 360 }} options={INTERVIEW_KINDS.map((k) => ({ key: k.key as 'interview' | 'assessment', label: k.name }))} />
      <TextField label="Title" required value={title} onChangeText={setTitle} maxLength={120} placeholder={kind === 'assessment' ? 'For example: Written exercise' : 'For example: Technical interview'} error={err('title')} />
      <SelectField label="Mode" required value={mode} options={interviewModes(meta).map((m) => ({ value: m.key, label: m.name }))} onChange={setMode} error={err('mode')} />
      <View style={styles.pair}>
        <View style={{ flex: 1, minWidth: 150 }}>
          <TextField label="Date" required value={date} onChangeText={setDate} maxLength={10} placeholder="YYYY-MM-DD" autoCapitalize="none" autoCorrect={false} error={err('startsAt')} />
        </View>
        <View style={{ flex: 1, minWidth: 150 }}>
          <TextField label="Time" required value={time} onChangeText={setTime} maxLength={5} placeholder="HH:MM" autoCapitalize="none" autoCorrect={false} helper="24-hour clock" />
        </View>
      </View>
      <SelectField label="Time zone" required title="Time zone" value={zone} options={zones} onChange={setZone} allowCustom customLabel="Type another time zone"
        customPlaceholder="For example: Europe/Paris" error={err('timezone')} />
      {iso ? (
        <View style={{ marginTop: -8, marginBottom: space.lg, gap: 2 }}>
          {zone !== here ? <Text style={careersStyles.caption}>Your time: {formatDateTime(iso, here)}</Text> : null}
          {candZone && candZone !== zone ? <Text style={careersStyles.caption}>The candidate's time: {formatDateTime(iso, candZone)}</Text> : null}
        </View>
      ) : null}
      <TextField label="Length in minutes" optional value={duration} onChangeText={setDuration} keyboardType="number-pad" maxLength={5} placeholder="For example: 45" error={err('durationMin')} />
      <TextField label={kind === 'assessment' ? 'Where or how to take part' : 'Where or how to join'} optional value={location} onChangeText={setLocation} maxLength={400}
        helper="A video link, an address or a phone arrangement. The candidate sees this." error={err('location')} />
      <TextField label="Instructions for the candidate" optional value={instructions} onChangeText={setInstructions} multiline maxLength={2000}
        helper="What to prepare and what to expect. The candidate sees this. Never ask for money, ID documents or bank details." error={err('instructions')} />

      <Text style={careersStyles.label} accessibilityRole="header">Panel</Text>
      <Text style={[careersStyles.caption, { marginBottom: space.sm }]}>
        Up to 8 people. Each gets a notification and answers a conflict-of-interest question. Interviewers see the candidate's details only after answering it.
      </Text>
      {members.loading ? <Skeleton height={48} style={{ marginBottom: space.md }} /> : null}
      {members.error ? <Text style={[careersStyles.caption, { color: colors.danger, marginBottom: space.sm }]}>The hiring team could not be loaded: {members.error}</Text> : null}
      <View style={{ gap: space.sm, marginBottom: space.sm }}>
        {choices.map((m) => (
          <CheckRow key={m.id} label={m.name} checked={panel.includes(m.id)} onPress={() => toggle(m.id)} disabled={!panel.includes(m.id) && panel.length >= 8}
            description={[m.note, m.conflict ? CONFLICT_STATUS[m.conflict] || m.conflict : ''].filter(Boolean).join(' · ') || undefined} />
        ))}
      </View>
      {members.source && members.source !== 'team' ? <Text style={[careersStyles.caption, { marginBottom: space.sm }]}>Showing this role's hiring team. To add someone else, add them to the role's team first.</Text> : null}
      {err('panel') ? <Text style={[careersStyles.caption, { color: colors.danger, marginBottom: space.sm }]}>{err('panel')}</Text> : null}

      <View style={{ marginTop: space.md }}>
        <Text style={[careersStyles.caption, { marginBottom: space.sm }]}>
          {existing ? 'Changing the time, mode, place, time zone or length asks the candidate to confirm again.' : 'The candidate gets a notification in their careers account and is asked to confirm the time.'}
        </Text>
        <CheckRow label="Also send a message to the candidate" checked={withMessage} onPress={() => setWithMessage((v) => !v)} />
        {withMessage ? (
          <View style={{ marginTop: space.md }}>
            <MessageFields appId={app.id} canTemplates={app.can.manage} value={message} onChange={changeMessage} error={guard.error}
              suggest={kind === 'assessment' ? 'assessment_invite' : 'interview_invite'} exempt={['[when]']} note={whenNote} />
          </View>
        ) : null}
      </View>

      <GuardNotice guard={guard} fields={['title', 'mode', 'startsAt', 'timezone', 'durationMin', 'location', 'instructions', 'panel', 'subject', 'message']} style={{ marginTop: space.md }} />
      <View style={[styles.actions, { marginTop: space.md }]}>
        <Button title="Cancel" variant="ghost" full={false} onPress={onCancel} />
        <Button title={existing ? 'Save changes' : `Schedule the ${kindName(kind).toLowerCase()}`} full={false} loading={guard.busy} onPress={submit} />
      </View>
    </Panel>
  );
}

// ---------------- Scorecards ----------------

type Slot = { key: string; interviewId: string; title: string; seat?: Seat; card?: Card };

function ScorecardsTab({ app, staff, meta, onSaved }: { app: App; staff: StaffMe; meta: StaffMeta | null; onSaved: Saved }) {
  const me = staff.actor.id;
  const writes = staff.permissions.includes('scorecards.write');
  const panelScope = staff.actor.scope === 'panel';
  const [general, setGeneral] = useState(false);
  const titleOf = (interviewId?: string | null) => {
    const i = interviewId ? app.interviews.find((x) => x.id === interviewId) : null;
    return i ? `${i.title} · ${formatDate(i.startsAt)}` : 'General scorecard';
  };
  const slots: Slot[] = app.interviews
    .filter((i) => i.status !== 'cancelled')
    .map((i) => ({ i, seat: i.panel.find((p) => p.memberId === me) }))
    .filter((x) => x.seat && x.seat.conflict !== 'declared')
    .map(({ i, seat }) => ({ key: i.id, interviewId: i.id, title: `${i.title} · ${formatDate(i.startsAt)}`, seat, card: app.myScorecards.find((s) => s.interviewId === i.id) }));
  const generalCard = app.myScorecards.find((s) => !s.interviewId);
  const generalAllowed = writes && !panelScope;
  if (generalAllowed && (generalCard || general)) slots.push({ key: 'general', interviewId: '', title: 'General scorecard (not tied to an interview)', card: generalCard });
  const reason = app.erased ? "Scorecards cannot be written after the candidate's data is erased." : !writes ? 'Your hiring role does not write scorecards.' : '';

  const slotBody = (s: Slot) => {
    if (s.seat && s.seat.conflict !== 'none') return <Text style={careersStyles.meta}>Answer the conflict-of-interest question at the top of this page first.</Text>;
    if (s.card?.status === 'submitted') return <ScorecardView card={s.card} meta={meta} />;
    if (!app.can.score) return <Text style={careersStyles.meta}>{reason || 'You cannot write a scorecard for this application.'}</Text>;
    return <ScorecardForm key={`${s.key}-${s.card?.id || 'new'}`} app={app} meta={meta} interviewId={s.interviewId} card={s.card} onSaved={onSaved} />;
  };

  return (
    <View>
      <Text style={[careersStyles.meta, { marginBottom: space.lg }]}>
        Score each criterion from 1 to 4 (4 is the highest) with what you saw or heard as evidence. This console does not add up scores or rank candidates by them: people make the decision.
      </Text>
      {!app.criteria.length ? <Banner tone="info" text="This role has no scorecard criteria yet. A scorecard can still give a recommendation and a summary." style={{ marginBottom: space.lg }} /> : null}

      <Section title={slots.length > 1 ? 'Your scorecards' : 'Your scorecard'}>
        {slots.map((s) => (
          <Panel key={s.key} style={{ marginBottom: space.md }}>
            <Text style={[careersStyles.h3, { marginBottom: space.sm }]} accessibilityRole="header">{s.title}</Text>
            {slotBody(s)}
          </Panel>
        ))}
        {generalAllowed && !generalCard && !general && app.can.score ? (
          <View style={styles.row}>
            <Button title="Write a general scorecard" icon="add" variant="outline" size="sm" full={false} onPress={() => setGeneral(true)} />
            <Text style={[careersStyles.caption, { flex: 1, minWidth: 200 }]}>For a review that is not tied to one interview, such as a CV review.</Text>
          </View>
        ) : null}
        {!slots.length && !(generalAllowed && app.can.score) ? <Text style={careersStyles.meta}>{reason || 'You are not on a panel for this application.'}</Text> : null}
      </Section>

      <Section title="Other reviewers" subtitle={`${plural(app.scorecardCount, 'scorecard')} submitted for this application in total.`}>
        {app.scorecardsHidden > 0 ? (
          <Banner tone="info" style={{ marginBottom: space.md }}
            text={`${plural(app.scorecardsHidden, 'scorecard')} from other reviewers ${app.scorecardsHidden === 1 ? 'is' : 'are'} hidden until you submit yours for each of your interviews, so that every review is independent.`} />
        ) : null}
        {app.scorecards.length ? app.scorecards.map((card) => (
          <Panel key={card.id} style={{ marginBottom: space.md }}>
            <Text style={careersStyles.h3} accessibilityRole="header">{card.reviewer?.name || 'Reviewer'}</Text>
            <Text style={[careersStyles.caption, { marginBottom: space.sm }]}>{titleOf(card.interviewId)}</Text>
            <ScorecardView card={card} meta={meta} />
          </Panel>
        )) : !app.scorecardsHidden ? <Text style={careersStyles.meta}>No other scorecards to show.</Text> : null}
      </Section>
    </View>
  );
}

function ScorecardView({ card, meta }: { card: Card; meta: StaffMeta | null }) {
  const rec = card.recommendationName || nameOf(meta?.recommendations, card.recommendation, card.recommendation) || 'No recommendation';
  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.row}>
        <Flag label={card.status === 'submitted' ? 'Submitted' : 'Draft'} tone={card.status === 'submitted' ? 'success' : 'info'} />
        {card.submittedAt ? <Text style={careersStyles.caption}>{formatDateTime(card.submittedAt)}</Text> : null}
      </View>
      <Text style={styles.value}><Text style={styles.strong}>Recommendation: </Text>{rec}</Text>
      {card.ratings.map((r) => (
        <View key={r.criterionId} style={{ gap: 2 }}>
          <Text style={styles.strong}>{r.name}: {r.score ? `${r.score} of 4` : 'Not scored'}</Text>
          {r.evidence ? <Text style={styles.pre} selectable>{r.evidence}</Text> : null}
        </View>
      ))}
      {card.summary ? (
        <View style={{ gap: 2 }}>
          <Text style={styles.strong}>Summary</Text>
          <Text style={styles.pre} selectable>{card.summary}</Text>
        </View>
      ) : null}
    </View>
  );
}

const SCORES: (number | null)[] = [null, 1, 2, 3, 4];

function ScorecardForm({ app, meta, interviewId, card, onSaved }: { app: App; meta: StaffMeta | null; interviewId: string; card?: Card; onSaved: Saved }) {
  const toast = useToast();
  const guard = useGuarded();
  const rating = (id: string) => card?.ratings.find((r) => r.criterionId === id);
  const [scores, setScores] = useState<Record<string, number | null>>(() => Object.fromEntries(app.criteria.map((c) => [c.id, rating(c.id)?.score ?? null])));
  const [evidence, setEvidence] = useState<Record<string, string>>(() => Object.fromEntries(app.criteria.map((c) => [c.id, rating(c.id)?.evidence || ''])));
  const [recommendation, setRecommendation] = useState(card?.recommendation || '');
  const [summary, setSummary] = useState(card?.summary || '');
  const [confirming, setConfirming] = useState(false);
  const [last, setLast] = useState<'draft' | 'submit'>('draft');
  const edited = () => { if (guard.wording) guard.dismiss(); };

  const problem = (): ApiError | null => {
    if (!recommendation) return refuse('Choose a recommendation', 'recommendation');
    const scored = app.criteria.filter((c) => scores[c.id]);
    if (app.criteria.length && !scored.length) return refuse('Score at least one criterion', 'ratings');
    const bare = scored.find((c) => (evidence[c.id] || '').trim().length < 10);
    if (bare) return refuse(`Add what you saw or heard as evidence for "${bare.name}" (at least 10 characters)`, `evidence.${bare.id}`);
    if (summary.trim().length < 20) return refuse('Write a short summary (at least 20 characters)', 'summary');
    return null;
  };
  const save = (submit: boolean) => { setLast(submit ? 'submit' : 'draft'); return guard.run(async (confirm) => {
    const res = await Hiring.saveScorecard(app.id, {
      ...(interviewId ? { interviewId } : {}),
      ratings: app.criteria.map((c) => ({ criterionId: c.id, score: scores[c.id] ?? null, evidence: (evidence[c.id] || '').trim() })),
      recommendation,
      summary: summary.trim(),
      ...(submit ? { submit: true } : {}),
      ...(confirm ? { confirmWording: true } : {}),
    });
    onSaved(res);
    toast.show(submit ? 'Scorecard submitted' : 'Draft saved. Only you can see it.');
  }); };
  const askSubmit = () => {
    const p = problem();
    if (p) { guard.setError(p); return; }
    guard.reset();
    setConfirming(true);
  };

  return (
    <View>
      {card?.status === 'draft' ? <Text style={[careersStyles.caption, { marginBottom: space.md }]}>Draft saved. Only you can see it until you submit it.</Text> : null}
      {fieldError(guard.error, 'ratings') ? <Text style={[careersStyles.caption, { color: colors.danger, marginBottom: space.sm }]}>{fieldError(guard.error, 'ratings')}</Text> : null}
      {app.criteria.map((c) => (
        <View key={c.id} style={styles.criterion}>
          <Text style={styles.strong}>{c.name}</Text>
          {c.description ? <Text style={[careersStyles.caption, { marginBottom: space.sm }]}>{c.description}</Text> : null}
          <View style={[styles.row, { gap: 6, marginBottom: space.sm, marginTop: 4 }]} accessibilityRole="radiogroup" accessibilityLabel={`Score for ${c.name}`}>
            {SCORES.map((v) => {
              const on = (scores[c.id] ?? null) === v;
              return (
                <Pressable key={String(v)} onPress={() => { setScores((s) => ({ ...s, [c.id]: v })); edited(); }} accessibilityRole="radio" accessibilityState={{ checked: on }}
                  accessibilityLabel={v ? `${v} of 4` : 'Not scored'} style={({ hovered }: any) => [styles.score, on && styles.scoreOn, hovered && !on && { borderColor: colors.primaryLine }]}>
                  <Text style={[styles.scoreText, on && { color: '#fff' }]}>{v ? String(v) : 'Not scored'}</Text>
                </Pressable>
              );
            })}
          </View>
          <TextField label="Evidence" optional={!scores[c.id]} required={!!scores[c.id]} value={evidence[c.id] || ''} multiline maxLength={800}
            onChangeText={(v) => { setEvidence((e) => ({ ...e, [c.id]: v })); edited(); }} placeholder="What you saw or heard"
            error={fieldError(guard.error, `evidence.${c.id}`)} containerStyle={{ marginBottom: 0 }} />
        </View>
      ))}
      <Text style={[careersStyles.label, { marginTop: space.sm, marginBottom: space.sm }]} accessibilityRole="header">Recommendation</Text>
      <View style={{ gap: space.sm, marginBottom: space.sm }} accessibilityRole="radiogroup" accessibilityLabel="Recommendation">
        {(meta?.recommendations || []).map((r) => (
          <ChoiceRow key={r.key} label={r.name} selected={recommendation === r.key} onPress={() => { setRecommendation(r.key); edited(); }} />
        ))}
        {!meta ? <Skeleton height={48} /> : null}
      </View>
      {fieldError(guard.error, 'recommendation') ? <Text style={[careersStyles.caption, { color: colors.danger, marginBottom: space.sm }]}>{fieldError(guard.error, 'recommendation')}</Text> : null}
      <TextField label="Summary" value={summary} onChangeText={(v) => { setSummary(v); edited(); }} multiline maxLength={2000} counter={2000}
        helper="Your overall view, based on the evidence. At least 20 characters to submit." error={fieldError(guard.error, 'summary')} containerStyle={{ marginTop: space.md }} />
      <GuardNotice guard={guard} fields={['ratings', 'evidence', 'recommendation', 'summary']} />
      <View style={styles.actions}>
        <Button title="Save draft" variant="outline" full={false} loading={guard.busy && last === 'draft'} disabled={guard.busy} onPress={() => save(false)} />
        <Button title="Submit scorecard" full={false} loading={guard.busy && last === 'submit' && !confirming} disabled={guard.busy} onPress={askSubmit} />
      </View>
      <ConfirmDialog visible={confirming} title="Submit your scorecard?" confirmLabel="Submit" busy={guard.busy}
        message="A submitted scorecard cannot be changed."
        onConfirm={async () => { await save(true); setConfirming(false); }} onCancel={() => setConfirming(false)} />
    </View>
  );
}

// ---------------- Messages ----------------

function MessagesTab({ app, onSaved }: { app: App; onSaved: Saved }) {
  const toast = useToast();
  const guard = useGuarded();
  const remover = useGuarded();
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [draftId, setDraftId] = useState('');
  const [asking, setAsking] = useState(false);
  const [last, setLast] = useState<'draft' | 'send'>('draft');
  const [removing, setRemoving] = useState<Message | null>(null);
  const canWrite = app.can.manage && !app.erased;
  const drafts = app.messages.filter((m) => m.status === 'draft');
  const thread = app.messages.filter((m) => m.status !== 'draft')
    .sort((a, b) => (Date.parse(b.sentAt || b.createdAt) || 0) - (Date.parse(a.sentAt || a.createdAt) || 0));
  const sendBlocked = app.restricted ? 'Sending is paused while processing is restricted. You can still save drafts.'
    : unfinishedParts(draft.subject, draft.body).length ? 'Replace the text in [square brackets] before sending.' : '';
  const empty = !draft.subject.trim() || !draft.body.trim();
  const change = (d: Draft) => { setDraft(d); if (guard.wording) guard.dismiss(); };
  const stopEditing = () => { setDraft(EMPTY_DRAFT); setDraftId(''); guard.reset(); };

  const save = (send: boolean) => {
    setLast(send ? 'send' : 'draft');
    return guard.run(async (confirm) => {
      const subject = draft.subject.trim();
      const body = draft.body.trim();
      if (send) {
        const p = messageProblem(draft);
        if (p) throw p;
      } else {
        if (!subject) throw refuse('Write a subject', 'subject');
        if (!body) throw refuse('Write a message', 'message');
      }
      const payload = {
        subject, body,
        ...(draft.templateKey && !draftId ? { templateKey: draft.templateKey } : {}),
        ...(send ? { send: true } : {}),
        ...(confirm ? { confirmWording: true } : {}),
      };
      const res = draftId ? await Hiring.updateMessage(app.id, draftId, payload) : await Hiring.composeMessage(app.id, payload);
      onSaved(res);
      setDraft(EMPTY_DRAFT);
      setDraftId('');
      toast.show(send ? 'Message sent' : 'Draft saved');
    });
  };
  const remove = (m: Message) => remover.run(async () => {
    const res = await Hiring.updateMessage(app.id, m.id, { remove: true });
    setRemoving(null);
    if (draftId === m.id) stopEditing();
    onSaved(res);
    toast.show('Draft deleted');
  });

  return (
    <View>
      <Text style={[careersStyles.meta, { marginBottom: space.lg }]}>
        Messages appear in the candidate's careers account. An email copy goes out only when email copies are switched on in hiring settings, email delivery is set up, and the candidate has not turned off email.
      </Text>

      {canWrite ? (
        <Panel style={{ marginBottom: space.lg }}>
          <Text style={[careersStyles.h3, { marginBottom: space.md }]} accessibilityRole="header">{draftId ? 'Edit the draft' : 'Write a message'}</Text>
          <MessageFields appId={app.id} canTemplates={app.can.manage} value={draft} onChange={change} error={guard.error}
            note="Write it as a person would. Never ask for money, ID documents or bank details." />
          <GuardNotice guard={guard} fields={['subject', 'message']} />
          {sendBlocked ? <Text style={[careersStyles.caption, { marginBottom: space.sm }]}>{sendBlocked}</Text> : null}
          <View style={styles.actions}>
            {draftId ? <Button title="Stop editing" variant="ghost" full={false} onPress={stopEditing} /> : null}
            <Button title="Save draft" variant="outline" full={false} loading={guard.busy && last === 'draft'} disabled={empty || guard.busy} onPress={() => save(false)} />
            <Button title="Send" icon="send-outline" full={false} loading={guard.busy && last === 'send'} disabled={!!sendBlocked || empty || guard.busy}
              onPress={() => { guard.reset(); setAsking(true); }} />
          </View>
        </Panel>
      ) : (
        <Text style={[careersStyles.meta, { marginBottom: space.lg }]}>
          {app.erased ? "Messages cannot be sent after the candidate's data is erased." : 'Your hiring role can read these messages but not send them.'}
        </Text>
      )}

      {drafts.length ? (
        <Section title="Drafts" subtitle="Only the hiring team sees drafts.">
          {drafts.map((m) => (
            <Panel key={m.id} style={{ marginBottom: space.sm }}>
              <Text style={styles.strong}>{m.subject || 'No subject'}</Text>
              <Text style={careersStyles.caption}>{[m.author, `saved ${timeAgo(m.createdAt)}`].filter(Boolean).join(' · ')}</Text>
              <Text style={[styles.pre, { marginTop: 4 }]} numberOfLines={3}>{m.body}</Text>
              {canWrite ? (
                <View style={[styles.row, { marginTop: space.sm }]}>
                  <Button title="Edit" icon="create-outline" variant="outline" size="sm" full={false}
                    onPress={() => { setDraft({ subject: m.subject, body: m.body, templateKey: m.templateKey || '' }); setDraftId(m.id); guard.reset(); }} />
                  <Button title="Delete" icon="trash-outline" variant="ghost" size="sm" full={false} onPress={() => { remover.reset(); setRemoving(m); }} />
                </View>
              ) : null}
            </Panel>
          ))}
        </Section>
      ) : null}

      <Section title="Conversation">
        {thread.length ? thread.map((m) => {
          const fromCandidate = m.direction === 'from_candidate';
          return (
            <Panel key={m.id} style={[{ marginBottom: space.sm }, fromCandidate && { borderColor: colors.primaryLine }]}>
              <View style={styles.row}>
                <Flag label={fromCandidate ? 'From the candidate' : 'To the candidate'} tone={fromCandidate ? 'info' : 'muted'} />
                <Text style={careersStyles.caption}>{[fromCandidate ? '' : m.author, formatDateTime(m.sentAt || m.createdAt)].filter(Boolean).join(' · ')}</Text>
              </View>
              {m.subject ? <Text style={[styles.strong, { marginTop: space.sm }]}>{m.subject}</Text> : null}
              <Text style={[styles.pre, { marginTop: 4 }]} selectable>{m.body}</Text>
              {!fromCandidate ? (
                <Text style={[careersStyles.caption, { marginTop: space.sm }]}>
                  {[m.readAt ? `Seen in their careers account ${timeAgo(m.readAt)}` : 'Not yet opened in their careers account', EMAIL_STATUS[m.emailStatus] || ''].filter(Boolean).join(' · ')}
                </Text>
              ) : null}
            </Panel>
          );
        }) : <EmptyState icon="chatbubbles-outline" title="No messages yet" text="Messages you send and the candidate's replies appear here." />}
      </Section>

      <ConfirmDialog visible={asking} title="Send this message?" confirmLabel="Send" icon="send-outline"
        message="It appears in the candidate's careers account straight away, with an email copy when that is switched on."
        onConfirm={() => { setAsking(false); save(true); }} onCancel={() => setAsking(false)} />
      <ConfirmDialog visible={!!removing} title="Delete this draft?" message={remover.error ? errorMessage(remover.error) : 'The draft is deleted. Nothing was sent.'}
        confirmLabel="Delete" destructive busy={remover.busy} onConfirm={() => { if (removing) remove(removing); }} onCancel={() => setRemoving(null)} />
    </View>
  );
}

// ---------------- Stage and decision ----------------

function DecisionTab({ app, staff, meta, onSaved, onReload, onRoleFilled }: {
  app: App; staff: StaffMe; meta: StaffMeta | null; onSaved: Saved; onReload: () => void; onRoleFilled: () => void;
}) {
  const active = app.status === 'active' && !app.erased;
  const readOnly = staff.actor.role === 'auditor' ? 'Your hiring role can view this application but not change it.' : '';
  const d = app.decision;
  const time = stageTimeText(app.daysInStage, app.stage?.targetDays);
  return (
    <View>
      <Section title="Where it stands">
        <Panel>
          <KeyValueList items={[
            { label: 'Status', value: app.statusName },
            { label: 'Stage', value: app.stage ? [app.stage.name, time].filter(Boolean).join(' · ') : 'No stage' },
            { label: 'Decided', value: d ? [d.by, formatDateTime(d.at || '')].filter(Boolean).join(' · ') : '' },
            { label: 'Reason', value: d ? d.reason || d.reasonName || '' : '' },
            { label: 'Decision note', value: d?.note || '' },
            { label: 'Reason for withdrawing', value: app.withdrawReason || '' },
            { label: 'Scorecards submitted', value: String(app.scorecardCount) },
          ]} />
          {d && (d.reason || d.note) ? (
            <Text style={[careersStyles.caption, { marginTop: space.md }]}>
              The candidate does not see the reason or the note in their careers account. A full copy of their data, which they can ask for, includes them.
            </Text>
          ) : null}
        </Panel>
      </Section>

      {active ? (
        <Section title="Move to another stage">
          {app.restricted ? <Banner tone="warning" text={RESTRICTED_TEXT} />
            : !app.can.decide ? <Text style={careersStyles.meta}>{readOnly || 'Your hiring role cannot move applications between stages.'}</Text>
              : <MovePanel app={app} meta={meta} onSaved={onSaved} onReload={onReload} />}
        </Section>
      ) : null}

      {active ? (
        <Section title="Record a decision">
          {app.restricted ? <Text style={careersStyles.meta}>Decisions are paused while processing is restricted.</Text>
            : !app.can.decide ? <Text style={careersStyles.meta}>{readOnly || 'Your hiring role cannot record decisions.'}</Text>
              : <DecisionForm app={app} meta={meta} onSaved={onSaved} onReload={onReload} onRoleFilled={onRoleFilled} />}
        </Section>
      ) : null}

      {!app.erased && (app.status === 'not_selected' || app.status === 'offer_declined') ? (
        <Section title="Reopen the decision">
          {app.restricted ? <Text style={careersStyles.meta}>Reopening is paused while processing is restricted.</Text>
            : !app.can.decide ? <Text style={careersStyles.meta}>{readOnly || 'Your hiring role cannot reopen decisions.'}</Text>
              : <ReopenForm app={app} onSaved={onSaved} />}
        </Section>
      ) : null}

      {app.status === 'withdrawn' ? <Text style={[careersStyles.meta, { marginBottom: space.lg }]}>The candidate withdrew this application. A withdrawn application stays withdrawn.</Text> : null}

      {app.status === 'hired' ? (
        <Section title="Onboarding handoff" subtitle="What the people team needs to start onboarding. Do not add contract, ID or bank details here.">
          <HandoffForm app={app} editable={app.can.decide && !app.erased} onSaved={onSaved} />
        </Section>
      ) : null}
    </View>
  );
}

function MovePanel({ app, meta, onSaved, onReload }: { app: App; meta: StaffMeta | null; onSaved: Saved; onReload: () => void }) {
  const toast = useToast();
  const [round, setRound] = useState(0);
  const [withMessage, setWithMessage] = useState(false);
  const [message, setMessage] = useState<Draft>(EMPTY_DRAFT);
  const blocked = withMessage ? messageProblem(message)?.message || null : null;
  return (
    <Panel>
      <MoveForm key={`${app.stage?.id || 'none'}-${round}`} appId={app.id} currentStageId={app.stage?.id} stages={app.stages} stageKinds={meta?.stageKinds}
        scorecardCount={app.scorecardCount} perms={{ manage: app.can.manage, decide: app.can.decide }} onReload={onReload}
        extraBody={() => (withMessage ? { message: msgBody(message) } : null)} extraBlocked={blocked ? `Message: ${blocked}` : null}
        onMoved={(res) => {
          onSaved(res);
          setWithMessage(false);
          setMessage(EMPTY_DRAFT);
          setRound((r) => r + 1);
          toast.show(`Moved to ${asApp(res).stage?.name || 'the new stage'}`);
        }}>
        <Text style={[careersStyles.caption, { marginBottom: space.sm }]}>The candidate gets a notification when the step they see changes. Add a message only if you have more to say.</Text>
        <CheckRow label="Also send a message to the candidate" checked={withMessage} onPress={() => setWithMessage((v) => !v)} style={{ marginBottom: space.md }} />
        {withMessage ? <MessageFields appId={app.id} canTemplates={app.can.manage} value={message} onChange={setMessage} suggest="stage_update" /> : null}
      </MoveForm>
    </Panel>
  );
}

type Outcome = '' | 'hired' | 'not_selected' | 'offer_declined';

function DecisionForm({ app, meta, onSaved, onReload, onRoleFilled }: { app: App; meta: StaffMeta | null; onSaved: Saved; onReload: () => void; onRoleFilled: () => void }) {
  const toast = useToast();
  const guard = useGuarded();
  const atOffer = app.stage?.kind === 'offer';
  // "Hired" needs the latest offer approved, sent and accepted (offers.js assertAccepted).
  const accepted = app.offers?.[0]?.status === 'accepted';
  const [outcome, setOutcome] = useState<Outcome>('');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [withMessage, setWithMessage] = useState(false);
  const [message, setMessage] = useState<Draft>(EMPTY_DRAFT);
  const [confirming, setConfirming] = useState(false);
  const reasons = outcome === 'not_selected' ? meta?.notSelectedReasons || [] : outcome === 'offer_declined' ? meta?.offerDeclinedReasons || [] : [];
  const notAtOffer = atOffer ? null : 'Move the application to the Offer stage first.';
  const edited = () => { if (guard.wording) guard.dismiss(); };
  const choose = (o: Outcome) => { setOutcome(o); setReason(''); guard.reset(); };

  const problem = (): ApiError | null => {
    if (!outcome) return refuse('Choose an outcome');
    if (outcome !== 'hired' && !reason) return refuse('Choose a reason', 'reason');
    if (outcome === 'not_selected' && note.trim().length < 10) return refuse('Write the evidence for this decision (at least 10 characters)', 'note');
    if (withMessage) return messageProblem(message);
    return null;
  };
  const askDecide = () => {
    const p = problem();
    if (p) { guard.setError(p); return; }
    guard.reset();
    setConfirming(true);
  };
  const decide = () => guard.run(async (confirm) => {
    const res = await Hiring.decide(app.id, {
      outcome,
      ...(outcome !== 'hired' && reason ? { reason } : {}),
      note: note.trim(),
      ...(withMessage ? { message: msgBody(message) } : {}),
      ...(confirm ? { confirmWording: true } : {}),
    });
    onSaved(res);
    if (res.roleFilled) onRoleFilled();
    toast.show('Decision recorded');
  });

  return (
    <Panel>
      <View style={{ gap: space.sm, marginBottom: space.lg }} accessibilityRole="radiogroup" accessibilityLabel="Outcome">
        <ChoiceRow label="Not selected" description="Close the application without an offer." selected={outcome === 'not_selected'} onPress={() => choose('not_selected')} />
        <ChoiceRow label="Hired" description="The candidate accepted the offer." selected={outcome === 'hired'} onPress={() => choose('hired')}
          note={notAtOffer || (accepted ? null : 'Needs an offer that was approved, sent and accepted. See the Offer tab.')} disabled={!atOffer || !accepted} />
        <ChoiceRow label="Offer declined" description="The candidate turned the offer down." note={notAtOffer} disabled={!atOffer} selected={outcome === 'offer_declined'} onPress={() => choose('offer_declined')} />
      </View>
      {outcome && outcome !== 'hired' ? (
        <SelectField label="Reason" required title="Reason" value={reason} options={reasons.map((r) => ({ value: r.key, label: r.name }))} onChange={(v) => { setReason(v); edited(); }}
          placeholder="Choose a reason" error={fieldError(guard.error, 'reason')} />
      ) : null}
      {outcome ? (
        <TextField label={outcome === 'not_selected' ? 'Evidence for this decision' : 'Note for the hiring team'} required={outcome === 'not_selected'} optional={outcome !== 'not_selected'}
          value={note} onChangeText={(v) => { setNote(v); edited(); }} multiline maxLength={1000} counter={1000}
          helper={outcome === 'not_selected' ? 'Job-related and specific, at least 10 characters.' : undefined} error={fieldError(guard.error, 'note')} />
      ) : null}
      {outcome ? (
        <>
          <CheckRow label="Also send a message to the candidate" checked={withMessage} onPress={() => setWithMessage((v) => !v)} style={{ marginBottom: space.md }} />
          {withMessage ? (
            <MessageFields appId={app.id} canTemplates={app.can.manage} value={message} onChange={(m) => { setMessage(m); edited(); }} error={guard.error}
              suggest={outcome === 'not_selected' ? 'not_selected' : undefined} />
          ) : null}
        </>
      ) : null}
      <GuardNotice guard={guard} fields={['reason', 'note', 'subject', 'message']} onReload={onReload} />
      <View style={styles.actions}>
        <Button title="Record the decision" full={false} disabled={!outcome || guard.busy} loading={guard.busy && !confirming} onPress={askDecide} />
      </View>
      <ConfirmDialog visible={confirming} title="Record this decision?" confirmLabel="Record the decision" busy={guard.busy}
        message="The candidate sees the outcome in their careers account and gets a notification. They do not see the reason or the note there. Interviews that have not happened yet are cancelled."
        onConfirm={async () => { await decide(); setConfirming(false); }} onCancel={() => setConfirming(false)} />
    </Panel>
  );
}

function ReopenForm({ app, onSaved }: { app: App; onSaved: Saved }) {
  const toast = useToast();
  const guard = useGuarded();
  const [reason, setReason] = useState('');
  const reopen = () => guard.run(async () => {
    if (reason.trim().length < 10) throw refuse('Explain why it is being reopened (at least 10 characters)', 'reason');
    const res = await Hiring.reopen(app.id, reason.trim());
    onSaved(res);
    toast.show('Application reopened');
  });
  return (
    <Panel>
      <Text style={[careersStyles.body, { marginBottom: space.md }]}>
        The application goes back to {app.stage?.name || 'the stage it was decided in'} and the candidate is told it is being looked at again.
      </Text>
      <TextField label="Why is it being reopened?" required value={reason} onChangeText={setReason} multiline maxLength={500}
        helper="Kept in this application's history. At least 10 characters." error={fieldError(guard.error, 'reason')} />
      <GuardNotice guard={guard} fields={['reason']} />
      <View style={styles.actions}>
        <Button title="Reopen the application" variant="outline" full={false} loading={guard.busy} disabled={reason.trim().length < 10} onPress={reopen} />
      </View>
    </Panel>
  );
}

function HandoffForm({ app, editable, onSaved }: { app: App; editable: boolean; onSaved: Saved }) {
  const toast = useToast();
  const guard = useGuarded();
  const h = app.handoff || {};
  const [startDate, setStartDate] = useState(h.startDate || '');
  const [contact, setContact] = useState(h.contact || '');
  const [note, setNote] = useState(h.note || '');
  const [done, setDone] = useState(!!h.done);
  if (!editable) {
    return (
      <Panel>
        <KeyValueList items={[
          { label: 'Start date', value: formatDate(h.startDate) || 'Not set' },
          { label: 'People team contact', value: h.contact || 'Not set' },
          { label: 'Note', value: h.note || '' },
          { label: 'Handed over', value: h.done ? 'Yes' : 'Not yet' },
          { label: 'Last updated', value: formatDateTime(h.updatedAt || '') },
        ]} />
      </Panel>
    );
  }
  const save = () => guard.run(async () => {
    const d = startDate.trim();
    if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw refuse('Enter the start date as YYYY-MM-DD', 'startDate');
    const res = await Hiring.saveHandoff(app.id, { startDate: d, contact: contact.trim(), note: note.trim(), done });
    onSaved(res);
    toast.show('Handoff saved');
  });
  return (
    <Panel>
      <TextField label="Start date" optional value={startDate} onChangeText={setStartDate} maxLength={10} placeholder="YYYY-MM-DD" autoCapitalize="none" autoCorrect={false} error={fieldError(guard.error, 'startDate')} />
      <TextField label="People team contact" optional value={contact} onChangeText={setContact} maxLength={120} placeholder="Who looks after onboarding" error={fieldError(guard.error, 'contact')} />
      <TextField label="Note for onboarding" optional value={note} onChangeText={setNote} multiline maxLength={1000} error={fieldError(guard.error, 'note')} />
      <CheckRow label="Handed over to the people team" checked={done} onPress={() => setDone((v) => !v)} style={{ marginBottom: space.md }} />
      {h.updatedAt ? <Text style={[careersStyles.caption, { marginBottom: space.sm }]}>Last saved {formatDateTime(h.updatedAt)}</Text> : null}
      <GuardNotice guard={guard} fields={['startDate', 'contact', 'note']} />
      <View style={styles.actions}>
        <Button title="Save the handoff" full={false} loading={guard.busy} onPress={save} />
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'flex-end' },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  under: { marginTop: -8, marginBottom: space.md },
  factLabel: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, color: colors.muted },
  value: { fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 21, color: colors.text },
  strong: { fontFamily: fonts.semibold, fontSize: 14.5, lineHeight: 21, color: colors.text },
  pre: { fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 22, color: colors.textSoft },
  fileRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md, padding: space.md },
  criterion: { paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.border, marginBottom: space.sm },
  score: { minWidth: 44, minHeight: 40, paddingHorizontal: 12, borderRadius: radius.input, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  scoreOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  scoreText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
});
