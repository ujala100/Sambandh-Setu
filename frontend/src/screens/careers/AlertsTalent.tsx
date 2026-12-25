/**
 * Two tabs of the careers account (Dashboard.tsx): job alerts, the searches the candidate saved from
 * the jobs page with the roles published since they last looked; and the talent community, where they
 * tell the hiring team the kind of work they would like, for recruiters to contact them if a role fits.
 * Both are the candidate's own choice, and both can be deleted at any time (services/hiring/alerts.js,
 * talent.js).
 */
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { colors, fonts, space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { Card, CheckRow, ConfirmDialog, EmptyState, ErrorState, FieldLabel, InfoNote, SelectField, SkeletonList, TextField, TextLink, Toggle, useToast } from '../../ui';
import { Careers, errorMessage } from '../../careers/api';
import { useCareers } from '../../careers/CareersContext';
import { formatDate, timeAgo } from '../../careers/format';
import type { AlertEmailState, JobAlert, JobAlerts, TalentMine } from '../../careers/types';
import { Banner, Button, KeyValueList, NavLink, NoteDialog, Panel, Paused, Section, careersStyles, fieldError, isPaused } from '../../careers/ui';
import { nextLink } from '../../careers/ui/candidate-auth';
import { CountryField, useMeta, useResource } from '../../careers/ui/candidate-kit';

// ---------------- Job alerts ----------------

const EMAIL_NOTE: Record<AlertEmailState, string> = {
  on: 'When new roles match one of your alerts, we email you, at most once a day. Every email has a link that stops it.',
  not_offered: 'Alert emails are not switched on yet. New roles that match your alerts are listed here.',
  restricted: 'The use of your data is restricted, so we send you no alert emails. New roles are still listed here.',
  turned_off: 'You turned email off under Account and privacy, so new roles are listed here only.',
  unconfirmed: 'Confirm your email address to get alert emails. Until then, new roles are listed here.',
};

export function AlertsTab() {
  const nav = useNavigation<any>();
  const toast = useToast();
  const { tablet } = useLayout();
  const r = useResource(() => Careers.alerts(), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [del, setDel] = useState<JobAlert | null>(null);
  const [rename, setRename] = useState<JobAlert | null>(null);
  const [renameError, setRenameError] = useState<string | null>(null);

  if (isPaused(r.error)) return <Paused />;
  if (r.loading && !r.data) return <SkeletonList rows={3} />;
  if (r.error && !r.data) return <ErrorState message={errorMessage(r.error)} onRetry={r.retry} />;
  const data = r.data as JobAlerts;
  const items = data.items;

  const run = async (key: string, fn: () => Promise<JobAlerts>, done?: string) => {
    setBusy(key);
    try {
      r.setData(await fn());
      if (done) toast.show(done);
      return true;
    } catch (e) {
      toast.show(errorMessage(e), 'error');
      return false;
    } finally {
      setBusy(null);
    }
  };

  /** Opens the saved search; the new roles stop counting as new. */
  const open = (a: JobAlert) => {
    Careers.alertSeen(a.id).then((x) => r.setData(x), () => { /* the count stays until next time */ });
    nav.navigate('CareersJobs', { ...a.filters });
  };

  if (!items.length) {
    return (
      <EmptyState icon="notifications-outline" title="No job alerts yet" action="Search open roles" onAction={() => nav.navigate('CareersJobs')}
        text="On the jobs page, search or choose filters, then choose Get alerts for this search. Roles published after that are listed here." />
    );
  }

  return (
    <View>
      {data.email === 'unconfirmed' ? (
        <Banner tone="info" text={EMAIL_NOTE.unconfirmed} style={{ marginBottom: space.lg }} action="Confirm"
          onAction={() => nav.navigate('CareersVerify', nextLink({ name: 'CareersDashboard', params: { tab: 'alerts' } }))} />
      ) : (
        <InfoNote text={EMAIL_NOTE[data.email]} style={{ marginBottom: space.lg }} />
      )}
      <View style={{ gap: space.md }}>
        {items.map((a) => (
          <Card key={a.id}>
            <View style={{ gap: 4 }}>
              <Text style={styles.title}>{a.name}</Text>
              {a.search !== a.name ? <Text style={careersStyles.meta}>{a.search}</Text> : null}
              <Text style={[careersStyles.caption, a.newRoles ? { color: colors.primaryText, fontFamily: fonts.semibold } : null]} accessibilityLiveRegion="polite">
                {a.newRoles ? `${a.newRoles} new ${a.newRoles === 1 ? 'role' : 'roles'} since you last looked` : 'No new roles since you last looked'}
              </Text>
              {a.latest.length ? (
                <View style={{ gap: 2, marginTop: 4 }} accessibilityLabel={`New roles for ${a.name}`}>
                  {a.latest.map((role) => (
                    // A link renders as text on the web, so the caption sits under it, outside the link.
                    <View key={role.slug} style={styles.roleLink}>
                      <NavLink screen="CareersRole" params={{ slug: role.slug }} style={careersStyles.link}>{role.title}</NavLink>
                      <Text style={careersStyles.caption} numberOfLines={1}>{[role.family?.name, role.workModeName].filter(Boolean).join(' · ')}</Text>
                    </View>
                  ))}
                  {a.newRoles > a.latest.length ? <Text style={careersStyles.caption}>and {a.newRoles - a.latest.length} more</Text> : null}
                </View>
              ) : null}
              <View style={[styles.actions, !tablet && { flexDirection: 'column', alignItems: 'stretch' }]}>
                <View style={styles.actionGroup}>
                  <Button title={a.newRoles ? 'See the new roles' : 'See matching roles'} size="sm" full={false} onPress={() => open(a)} accessibilityLabel={`See roles for ${a.name}`} />
                  <Button title="Rename" size="sm" variant="ghost" full={false} onPress={() => { setRenameError(null); setRename(a); }} accessibilityLabel={`Rename ${a.name}`} />
                  <Button title="Delete" size="sm" variant="dangerOutline" full={false} onPress={() => setDel(a)} accessibilityLabel={`Delete the alert ${a.name}`} />
                </View>
                {data.email !== 'not_offered' ? (
                  <View style={styles.emailRow}>
                    <Text style={careersStyles.meta}>Email me</Text>
                    <Toggle value={a.email} label={`Email me about ${a.name}`} disabled={busy === a.id}
                      onChange={(v) => { run(a.id, () => Careers.updateAlert(a.id, { email: v }), v ? 'Emails are on for this alert' : 'Emails are off for this alert'); }} />
                  </View>
                ) : null}
              </View>
              <Text style={careersStyles.caption}>
                {[`Saved ${formatDate(a.createdAt)}`, a.emailedAt ? `last emailed ${timeAgo(a.emailedAt)}` : ''].filter(Boolean).join(' · ')}
              </Text>
            </View>
          </Card>
        ))}
      </View>
      {items.length >= data.max ? (
        <InfoNote style={{ marginTop: space.lg }} text={`You have ${data.max} job alerts, the most you can keep. Delete one to save another search.`} />
      ) : null}
      <ConfirmDialog visible={!!del} destructive busy={busy === `del:${del?.id}`} title="Delete this job alert?" confirmLabel="Delete alert"
        message={del ? `“${del.name}” will be deleted, and you will get no more emails about it.` : ''} onCancel={() => setDel(null)}
        onConfirm={async () => { if (del && await run(`del:${del.id}`, () => Careers.deleteAlert(del.id), 'Alert deleted')) setDel(null); }} />
      <NoteDialog visible={!!rename} title="Rename this alert" confirmLabel="Save name" noteLabel="Name" required minLength={2} initial={rename?.name || ''}
        busy={busy === `name:${rename?.id}`} error={renameError} onCancel={() => setRename(null)}
        onConfirm={async (name) => {
          if (!rename) return;
          setBusy(`name:${rename.id}`);
          try {
            r.setData(await Careers.updateAlert(rename.id, { name: name.slice(0, 80) }));
            setRename(null);
            toast.show('Alert renamed');
          } catch (e) {
            setRenameError(errorMessage(e));
          } finally {
            setBusy(null);
          }
        }} />
    </View>
  );
}

// ---------------- Talent community ----------------

type Opt = { value: string; label: string };
type Draft = { families: string[]; levels: string[]; modes: string[]; countries: string[]; note: string; cvLink: string; consent: boolean };
const LIMITS = { families: 5, levels: 4, countries: 5 };
const NOTE_MAX = 500;

/** Up to `max` choices from a long list: a picker that adds one, and the chosen ones with Remove. */
function ChosenList({ label, options, value, onChange, max, helper, error, picker }: {
  label: string; options: Opt[]; value: string[]; onChange: (v: string[]) => void; max: number; helper?: string; error?: string | null;
  picker?: (add: (v: string) => void) => React.ReactNode;
}) {
  const nameOf = (v: string) => options.find((o) => o.value === v)?.label || v;
  const add = (v: string) => { if (v && !value.includes(v) && value.length < max) onChange([...value, v]); };
  const remaining = options.filter((o) => !value.includes(o.value));
  return (
    <View style={{ marginBottom: space.lg }}>
      {value.length < max ? (
        picker ? picker(add) : <SelectField label={label} value="" options={remaining} onChange={add} placeholder={value.length ? 'Add another' : 'Choose'} error={error || undefined} />
      ) : <FieldLabel label={label} />}
      {value.length ? (
        <View style={styles.chosen} accessibilityLabel={`${label}: ${value.map(nameOf).join(', ')}`}>
          {value.map((v, i) => (
            <View key={v} style={[styles.chosenRow, i < value.length - 1 && styles.chosenBorder]}>
              <Text style={[careersStyles.body, { flex: 1, color: colors.text }]}>{nameOf(v)}</Text>
              <TextLink title="Remove" size={13.5} onPress={() => onChange(value.filter((x) => x !== v))} />
            </View>
          ))}
        </View>
      ) : null}
      <Text style={careersStyles.caption}>{helper ? `${helper} ` : ''}{value.length ? `${value.length} of ${max} chosen.` : `Up to ${max}.`}</Text>
    </View>
  );
}

/** Short lists (levels, work modes) as checkboxes. */
function Checks({ label, options, value, onChange, max, helper }: { label: string; options: Opt[]; value: string[]; onChange: (v: string[]) => void; max?: number; helper?: string }) {
  const { tablet } = useLayout();
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : (!max || value.length < max ? [...value, v] : value));
  return (
    <View style={{ marginBottom: space.lg }} accessibilityLabel={label}>
      <FieldLabel label={label} optional />
      <View style={styles.checkGrid}>
        {options.map((o) => (
          <View key={o.value} style={{ width: tablet ? '48%' : '100%' }}>
            <CheckRow label={o.label} checked={value.includes(o.value)} onPress={() => toggle(o.value)} boxed={false}
              disabled={!!max && value.length >= max && !value.includes(o.value)} />
          </View>
        ))}
      </View>
      {helper ? <Text style={careersStyles.caption}>{helper}</Text> : null}
    </View>
  );
}

const draftFrom = (t: TalentMine | null): Draft => ({
  families: t?.interests?.families.map((x) => x.key) || [], levels: t?.interests?.levels.map((x) => x.key) || [],
  modes: t?.interests?.modes.map((x) => x.key) || [], countries: t?.interests?.countries.map((x) => x.key) || [],
  note: t?.interests?.note || '', cvLink: t?.cvLink || '', consent: false,
});

export function TalentTab() {
  const nav = useNavigation<any>();
  const toast = useToast();
  const { me } = useCareers();
  const { meta, error: metaError } = useMeta();
  const r = useResource(() => Careers.talent(), []);
  const [editing, setEditing] = useState(false);
  // null: the form shows what is saved (draftFrom(data)) until the person changes something.
  const [changed, setChanged] = useState<Draft | null>(null);
  const [local, setLocal] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const data = r.data;
  const draft = changed || draftFrom(data);

  const families = useMemo<Opt[]>(() => (meta?.families || []).map((f) => ({ value: f.key, label: f.name })), [meta]);
  const levels = useMemo<Opt[]>(() => (meta?.levels || []).map((l) => ({ value: l.key, label: l.name })), [meta]);
  const modes = useMemo<Opt[]>(() => (meta?.workModes || []).map((m) => ({ value: m.key, label: m.name })), [meta]);
  const countries = useMemo<Opt[]>(() => (meta?.countries || []).filter((c) => c.code !== 'WW').map((c) => ({ value: c.code, label: c.name })), [meta]);

  if (isPaused(r.error)) return <Paused />;
  if (r.loading && !data) return <SkeletonList rows={3} />;
  if (r.error && !data) return <ErrorState message={errorMessage(r.error)} onRetry={r.retry} />;
  if (!data) return null;

  const set = <K extends keyof Draft>(k: K) => (v: Draft[K]) => { setChanged({ ...draft, [k]: v }); setLocal((l) => (l[k] ? { ...l, [k]: '' } : l)); };

  const save = async () => {
    const l: Record<string, string> = {};
    if (!draft.families.length) l.families = 'Choose at least one department';
    if (draft.cvLink.trim() && !/^https:\/\//i.test(draft.cvLink.trim())) l.cvLink = 'Paste the sharing link that starts with https://';
    if (!draft.consent) l.consent = 'Confirm that you have read the privacy notice';
    setLocal(l);
    if (Object.values(l).some(Boolean)) return;
    setBusy(true);
    setError(null);
    try {
      const next = await Careers.joinTalent({
        families: draft.families, levels: draft.levels, modes: draft.modes, countries: draft.countries, note: draft.note.trim(),
        cvLink: draft.cvLink.trim(), consent: true, noticeVersion: data.noticeVersion,
      });
      r.setData(next);
      setChanged(null);
      setEditing(false);
      toast.show(data.member ? `Saved. You stay in the talent community until ${formatDate(next.until)}.` : 'You joined the talent community.');
    } catch (e) {
      setError(e);
      // The notice changed while the page was open: load the new version, and ask again.
      if ((e as any)?.code === 'NOTICE_CHANGED') r.reload();
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    setBusy(true);
    try {
      r.setData(await Careers.leaveTalent());
      setLeaving(false);
      toast.show('You left the talent community. Your interests were deleted.');
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const intro = (
    <Text style={[careersStyles.body, { marginBottom: space.lg }]}>
      Tell us the kind of work you would like to do at Sambandh Setu. If a role that fits opens, a recruiter may contact you about it. Joining is not an application, it lasts {data.months} months unless you renew it, and you can leave at any time.
    </Text>
  );

  if (data.member && !editing) {
    const i = data.interests;
    return (
      <Section title="You are in the talent community" subtitle={`Since ${formatDate(data.joinedAt)}. Until ${formatDate(data.until)}, unless you renew or leave.`}>
        <Panel>
          <KeyValueList items={[
            { label: 'Departments', value: i?.families.map((x) => x.name).join(', ') },
            { label: 'Levels', value: i?.levels.map((x) => x.name).join(', ') || 'Any' },
            { label: 'Work modes', value: i?.modes.map((x) => x.name).join(', ') || 'Any' },
            { label: 'Countries', value: i?.countries.map((x) => x.name).join(', ') || 'Not chosen' },
            { label: 'Your note', value: i?.note },
            { label: 'CV link', value: data.cvLink || 'Not added' },
          ]} />
          <Text style={[careersStyles.caption, { marginTop: space.md }]}>
            Recruiters and administrators of the hiring system can see these details with your name, email address, phone number and links. Every time they look is logged.
          </Text>
          <View style={styles.buttons}>
            <Button title="Change or renew" variant="outline" full={false} onPress={() => { setChanged(null); setLocal({}); setError(null); setEditing(true); }} />
            <Button title="Leave the talent community" variant="dangerOutline" full={false} onPress={() => setLeaving(true)} />
          </View>
        </Panel>
        <ConfirmDialog visible={leaving} destructive busy={busy} title="Leave the talent community?" confirmLabel="Leave"
          message="Your interests will be deleted, and recruiters will no longer see you in the talent community. Your applications and alerts are not affected."
          onCancel={() => setLeaving(false)} onConfirm={leave} />
      </Section>
    );
  }

  const general = error && !['families', 'levels', 'modes', 'countries', 'note', 'cvLink', 'consent', 'noticeVersion'].some((k) => fieldError(error, k)) ? errorMessage(error) : null;
  return (
    <Section title={data.member ? 'Change or renew your interests' : 'Join the talent community'}>
      {intro}
      {me?.restricted ? (
        <Banner tone="info" style={{ marginBottom: space.lg }} text="The use of your data is restricted, so you cannot join the talent community until the restriction is lifted." />
      ) : null}
      <Panel>
        {metaError ? <Banner tone="warning" text="The lists of departments and countries could not be loaded. Please try again later." style={{ marginBottom: space.md }} /> : null}
        <ChosenList label="Departments you are interested in" options={families} value={draft.families} onChange={set('families')} max={LIMITS.families}
          error={local.families || fieldError(error, 'families')} />
        <Checks label="Levels" options={levels} value={draft.levels} onChange={set('levels')} max={LIMITS.levels} helper={`Up to ${LIMITS.levels}. None chosen means any level.`} />
        <Checks label="Work modes" options={modes} value={draft.modes} onChange={set('modes')} helper="None chosen means any work mode." />
        <ChosenList label="Countries you would like to work in" options={countries} value={draft.countries} onChange={set('countries')} max={LIMITS.countries}
          error={fieldError(error, 'countries')}
          picker={(add) => <CountryField label="Countries you would like to work in" optional value="" onChange={add} countries={meta?.countries} placeholder={draft.countries.length ? 'Add another country' : 'Choose a country'} />} />
        <TextField label="A note for recruiters" optional multiline value={draft.note} onChangeText={set('note')} maxLength={NOTE_MAX} counter={NOTE_MAX}
          placeholder="For example: the kind of problems you like to work on, or when you could start." error={fieldError(error, 'note')} />
        <TextField label="Link to your CV" optional value={draft.cvLink} onChangeText={set('cvLink')} placeholder="https://drive.google.com/file/d/…"
          autoCapitalize="none" autoCorrect={false} keyboardType="url" textContentType="URL" maxLength={500} icon="link-outline"
          error={local.cvLink || fieldError(error, 'cvLink')}
          helper="A view-only sharing link from Google Drive, OneDrive, Dropbox or similar. It also fills in your next application." />
        <CheckRow checked={draft.consent} onPress={() => set('consent')(!draft.consent)}
          label="I have read the privacy notice for applicants, and I am happy for recruiters to contact me about roles that fit." />
        <Pressable onPress={() => nav.navigate('CareersPrivacy')} accessibilityRole="link" style={{ alignSelf: 'flex-start', marginTop: space.xs, marginBottom: space.md }}>
          <Text style={careersStyles.link}>Read the privacy notice for applicants</Text>
        </Pressable>
        {local.consent || fieldError(error, 'consent') ? <Text style={styles.error}>{local.consent || fieldError(error, 'consent')}</Text> : null}
        {fieldError(error, 'noticeVersion') ? <Banner tone="warning" text="The privacy notice has changed. Please read it again, then confirm." style={{ marginBottom: space.md }} /> : null}
        {general ? <Banner tone="error" text={general} style={{ marginBottom: space.md }} /> : null}
        <View style={styles.buttons}>
          <Button title={data.member ? 'Save and renew' : 'Join the talent community'} full={false} loading={busy} disabled={!!me?.restricted} onPress={save} />
          {data.member ? <Button title="Cancel" variant="ghost" full={false} onPress={() => { setChanged(null); setEditing(false); }} /> : null}
        </View>
      </Panel>
    </Section>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.text },
  roleLink: { paddingVertical: 4, alignItems: 'flex-start' },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, marginTop: space.sm, flexWrap: 'wrap' },
  actionGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' },
  emailRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  chosen: { backgroundColor: '#FFFFFF', borderRadius: 10, borderWidth: 1, borderColor: colors.border, marginTop: -space.sm, marginBottom: space.xs },
  chosenRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: 6 },
  chosenBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  checkGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  error: { fontFamily: fonts.medium, fontSize: 13, color: colors.danger, marginBottom: space.md },
});
