/**
 * CareersDashboard (/careers/me/:tab?): the candidate's applications, saved roles, job alerts, the
 * talent community, notifications, and account and privacy (details, email copies, data download,
 * privacy requests, sign out). The tab lives in the route
 * (tab: applications | saved | alerts | talent | notifications | account).
 */
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { colors, fonts, radius, space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { Button, Card, ConfirmDialog, EmptyState, ErrorState, InfoNote, Loading, SkeletonList, TextField, ToggleRow, UnderlineTabs, useToast } from '../../ui';
import { Careers, DOWNLOADS_ON_WEB, errorMessage } from '../../careers/api';
import { useCareers } from '../../careers/CareersContext';
import { useDocumentMeta } from '../../careers/meta';
import { formatDate, timeAgo } from '../../careers/format';
import type { CandidateApplicationItem, Notification, PrivacyKind, PrivacyRequest, SavedRole } from '../../careers/types';
import { Banner, CareersLayout, NoteDialog, Panel, Paused, RoleCard, Section, StatusPill, careersStyles, fieldError, isCode, isPaused } from '../../careers/ui';
import { SignInGate, nextLink } from '../../careers/ui/candidate-auth';
import { CountryField, PHONE_ERROR, PHONE_HINT, type Resource, TimeZoneField, isTimeZone, phoneOk, useMeta, useResource } from '../../careers/ui/candidate-kit';
import { AlertsTab, TalentTab } from './AlertsTalent';

type TabKey = 'applications' | 'saved' | 'alerts' | 'talent' | 'notifications' | 'account';
const TABS: { key: TabKey; label: string }[] = [
  { key: 'applications', label: 'Applications' },
  { key: 'saved', label: 'Saved roles' },
  { key: 'alerts', label: 'Job alerts' },
  { key: 'talent', label: 'Talent community' },
  { key: 'notifications', label: 'Notifications' },
  { key: 'account', label: 'Account and privacy' },
];

type Notifications = { items: Notification[]; unread: number };

export function CareersDashboard() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { wide } = useLayout();
  const { ready, account, me, staff } = useCareers();
  const tab: TabKey = TABS.find((t) => t.key === route.params?.tab)?.key || 'applications';
  useDocumentMeta({ title: 'Your applications · Careers · Sambandh Setu', noindex: true });
  const notes = useResource<Notifications>(() => Careers.notifications(), [account?.id], !!account);

  if (!ready) return <CareersLayout active="me"><Loading label="Loading your careers account" /></CareersLayout>;
  if (!account) {
    return (
      <CareersLayout active="me">
        <SignInGate title={tab === 'talent' ? 'Sign in to join the talent community' : tab === 'alerts' ? 'Sign in to see your job alerts' : 'Sign in to see your applications'}
          next={{ name: 'CareersDashboard', params: route.params?.tab ? { tab } : undefined }}
          text={tab === 'talent'
            ? 'The talent community is part of your careers account: tell us the kind of work you would like, and a recruiter may contact you if a role fits.'
            : 'Your applications, saved roles, job alerts and messages from the hiring team are in your careers account.'} />
      </CareersLayout>
    );
  }

  const unread = notes.data?.unread || 0;
  const options = TABS.map((t) => ({ key: t.key, label: t.key === 'notifications' && unread ? `Notifications (${unread})` : t.label }));
  const isStaff = !!me?.hiringAccess || !!staff;
  return (
    <CareersLayout active="me" maxWidth={1040}>
      <View style={[styles.head, !wide && { flexDirection: 'column', alignItems: 'stretch' }]}>
        <View style={{ flex: wide ? 1 : undefined, minWidth: 0 }}>
          <Text style={styles.title} accessibilityRole="header">Your careers account</Text>
          <Text style={careersStyles.meta} numberOfLines={2}>{[me?.profile.name || account.name, account.email].filter(Boolean).join(' · ')}</Text>
        </View>
        {isStaff ? <Button title="Open the hiring console" icon="shield-half-outline" variant="outline" full={!wide} onPress={() => nav.navigate('ConsoleHome')} /> : null}
      </View>
      {me?.emailVerificationRequired ? (
        <Banner tone="warning" title="Confirm your email address" text="You need to confirm it before you can send an application." style={{ marginBottom: space.lg }}
          action="Confirm" onAction={() => nav.navigate('CareersVerify', nextLink({ name: 'CareersDashboard', params: { tab } }))} />
      ) : null}
      {me?.restricted ? (
        <Banner tone="info" title="The use of your data is restricted" style={{ marginBottom: space.lg }}
          text="We keep your data, but the hiring team cannot move your applications, record decisions, schedule interviews or send you messages until the restriction is lifted." />
      ) : null}
      <UnderlineTabs options={options} value={tab} onChange={(k) => nav.setParams({ tab: k })} style={{ marginBottom: space.xl }} />
      {tab === 'applications' ? <ApplicationsTab />
        : tab === 'saved' ? <SavedTab />
          : tab === 'alerts' ? <AlertsTab />
            : tab === 'talent' ? <TalentTab />
              : tab === 'notifications' ? <NotificationsTab res={notes} />
                : <AccountTab />}
    </CareersLayout>
  );
}

// ---------------- Applications ----------------

function ApplicationsTab() {
  const nav = useNavigation<any>();
  const toast = useToast();
  const r = useResource(() => Careers.myApplications(), []);
  const [del, setDel] = useState<CandidateApplicationItem | null>(null);
  const [busy, setBusy] = useState(false);

  if (r.loading && !r.data) return <SkeletonList rows={3} />;
  if (r.error && !r.data) return <ErrorState message={errorMessage(r.error)} onRetry={r.retry} />;
  const items = r.data?.items || [];
  if (!items.length) {
    return (
      <EmptyState icon="briefcase-outline" title="You haven't applied for a role yet" action="Browse open roles" onAction={() => nav.navigate('CareersJobs')}
        text="When you start an application it appears here, so you can finish it later and follow what happens next." />
    );
  }
  const unsent = items.filter((a) => a.status === 'draft');
  const active = items.filter((a) => a.status === 'active');
  const closed = items.filter((a) => a.status !== 'draft' && a.status !== 'active');

  const remove = async () => {
    if (!del) return;
    setBusy(true);
    try {
      await Careers.deleteDraft(del.id);
      r.setData({ items: items.filter((x) => x.id !== del.id) });
      toast.show('Application deleted');
      setDel(null);
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      {r.error ? <Banner tone="warning" text={`We couldn't refresh this list. ${errorMessage(r.error)}`} style={{ marginBottom: space.lg }} /> : null}
      {unsent.length ? (
        <Section title="Not sent yet" subtitle="Your answers are saved. Finish and send an application when you're ready.">
          <View style={{ gap: space.md }}>
            {unsent.map((a) => (
              <AppRow key={a.id} item={a} line={`Last saved ${timeAgo(a.updatedAt)}`}
                actions={(
                  <>
                    <Button title="Continue" size="sm" full={false} arrow onPress={() => nav.navigate('CareersApply', { slug: a.role.slug })} accessibilityLabel={`Continue your application for ${a.role.title}`} />
                    <Button title="Delete" size="sm" full={false} variant="dangerOutline" onPress={() => setDel(a)} accessibilityLabel={`Delete your unsent application for ${a.role.title}`} />
                  </>
                )} />
            ))}
          </View>
        </Section>
      ) : null}
      {active.length ? (
        <Section title="In progress">
          <View style={{ gap: space.md }}>
            {active.map((a) => (
              <AppRow key={a.id} item={a} line={`Sent ${formatDate(a.submittedAt)}`} onPress={() => nav.navigate('CareersApplication', { id: a.id })} />
            ))}
          </View>
        </Section>
      ) : null}
      {closed.length ? (
        <Section title="Closed">
          <View style={{ gap: space.md }}>
            {closed.map((a) => (
              <AppRow key={a.id} item={a} line={a.submittedAt ? `Sent ${formatDate(a.submittedAt)} · updated ${formatDate(a.updatedAt)}` : `Updated ${formatDate(a.updatedAt)}`}
                onPress={() => nav.navigate('CareersApplication', { id: a.id })} />
            ))}
          </View>
        </Section>
      ) : null}
      <ConfirmDialog visible={!!del} destructive busy={busy} title="Delete this application?" confirmLabel="Delete application" onCancel={() => setDel(null)} onConfirm={remove}
        message={del ? `Your answers and files for ${del.role.title} will be deleted. It was never sent, so the hiring team has not seen it. This can't be undone.` : ''} />
    </View>
  );
}

function AppRow({ item, line, onPress, actions }: { item: CandidateApplicationItem; line: string; onPress?: () => void; actions?: React.ReactNode }) {
  const { tablet } = useLayout();
  const label = item.status === 'active' ? item.stage || item.statusName : item.statusName;
  const unread = item.unreadMessages || 0;
  const body = (
    <View style={{ flexDirection: tablet ? 'row' : 'column', alignItems: tablet ? 'center' : 'stretch', gap: space.md }}>
      <View style={{ flex: tablet ? 1 : undefined, minWidth: 0, gap: 3 }}>
        <Text style={styles.appTitle} numberOfLines={2}>{item.role.title}</Text>
        <Text style={careersStyles.meta} numberOfLines={1}>{[item.role.family, `Reference ${item.ref}`].filter(Boolean).join(' · ')}</Text>
        <Text style={careersStyles.caption}>{line}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
        {unread ? (
          <View style={styles.badge} accessibilityLabel={`${unread} new message${unread === 1 ? '' : 's'}`}>
            <Ionicons name="mail-unread-outline" size={13} color="#fff" />
            <Text style={styles.badgeText}>{unread} new message{unread === 1 ? '' : 's'}</Text>
          </View>
        ) : null}
        <StatusPill status={item.status} label={label} kind="application" />
        {actions}
        {onPress ? <Ionicons name="chevron-forward" size={18} color={colors.faint} /> : null}
      </View>
    </View>
  );
  if (onPress) {
    return (
      <Card onPress={onPress} accessibilityLabel={`${item.role.title}. ${label}.${unread ? ` ${unread} new messages.` : ''} Open the application`}>
        {body}
      </Card>
    );
  }
  return <Card>{body}</Card>;
}

// ---------------- Saved roles ----------------

function SavedTab() {
  const nav = useNavigation<any>();
  const toast = useToast();
  const { tablet } = useLayout();
  const r = useResource(() => Careers.savedRoles(), []);
  const [busy, setBusy] = useState<string | null>(null);

  if (isPaused(r.error)) return <Paused />;
  if (r.loading && !r.data) return <SkeletonList rows={3} />;
  if (r.error && !r.data) return <ErrorState message={errorMessage(r.error)} onRetry={r.retry} />;
  const items = r.data?.items || [];
  const hidden = r.data?.hidden || 0;

  const remove = async (role: SavedRole) => {
    if (busy) return;
    setBusy(role.roleId);
    try {
      r.setData(await Careers.unsaveRole(role.roleId));
      toast.show('Removed from your saved roles');
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View>
      {!items.length ? (
        <EmptyState icon="bookmark-outline" title="No saved roles" action="Browse open roles" onAction={() => nav.navigate('CareersJobs')}
          text="Save roles you're interested in from the jobs list, and they'll appear here." />
      ) : (
        <View style={styles.grid}>
          {items.map((role) => (
            <View key={role.roleId} style={{ width: tablet ? '49%' : '100%', gap: 4 }}>
              <RoleCard role={role} saved onToggleSave={() => remove(role)} onPress={() => nav.navigate('CareersRole', { slug: role.slug })} />
              <Text style={[careersStyles.caption, { paddingHorizontal: 4 }]}>Saved {timeAgo(role.savedAt)}</Text>
            </View>
          ))}
        </View>
      )}
      {hidden ? (
        <InfoNote style={{ marginTop: space.lg }}
          text={`${hidden} saved role${hidden === 1 ? ' is' : 's are'} no longer listed, so ${hidden === 1 ? 'it is' : 'they are'} not shown here.`} />
      ) : null}
    </View>
  );
}

// ---------------- Notifications ----------------

function NotificationsTab({ res }: { res: Resource<Notifications> }) {
  const nav = useNavigation<any>();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (res.loading && !res.data) return <SkeletonList rows={3} />;
  if (res.error && !res.data) return <ErrorState message={errorMessage(res.error)} onRetry={res.retry} />;
  const items = res.data?.items || [];
  const unread = res.data?.unread || 0;

  const readAll = async () => {
    setBusy(true);
    try {
      await Careers.readNotifications();
      res.setData({ items: items.map((n) => ({ ...n, read: true })), unread: 0 });
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!items.length) {
    return <EmptyState icon="notifications-outline" title="No notifications yet" text="We'll let you know here when something happens with your applications." />;
  }
  return (
    <Section subtitle={unread ? `${unread} unread` : 'You are up to date.'}
      action={unread ? <Button title="Mark all as read" size="sm" variant="ghost" full={false} icon="checkmark-done-outline" loading={busy} onPress={readAll} /> : undefined}>
      <View style={styles.list}>
        {items.map((n, i) => {
          const opens = n.refType === 'application' && !!n.refId;
          const content = (
            <View style={[styles.note, i < items.length - 1 && styles.noteBorder]}>
              <View style={[styles.dot, n.read && { backgroundColor: 'transparent' }]} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text style={[styles.noteTitle, !n.read && { fontFamily: fonts.bold }]}>{n.title}</Text>
                {n.body ? <Text style={careersStyles.meta}>{n.body}</Text> : null}
                <Text style={careersStyles.caption}>{timeAgo(n.createdAt)}{n.read ? '' : ' · New'}</Text>
              </View>
              {opens ? <Ionicons name="chevron-forward" size={18} color={colors.faint} /> : null}
            </View>
          );
          return opens ? (
            <Pressable key={n.id} onPress={() => nav.navigate('CareersApplication', { id: n.refId })} accessibilityRole="link"
              accessibilityLabel={`${n.read ? '' : 'New. '}${n.title}. Open the application`} style={({ hovered }: any) => [hovered && { backgroundColor: colors.primarySoft }]}>
              {content}
            </Pressable>
          ) : <View key={n.id}>{content}</View>;
        })}
      </View>
    </Section>
  );
}

// ---------------- Account and privacy ----------------

function AccountTab() {
  const { me, refresh } = useCareers();
  if (!me) return <ErrorState message="We couldn't load your account details." onRetry={() => { refresh(); }} />;
  return (
    <View>
      <ProfileSection />
      <PreferencesSection />
      <DataSection />
      <PrivacySection />
      <SignOutSection />
    </View>
  );
}

function ProfileSection() {
  const { me, refresh } = useCareers();
  const toast = useToast();
  const { meta } = useMeta();
  const fromMe = () => ({ name: me?.profile.name || '', phone: me?.profile.phone || '', country: me?.profile.country || '', timezone: me?.profile.timezone || '' });
  const [f, setF] = useState(fromMe);
  const [local, setLocal] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setF(fromMe()); }, [me?.account.id]);
  if (!me) return null;
  const set = (k: keyof typeof f) => (v: string) => { setF((s) => ({ ...s, [k]: v })); setLocal((l) => (l[k] ? { ...l, [k]: '' } : l)); };
  const p = me.profile;
  const changed = f.name !== p.name || f.phone !== p.phone || f.country !== p.country || f.timezone !== p.timezone;

  const save = async () => {
    const l: Record<string, string> = {};
    if (f.name.trim().length < 2) l.name = 'Enter your name (at least 2 characters)';
    if (f.phone.trim() && !phoneOk(f.phone)) l.phone = PHONE_ERROR;
    if (f.timezone.trim() && !isTimeZone(f.timezone)) l.timezone = 'Choose a time zone such as Asia/Kolkata';
    setLocal(l);
    if (Object.values(l).some(Boolean)) return;
    setBusy(true);
    setError(null);
    try {
      await Careers.updateMe({ name: f.name.trim(), phone: f.phone.trim(), country: f.country, timezone: f.timezone.trim() });
      await refresh();
      toast.show('Your details are saved');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const general = error && !['name', 'phone', 'country', 'timezone'].some((k) => fieldError(error, k)) ? errorMessage(error) : null;
  return (
    <Section title="Your details" subtitle="These fill in your next application. Applications you have already sent keep the details they were sent with.">
      <Panel>
        <TextField label="Name" required value={f.name} onChangeText={set('name')} autoComplete="name" maxLength={80} error={local.name || fieldError(error, 'name')} />
        <View style={{ marginBottom: space.lg }}>
          <Text style={careersStyles.label}>Email address</Text>
          <Text style={[careersStyles.body, { color: colors.text, marginTop: 4 }]}>{me.account.email}</Text>
          <Text style={careersStyles.caption}>{me.account.emailVerified ? 'Confirmed' : 'Not confirmed yet'}</Text>
        </View>
        <TextField label="Phone number" optional value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber"
          placeholder="+91 98765 43210" helper={PHONE_HINT} maxLength={24} error={local.phone || fieldError(error, 'phone')} />
        <CountryField optional value={f.country} onChange={set('country')} countries={meta?.countries} error={fieldError(error, 'country')} />
        <TimeZoneField optional value={f.timezone} onChangeText={set('timezone')} error={local.timezone || fieldError(error, 'timezone')} />
        {general ? <Banner tone="error" text={general} style={{ marginBottom: space.md }} /> : null}
        <Button title="Save details" onPress={save} loading={busy} disabled={!changed} full={false} />
      </Panel>
    </Section>
  );
}

function PreferencesSection() {
  const { me, refresh } = useCareers();
  const toast = useToast();
  const [value, setValue] = useState(me?.profile.communicationPreferences?.email !== false);
  const [busy, setBusy] = useState(false);
  const change = async (v: boolean) => {
    setValue(v);
    setBusy(true);
    try {
      await Careers.updateMe({ communicationPreferences: { email: v } });
      await refresh();
      toast.show(v ? 'Email copies are on' : 'Email copies are off');
    } catch (e) {
      setValue(!v);
      toast.show(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="Communication">
      <Panel style={{ paddingVertical: 0 }}>
        <ToggleRow title="Email me copies of messages" value={value} onChange={change} disabled={busy} last icon="mail-outline"
          description="Messages from the hiring team always appear in your careers account. An email copy is sent only when this is on and the hiring team sends email copies." />
      </Panel>
    </Section>
  );
}

function DataSection() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'info' | 'error'; text: string } | null>(null);
  const download = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await Careers.exportData();
      setMsg({ tone: 'success', text: 'Your careers data is downloading as a JSON file.' });
    } catch (e) {
      setMsg({ tone: isCode(e, 'WEB_ONLY') ? 'info' : 'error', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="Download your data" subtitle="A copy of the data in your careers account: your details, applications, answers and messages, as a JSON file.">
      <Panel>
        {Platform.OS === 'web'
          ? <Button title="Download my data" icon="download-outline" variant="outline" full={false} onPress={download} loading={busy} />
          : <InfoNote text={DOWNLOADS_ON_WEB} />}
        {msg ? <Banner tone={msg.tone} text={msg.text} style={{ marginTop: space.md }} /> : null}
        <Text style={[careersStyles.caption, { marginTop: space.md }]}>
          For a full copy that also includes the hiring team's notes, scorecards and decisions, ask for one under Privacy requests.
        </Text>
      </Panel>
    </Section>
  );
}

const KIND_ACTION: Record<string, { button: string; confirm: string; note: string; minLength?: number }> = {
  access: { button: 'Ask for a copy', confirm: 'Ask for a full copy', note: 'Anything we should know' },
  correct: { button: 'Ask for a correction', confirm: 'Send the request', note: 'What is wrong, and what should it say?', minLength: 10 },
  restrict: { button: 'Restrict', confirm: 'Restrict the use of my data', note: 'Anything we should know' },
  delete: { button: 'Delete my data', confirm: 'Delete my data', note: 'Anything we should know' },
};
const REQUEST_TONE: Record<string, string> = { received: 'in_review', completed: 'open', declined: 'closed' };

function PrivacySection() {
  const nav = useNavigation<any>();
  const toast = useToast();
  const { tablet } = useLayout();
  const { signOut, refresh } = useCareers();
  const r = useResource(() => Careers.privacyRequests(), []);
  const apps = useResource(() => Careers.myApplications(), []);
  const [kind, setKind] = useState<PrivacyKind | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<string | null>(null);

  const send = async (detail: string) => {
    if (!kind) return;
    setBusy(true);
    setError(null);
    try {
      const res = await Careers.createPrivacyRequest({ kind: kind.key, ...(detail ? { detail } : {}) });
      setKind(null);
      if (res.accountClosed) {
        await signOut();
        toast.show('Your careers data was deleted and your careers account is closed.');
        nav.navigate('CareersHome');
        return;
      }
      const req = res.request as PrivacyRequest | undefined;
      const withdrawn = Number(res.withdrawn) || 0;
      const parts = [`We received your request${req?.ref ? ` (${String(req.ref)})` : ''}.`];
      if (withdrawn) parts.push(`${withdrawn} application${withdrawn === 1 ? ' that was' : 's that were'} in progress ${withdrawn === 1 ? 'has' : 'have'} been withdrawn.`);
      if (req?.status === 'completed') parts.push('It has been completed.');
      else if (req?.dueAt) parts.push(`We aim to answer by ${formatDate(req.dueAt)}.`);
      setResult(parts.join(' '));
      r.reload();
      apps.reload();
      refresh();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const data = r.data;
  const activeCount = (apps.data?.items || []).filter((a) => a.status === 'active').length;
  const action = kind ? KIND_ACTION[kind.key] || { button: 'Ask', confirm: 'Send the request', note: 'Anything we should know' } : null;
  const deleteNote = kind?.key === 'delete'
    ? `${activeCount ? `You have ${activeCount} application${activeCount === 1 ? '' : 's'} in progress: ${activeCount === 1 ? 'it' : 'they'} will be withdrawn straight away. ` : ''}Once the request is completed, this can't be undone.`
    : '';

  return (
    <Section title="Privacy requests" subtitle={data ? `We aim to answer within ${data.responseDays} days. A person handles every request.` : undefined}>
      {r.loading && !data ? <SkeletonList rows={2} /> : r.error && !data ? <ErrorState message={errorMessage(r.error)} onRetry={r.retry} /> : data ? (
        <View style={{ gap: space.lg }}>
          {result ? <Banner tone="success" text={result} /> : null}
          {data.items.length ? (
            <View style={styles.list}>
              {data.items.map((p, i) => (
                <View key={p.id} style={[styles.reqRow, i < data.items.length - 1 && styles.noteBorder]}>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={styles.noteTitle}>{p.kindName || p.kind}</Text>
                    <Text style={careersStyles.caption}>
                      {[p.ref ? String(p.ref) : '', `Sent ${formatDate(p.createdAt)}`, p.status === 'received' && p.dueAt ? `answer due by ${formatDate(p.dueAt)}` : '',
                        p.completedAt ? `closed ${formatDate(String(p.completedAt))}` : ''].filter(Boolean).join(' · ')}
                    </Text>
                    {typeof p.outcome === 'string' && p.outcome ? <Text style={careersStyles.meta}>{p.outcome}</Text> : null}
                  </View>
                  <StatusPill status={REQUEST_TONE[p.status] || p.status} label={p.statusName || p.status} />
                </View>
              ))}
            </View>
          ) : null}
          <View style={styles.list}>
            {data.kinds.map((k, i) => {
              const why = k.open ? 'You have an open request of this kind. We will answer it first.'
                : k.key === 'restrict' && data.restricted ? 'The use of your data is already restricted.' : '';
              const a = KIND_ACTION[k.key] || { button: 'Ask' };
              return (
                <View key={k.key} style={[styles.kindRow, !tablet && { flexDirection: 'column', alignItems: 'stretch' }, i < data.kinds.length - 1 && styles.noteBorder]}>
                  <View style={{ flex: tablet ? 1 : undefined, minWidth: 0, gap: 2 }}>
                    <Text style={styles.noteTitle}>{k.name}</Text>
                    <Text style={careersStyles.meta}>{k.description}</Text>
                    {why ? <Text style={[careersStyles.caption, { color: colors.primaryText }]}>{why}</Text> : null}
                  </View>
                  <Button title={a.button} size="sm" full={false} variant={k.key === 'delete' ? 'dangerOutline' : 'outline'} disabled={!!why}
                    accessibilityLabel={`${k.name}: ${a.button}`} onPress={() => { setError(null); setResult(null); setKind(k); }} />
                </View>
              );
            })}
          </View>
        </View>
      ) : null}
      <NoteDialog visible={!!kind} title={kind?.name || ''} confirmLabel={action?.confirm || 'Send'} busy={busy} destructive={kind?.key === 'delete'}
        message={kind ? `${kind.description}${deleteNote ? ` ${deleteNote}` : ''}` : ''} noteLabel={action?.note} minLength={action?.minLength || 0}
        required={!!action?.minLength} error={error ? errorMessage(error) : null} onCancel={() => setKind(null)} onConfirm={send} />
    </Section>
  );
}

function SignOutSection() {
  const nav = useNavigation<any>();
  const { signOut } = useCareers();
  const [busy, setBusy] = useState<'one' | 'all' | null>(null);
  const out = async (everywhere: boolean) => {
    setBusy(everywhere ? 'all' : 'one');
    try { await signOut(everywhere); } finally { setBusy(null); }
    nav.navigate('CareersHome');
  };
  return (
    <Section title="Sign out">
      <Panel>
        <Text style={[careersStyles.body, { marginBottom: space.md }]}>Signing out of Careers doesn't change a Sambandh dating account.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <Button title="Sign out" icon="log-out-outline" variant="outline" full={false} loading={busy === 'one'} disabled={!!busy} onPress={() => out(false)} />
          <Button title="Sign out on every device" variant="ghost" full={false} loading={busy === 'all'} disabled={!!busy} onPress={() => out(true)} />
        </View>
      </Panel>
    </Section>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.lg },
  title: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 36, color: colors.text },
  appTitle: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.text },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontFamily: fonts.semibold, fontSize: 12, color: '#fff' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.md },
  list: { backgroundColor: '#FFFFFF', borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.lg },
  noteBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  noteTitle: { fontFamily: fonts.semibold, fontSize: 14.5, lineHeight: 21, color: colors.text },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.primary, marginTop: 6 },
  reqRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  kindRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
});
