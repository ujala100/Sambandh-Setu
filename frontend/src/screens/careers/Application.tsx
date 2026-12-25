/**
 * CareersApplication (/careers/me/applications/:id): one of the candidate's applications. Where it is
 * and what happens next, interviews in the candidate's time zone (accept, or ask for another time),
 * messages with the hiring team, the files and details they sent, the history, and withdrawing.
 * An application that was never sent can be continued or deleted here.
 */
import React, { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { colors, fonts, radius, space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { Button, ConfirmDialog, EmptyState, ErrorState, type IconName, Loading, TextField, TextLink, useToast } from '../../ui';
import { ApiError, Careers, errorMessage, openFileLink } from '../../careers/api';
import { useCareers } from '../../careers/CareersContext';
import { useDocumentMeta } from '../../careers/meta';
import { fileSize, formatDate, formatDateTime, formatLocations, formatOfferPay } from '../../careers/format';
import type { CandidateApplication, CandidateDocument, CandidateInterview, CandidateMessage, CandidateOffer, RoleQuestion } from '../../careers/types';
import { Banner, CareersLayout, KeyValueList, NavLink, NoteDialog, Panel, Paused, Section, StatusPill, Timeline, careersStyles, fieldError, isCode, isPaused } from '../../careers/ui';
import { SignInGate } from '../../careers/ui/candidate-auth';
import { countryName, deviceTimeZone, isNotFound, isTimeZone, useMeta, useResource } from '../../careers/ui/candidate-kit';

type SetApp = React.Dispatch<React.SetStateAction<CandidateApplication | null>>;

const DOC_KINDS: Record<string, string> = { cv: 'CV', cover_letter: 'Cover letter', portfolio: 'Portfolio' };
const SAFETY = 'Sambandh Setu never asks applicants to pay for anything, and never asks for ID documents or bank details in a message. If a message asks for any of these, please don\'t reply.';

const CLOSED: Record<string, { title: string; text: string; tone: 'success' | 'info' }> = {
  hired: { tone: 'success', title: "You've been hired", text: 'Congratulations, and thank you for applying. The hiring team will contact you about what happens next, such as your start date.' },
  not_selected: { tone: 'info', title: 'Not selected this time', text: "Thank you for applying. The hiring team has decided not to go further with your application for this role. You're welcome to apply for other roles." },
  offer_declined: { tone: 'info', title: 'You declined the offer', text: "This application is closed. Thank you for considering the role. You're welcome to apply for other roles." },
  withdrawn: { tone: 'info', title: 'You withdrew this application', text: "The hiring team won't take it further, and any interviews that were booked have been cancelled." },
};

const duration = (min: number | null | undefined) => {
  if (!min) return '';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h ? `${h} hour${h === 1 ? '' : 's'}` : '', m ? `${m} minute${m === 1 ? '' : 's'}` : ''].filter(Boolean).join(' ');
};
const zoneOpt = (tz?: string) => (tz ? { timeZone: tz } : {});
/** Short date and time in the chosen zone (already checked with isTimeZone). */
const when = (iso: string | null | undefined, tz?: string) => formatDate(iso, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', ...zoneOpt(tz) });
const askedForChange = (i: CandidateInterview) => i.response === 'change_requested' || i.response === 'reschedule';

export function CareersApplication() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const id = route.params?.id ? String(route.params.id) : '';
  const { ready, account } = useCareers();
  useDocumentMeta({ title: 'Your application · Careers · Sambandh Setu', noindex: true });
  const r = useResource(() => Careers.application(id), [id, account?.id], !!account && !!id);

  let body: React.ReactNode;
  if (!ready) body = <Loading label="Loading your application" />;
  else if (!account) {
    body = (
      <SignInGate title="Sign in to see your application" next={{ name: 'CareersApplication', params: { id } }}
        text="Your applications and messages from the hiring team are in your careers account." />
    );
  } else if (r.data && r.data.id === id) {
    body = <ApplicationView key={r.data.id} app={r.data} setApp={r.setData} reload={r.reload} stale={r.error} />;
  } else if (isPaused(r.error)) body = <Paused />;
  else if (!id || isNotFound(r.error) || (r.error instanceof ApiError && r.error.status === 400)) {
    body = (
      <EmptyState icon="document-text-outline" title="We couldn't find this application" action="Go to your applications" onAction={() => nav.navigate('CareersDashboard')}
        text={`It may have been deleted, or it may belong to a different careers account. You're signed in as ${account.email}.`} />
    );
  } else if (r.error) body = <ErrorState message={errorMessage(r.error)} onRetry={r.retry} />;
  else body = <Loading label="Loading your application" />;

  return <CareersLayout active="me" maxWidth={1100}>{body}</CareersLayout>;
}

// ---------------- The page ----------------

type Zone = { tz?: string; chosen: string; device: string; onDevice: boolean; setOnDevice: (v: boolean) => void };

/** The candidate's time zone: the one in their account, else the one in the application, else this device's. */
function useZone(app: CandidateApplication): Zone {
  const { me } = useCareers();
  const valid = (t?: string | null) => (t && isTimeZone(t) ? t.trim() : '');
  const chosen = valid(me?.profile.timezone) || valid(app.form.timezone);
  const device = valid(deviceTimeZone());
  const [onDevice, setOnDevice] = useState(false);
  const tz = (onDevice && device ? device : chosen || device) || undefined;
  return { tz, chosen, device, onDevice: onDevice && !!device, setOnDevice };
}

/** Marks new messages from the hiring team as read, and remembers which were new for this visit. */
function useMarkRead(app: CandidateApplication, setApp: SetApp) {
  const [fresh, setFresh] = useState<string[]>([]);
  const key = app.messages.filter((m) => m.direction === 'to_candidate' && !m.read).map((m) => m.id).join(',');
  const appId = app.id;
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    const ids = key.split(',');
    setFresh((f) => Array.from(new Set([...f, ...ids])));
    Careers.markMessagesRead(appId)
      .then(() => {
        if (live) setApp((a) => (a && a.id === appId ? { ...a, messages: a.messages.map((m) => (ids.includes(m.id) ? { ...m, read: true } : m)) } : a));
      })
      .catch(() => { /* they stay unread and are marked the next time the page opens */ });
    return () => { live = false; };
  }, [appId, key, setApp]);
  return fresh;
}

function ApplicationView({ app, setApp, reload, stale }: { app: CandidateApplication; setApp: SetApp; reload: () => void; stale: unknown }) {
  const { wide } = useLayout();
  const { me } = useCareers();
  const zone = useZone(app);
  const fresh = useMarkRead(app, setApp);
  const draft = app.status === 'draft';

  const next = <NextSteps app={app} zone={zone} reload={reload} />;
  const offer = app.offers?.length || app.waitlist ? <Offer app={app} setApp={setApp} reload={reload} /> : null;
  const interviews = app.interviews.length ? <Interviews app={app} setApp={setApp} reload={reload} zone={zone} /> : null;
  const messages = draft ? null : <Messages app={app} setApp={setApp} reload={reload} zone={zone} fresh={fresh} />;
  const progress = app.status === 'active' && app.steps.length > 1 ? <Progress app={app} /> : null;
  const history = app.timeline.length ? <History app={app} /> : null;
  const files = app.documents.length ? <Files app={app} /> : null;
  const sent = draft ? null : <WhatYouSent app={app} />;
  const about = <AboutRole app={app} />;
  const withdraw = app.canWithdraw ? <Withdraw app={app} setApp={setApp} reload={reload} /> : null;

  return (
    <View>
      <Header app={app} />
      {stale ? <Banner tone="warning" text={`We couldn't refresh this page. ${errorMessage(stale)}`} style={{ marginBottom: space.lg }} /> : null}
      {me?.restricted && !draft ? (
        <Banner tone="info" title="The use of your data is restricted" style={{ marginBottom: space.lg }}
          text="The hiring team can't move this application, schedule interviews or send you messages until the restriction is lifted." />
      ) : null}
      {wide ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.xl }}>
          <View style={{ flex: 1, minWidth: 0 }}>{next}{offer}{interviews}{messages}{sent}</View>
          <View style={{ width: 340 }}>{progress}{history}{files}{about}{withdraw}</View>
        </View>
      ) : (
        <View>{next}{offer}{interviews}{messages}{progress}{files}{sent}{history}{about}{withdraw}</View>
      )}
    </View>
  );
}

function Header({ app }: { app: CandidateApplication }) {
  const label = app.status === 'active' ? app.stage || app.statusName : app.status === 'draft' ? 'Not sent yet' : app.statusName;
  const family = typeof app.role.family === 'string' ? app.role.family : app.role.family?.name;
  return (
    <View style={styles.head}>
      <NavLink screen="CareersDashboard" style={styles.back} accessibilityLabel="Back to your applications">
        <Text style={styles.backText}><Ionicons name="arrow-back" size={14} color={colors.primaryText} /> Your applications</Text>
      </NavLink>
      <Text style={styles.title} accessibilityRole="header">{app.role.title}</Text>
      <Text style={careersStyles.meta}>
        {[family, app.role.partner?.name ? `with ${app.role.partner.name}` : '', `Reference ${app.ref}`].filter(Boolean).join(' · ')}
      </Text>
      <View style={styles.headRow}>
        <StatusPill status={app.status} label={label} kind="application" />
        <Text style={careersStyles.caption}>{app.submittedAt ? `Sent ${formatDate(app.submittedAt)}` : `Last saved ${formatDate(app.updatedAt)}`}</Text>
      </View>
    </View>
  );
}

// ---------------- Where it is and what happens next ----------------

function NextSteps({ app, zone, reload }: { app: CandidateApplication; zone: Zone; reload: () => void }) {
  const nav = useNavigation<any>();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const leave = () => {
    const state = nav.getState?.();
    const prev = state && state.index > 0 ? state.routes[state.index - 1] : null;
    if (prev?.name === 'CareersDashboard') nav.goBack();
    else if (typeof nav.replace === 'function') nav.replace('CareersDashboard');
    else nav.navigate('CareersDashboard');
  };

  const remove = async () => {
    setBusy(true);
    try {
      await Careers.deleteDraft(app.id);
      setConfirm(false);
      toast.show('Application deleted');
      leave();
    } catch (e) {
      setConfirm(false);
      toast.show(errorMessage(e), 'error');
      if (isCode(e, 'ALREADY_SUBMITTED')) reload();
    } finally {
      setBusy(false);
    }
  };

  if (app.status === 'draft') {
    return (
      <View style={styles.block}>
        <Panel style={styles.nextCard}>
          <Text style={careersStyles.h3} accessibilityRole="header">
            {app.canEdit ? "This application hasn't been sent yet" : "This role isn't taking applications now"}
          </Text>
          <Text style={careersStyles.body}>
            {app.canEdit
              ? "Your answers are saved. Finish it and send it when you're ready. The hiring team only sees an application after you send it."
              : "This application was never sent, so the hiring team hasn't seen it. It can't be sent now, but you can delete it."}
          </Text>
          <View style={styles.actions}>
            {app.canEdit ? <Button title="Continue your application" arrow full={false} onPress={() => nav.navigate('CareersApply', { slug: app.role.slug })} /> : null}
            <Button title="Delete it" variant="dangerOutline" full={false} onPress={() => setConfirm(true)} accessibilityLabel={`Delete your unsent application for ${app.role.title}`} />
          </View>
        </Panel>
        <ConfirmDialog visible={confirm} destructive busy={busy} title="Delete this application?" confirmLabel="Delete application" onCancel={() => setConfirm(false)} onConfirm={remove}
          message="Your answers and files for this role will be deleted. It was never sent, so the hiring team hasn't seen it. This can't be undone." />
      </View>
    );
  }

  if (app.status === 'active') {
    const now = Date.now();
    const upcoming = app.interviews.filter((i) => i.status === 'scheduled' && new Date(i.startsAt).getTime() > now);
    const waiting = upcoming.filter((i) => i.response !== 'accepted' && !askedForChange(i));
    const offerOpen = (app.offers || []).find((o) => o.canAnswer);
    return (
      <View style={styles.block}>
        <Panel style={styles.nextCard}>
          <Text style={styles.eyebrow}>Where your application is</Text>
          <Text style={careersStyles.h2} accessibilityRole="header">{app.stage || app.statusName}</Text>
          <Text style={careersStyles.body}>
            A person on the hiring team reviews every application. When yours moves to the next step, you'll see it here and get a notification.
          </Text>
          {offerOpen ? (
            <Banner tone="warning" text={`You have an offer. Please reply to it below by ${formatDate(offerOpen.respondBy)}.`} />
          ) : waiting.length ? (
            <Banner tone="warning" text={waiting.length === 1 ? 'Please reply to the interview invitation below.' : `Please reply to the ${waiting.length} interview invitations below.`} />
          ) : upcoming[0] ? (
            <Line icon="calendar-outline" strong text={`Next: ${upcoming[0].title || (upcoming[0].kind === 'assessment' ? 'Assessment' : 'Interview')}, ${formatDateTime(upcoming[0].startsAt, zone.tz)}`} />
          ) : null}
        </Panel>
      </View>
    );
  }

  const c = CLOSED[app.status] || { tone: 'info' as const, title: app.statusName || 'This application is closed', text: 'This application is closed.' };
  return (
    <View style={styles.block}>
      <Panel style={[styles.nextCard, c.tone === 'success' && { borderColor: '#D3E5D6', backgroundColor: colors.successSoft }]}>
        <Text style={careersStyles.h3} accessibilityRole="header">{c.title}</Text>
        <Text style={careersStyles.body}>{c.text}</Text>
        <View style={styles.actions}>
          {app.status === 'withdrawn' && app.role.canApply ? (
            <Button title="Apply again" full={false} arrow onPress={() => nav.navigate('CareersApply', { slug: app.role.slug })} />
          ) : null}
          {app.status !== 'hired' ? <Button title="Browse open roles" variant="outline" full={false} onPress={() => nav.navigate('CareersJobs')} /> : null}
        </View>
        <Text style={careersStyles.caption}>
          You can ask us to delete the data from your applications under{' '}
          <Text style={styles.inlineLink} accessibilityRole="link" onPress={() => nav.navigate('CareersDashboard', { tab: 'account' })}>Account and privacy</Text>.
        </Text>
      </Panel>
    </View>
  );
}

function Progress({ app }: { app: CandidateApplication }) {
  const at = app.steps.indexOf(app.stage);
  return (
    <Section title="Steps for this role">
      <Panel>
        <View accessibilityRole="list">
          {app.steps.map((s, i) => {
            const state = at < 0 ? 'later' : i < at ? 'done' : i === at ? 'now' : 'later';
            return (
              <View key={`${i}-${s}`} style={styles.step} accessibilityRole={'listitem' as any}
                accessibilityLabel={`${s}: ${state === 'done' ? 'done' : state === 'now' ? 'current step' : 'later'}`}>
                <View style={{ alignItems: 'center', width: 20 }}>
                  <View style={[styles.stepDot, state === 'done' && styles.stepDone, state === 'now' && styles.stepNow]}>
                    {state === 'done' ? <Ionicons name="checkmark" size={12} color="#fff" /> : null}
                  </View>
                  {i < app.steps.length - 1 ? <View style={[styles.stepLine, state === 'done' && { backgroundColor: colors.mint }]} /> : null}
                </View>
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: space.md }}>
                  <Text style={[styles.stepText, state === 'now' && { fontFamily: fonts.semibold, color: colors.text }, state === 'later' && { color: colors.muted }]}>{s}</Text>
                  {state === 'now' ? <View style={styles.nowTag}><Text style={styles.nowTagText}>Now</Text></View> : null}
                </View>
              </View>
            );
          })}
        </View>
        {at < 0 && app.stage ? <Text style={careersStyles.caption}>Current step: {app.stage}</Text> : null}
        <Text style={[careersStyles.caption, { marginTop: space.xs }]}>Not every application goes through every step.</Text>
      </Panel>
    </Section>
  );
}

function History({ app }: { app: CandidateApplication }) {
  const last = app.timeline.length - 1;
  return (
    <Section title="History">
      <Panel style={{ paddingBottom: 0 }}>
        <Timeline items={app.timeline.map((t, i) => ({ title: t.title, at: t.at, tone: i === last && app.status === 'active' ? ('current' as const) : ('done' as const) }))} />
      </Panel>
    </Section>
  );
}

// ---------------- Interviews ----------------

function ZoneNote({ zone }: { zone: Zone }) {
  const { tz, chosen, device, onDevice, setOnDevice } = zone;
  if (!tz) return null;
  const text = onDevice || !chosen ? `Times are shown in this device's time zone (${tz}).` : `Times are shown in your time zone (${tz}).`;
  return (
    <View style={styles.zone}>
      <Ionicons name="globe-outline" size={15} color={colors.muted} style={{ marginTop: 2 }} />
      <Text style={[careersStyles.caption, { flexShrink: 1 }]}>{text}{!chosen ? ' You can set your time zone under Account and privacy.' : ''}</Text>
      {chosen && device && chosen !== device ? (
        <TextLink title={onDevice ? `Show in ${chosen}` : "Use this device's time zone"} size={12.5} color={colors.primaryText} onPress={() => setOnDevice(!onDevice)} style={{ minHeight: 24 }} />
      ) : null}
    </View>
  );
}

function Interviews({ app, setApp, reload, zone }: { app: CandidateApplication; setApp: SetApp; reload: () => void; zone: Zone }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [change, setChange] = useState<CandidateInterview | null>(null);
  const [error, setError] = useState<unknown>(null);

  const respond = async (i: CandidateInterview, response: 'accepted' | 'change_requested', note = '') => {
    setBusy(i.id);
    setError(null);
    try {
      // The API accepts 'accepted' or 'change_requested' (api.ts types the second as 'reschedule').
      const next = await Careers.respondInterview(i.id, { response: response as any, ...(note ? { note } : {}) });
      setApp(next);
      setChange(null);
      toast.show(response === 'accepted' ? 'Thank you. The hiring team can see that you accepted.' : 'Sent. The hiring team will suggest another time.');
    } catch (e) {
      if (e instanceof ApiError && (e.status === 404 || e.status === 409)) {
        // Cancelled or already over in the meantime.
        setChange(null);
        toast.show(errorMessage(e), 'error');
        reload();
      } else if (response === 'change_requested') setError(e);
      else toast.show(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section title="Interviews and assessments">
      <ZoneNote zone={zone} />
      <View style={{ gap: space.md }}>
        {app.interviews.map((i) => (
          <InterviewCard key={i.id} interview={i} tz={zone.tz} busy={busy === i.id} disabled={!!busy}
            onAccept={() => respond(i, 'accepted')} onChange={() => { setError(null); setChange(i); }} />
        ))}
      </View>
      <NoteDialog visible={!!change} title="Ask for a different time" confirmLabel="Send request" busy={!!busy} minLength={5}
        noteLabel="Days and times that work for you" placeholder="For example: weekdays after 14:00, or any time on Monday"
        initial={change && askedForChange(change) ? change.note || '' : ''}
        message={change ? `Tell the hiring team when you could do it instead of ${formatDateTime(change.startsAt, zone.tz)}. They will reply with a new time.` : ''}
        error={error ? fieldError(error, 'note') || errorMessage(error) : null}
        onCancel={() => setChange(null)} onConfirm={(note) => { if (change) respond(change, 'change_requested', note); }} />
    </Section>
  );
}

function InterviewCard({ interview: i, tz, busy, disabled, onAccept, onChange }: {
  interview: CandidateInterview; tz?: string; busy: boolean; disabled: boolean; onAccept: () => void; onChange: () => void;
}) {
  const kind = i.kind === 'assessment' ? 'Assessment' : 'Interview';
  const asked = askedForChange(i);
  const scheduled = i.status === 'scheduled';
  const state = !scheduled
    ? (i.status === 'completed' ? { key: 'closed', label: 'Completed' } : i.status === 'no_show' ? { key: 'paused', label: 'Missed' } : { key: 'closed', label: 'Closed' })
    : i.response === 'accepted' ? { key: 'open', label: 'You accepted' } : asked ? { key: 'approved', label: 'New time asked' } : { key: 'in_review', label: 'Please reply' };
  const location = (i.location || '').trim();
  const link = /^https?:\/\/\S+$/i.test(location) ? location : '';
  const theirs = i.timezone && i.timezone !== tz && isTimeZone(i.timezone) ? formatDateTime(i.startsAt, i.timezone) : '';
  const name = i.title || kind;

  return (
    <Panel>
      <View style={styles.ivHead}>
        <View style={styles.dateTile} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Text style={styles.dateMonth}>{formatDate(i.startsAt, { month: 'short', ...zoneOpt(tz) })}</Text>
          <Text style={styles.dateDay}>{formatDate(i.startsAt, { day: 'numeric', ...zoneOpt(tz) })}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={careersStyles.h3}>{name}</Text>
          <Text style={careersStyles.meta}>{[kind, i.modeName, duration(i.durationMin)].filter(Boolean).join(' · ')}</Text>
          <StatusPill status={state.key} label={state.label} style={{ marginTop: 4 }} />
        </View>
      </View>
      <View style={{ gap: 6, marginTop: space.md }}>
        <Line icon="time-outline" strong text={formatDateTime(i.startsAt, tz)} />
        {theirs ? <Text style={[careersStyles.caption, { marginLeft: 23 }]}>For the hiring team: {theirs}</Text> : null}
        {link ? (
          <Pressable onPress={() => { Linking.openURL(link).catch(() => undefined); }} accessibilityRole="link" accessibilityLabel={`Open the link for ${name}: ${link}`}
            style={({ hovered }: any) => [styles.linkRow, hovered && { opacity: 0.8 }]}>
            <Ionicons name={i.mode === 'video' ? 'videocam-outline' : 'link-outline'} size={15} color={colors.primaryText} style={{ marginTop: 2 }} />
            <Text style={[careersStyles.link, { flex: 1 }]} numberOfLines={2}>{link}</Text>
          </Pressable>
        ) : location ? (
          <Line icon={i.mode === 'onsite' ? 'location-outline' : 'information-circle-outline'} text={location} />
        ) : null}
      </View>
      {i.instructions ? <Text style={[careersStyles.body, { marginTop: space.md }]} selectable>{i.instructions}</Text> : null}
      {scheduled ? (
        <View style={styles.respond}>
          {i.response === 'accepted' ? (
            <>
              <Text style={careersStyles.meta}>You accepted this time. If something changes, ask for a different time.</Text>
              <Button title="Ask for a different time" size="sm" variant="ghost" full={false} onPress={onChange} disabled={disabled} />
            </>
          ) : asked ? (
            <>
              <Text style={careersStyles.meta}>
                You asked for a different time{i.note ? `: “${i.note}”` : ''}. The hiring team will reply with a new time.
              </Text>
              <View style={styles.actions}>
                <Button title="Accept this time instead" size="sm" full={false} onPress={onAccept} loading={busy} disabled={disabled && !busy} />
                <Button title="Change my request" size="sm" variant="ghost" full={false} onPress={onChange} disabled={disabled} />
              </View>
            </>
          ) : (
            <>
              <Text style={careersStyles.meta}>Please let the hiring team know whether this time works for you.</Text>
              <View style={styles.actions}>
                <Button title="Accept" icon="checkmark" size="sm" full={false} onPress={onAccept} loading={busy} disabled={disabled && !busy}
                  accessibilityLabel={`Accept ${name} on ${formatDateTime(i.startsAt, tz)}`} />
                <Button title="Ask for a different time" size="sm" variant="outline" full={false} onPress={onChange} disabled={disabled} />
              </View>
            </>
          )}
        </View>
      ) : i.status === 'no_show' ? (
        <Text style={[careersStyles.caption, { marginTop: space.md }]}>The hiring team marked this as missed. If that's not right, send them a message.</Text>
      ) : null}
    </Panel>
  );
}

// ---------------- Messages ----------------

function Messages({ app, setApp, reload, zone, fresh }: { app: CandidateApplication; setApp: SetApp; reload: () => void; zone: Zone; fresh: string[] }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [local, setLocal] = useState('');

  const send = async () => {
    const body = text.trim();
    setError(null);
    if (body.length < 2) { setLocal('Write a message of at least 2 characters'); return; }
    setLocal('');
    setBusy(true);
    try {
      const next = await Careers.reply(app.id, body);
      setApp(next);
      setText('');
      toast.show('Message sent');
    } catch (e) {
      setError(e);
      if (isCode(e, 'NOT_ACTIVE')) reload();
    } finally {
      setBusy(false);
    }
  };

  const onField = fieldError(error, 'message') || fieldError(error, 'body');
  const general = error && !onField ? errorMessage(error) : null;
  return (
    <Section title="Messages" subtitle={app.canMessage ? 'Between you and the hiring team for this application.' : undefined}>
      <View style={styles.thread} accessibilityRole="list" accessibilityLabel="Messages">
        {app.messages.length ? app.messages.map((m) => <MessageBubble key={m.id} m={m} tz={zone.tz} isNew={fresh.includes(m.id)} />) : (
          <Text style={[careersStyles.meta, { padding: space.lg, textAlign: 'center' }]}>No messages yet. The hiring team will write here if they need anything from you.</Text>
        )}
      </View>
      {app.canMessage ? (
        <View style={{ marginTop: space.lg }}>
          <TextField label="Write to the hiring team" value={text} onChangeText={(v) => { setText(v); if (local) setLocal(''); }} multiline maxLength={3000} counter={3000}
            placeholder="Your message" error={local || onField} />
          {general ? <Banner tone="error" text={general} style={{ marginBottom: space.md }} /> : null}
          <Button title="Send message" icon="send-outline" full={false} onPress={send} loading={busy} disabled={!text.trim()} />
          <Text style={[careersStyles.caption, { marginTop: space.sm }]}>
            Replies appear here. Depending on your settings in Account and privacy, we may also email you a copy.
          </Text>
        </View>
      ) : app.status === 'withdrawn' ? (
        <Text style={[careersStyles.caption, { marginTop: space.md }]}>You withdrew this application, so you can't send messages about it.</Text>
      ) : null}
      <View style={styles.safety}>
        <Ionicons name="shield-checkmark-outline" size={16} color={colors.success} style={{ marginTop: 1 }} />
        <Text style={[careersStyles.caption, { flex: 1 }]}>{SAFETY}</Text>
      </View>
    </Section>
  );
}

function MessageBubble({ m, tz, isNew }: { m: CandidateMessage; tz?: string; isNew: boolean }) {
  const mine = m.direction === 'from_candidate';
  const at = when(m.sentAt || m.createdAt, tz);
  return (
    <View style={[styles.msgRow, mine ? { alignItems: 'flex-end' } : { alignItems: 'flex-start' }]} accessibilityRole={'listitem' as any}>
      <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}
        accessibilityLabel={`${isNew ? 'New. ' : ''}${mine ? 'You' : 'Hiring team'}, ${at}. ${m.subject ? `${m.subject}. ` : ''}${m.body}`}>
        <View style={styles.msgHead}>
          <Text style={styles.msgFrom}>{mine ? 'You' : 'Hiring team'}</Text>
          {isNew ? <View style={styles.newTag}><Text style={styles.newTagText}>New</Text></View> : null}
        </View>
        {m.subject ? <Text style={styles.msgSubject}>{m.subject}</Text> : null}
        <Text style={styles.msgBody} selectable>{m.body}</Text>
        {at ? <Text style={styles.msgTime}>{at}</Text> : null}
      </View>
    </View>
  );
}

// ---------------- Files and details ----------------

function Files({ app }: { app: CandidateApplication }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const verb = Platform.OS === 'web' ? 'Download' : 'Open';
  const open = async (d: CandidateDocument) => {
    setBusy(d.id);
    try {
      const { url } = await Careers.documentLink(app.id, d.id);
      await openFileLink(url);
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };
  return (
    <Section title={app.status === 'draft' ? 'Your files' : 'Files you sent'}>
      <View style={styles.list}>
        {app.documents.map((d, i) => (
          <View key={d.id} style={[styles.fileRow, i < app.documents.length - 1 && styles.rowBorder]}>
            <Ionicons name="document-text-outline" size={22} color={colors.primary} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.fileName} numberOfLines={1}>{d.filename}</Text>
              <Text style={careersStyles.caption}>{[DOC_KINDS[d.kind] || d.kind, d.type, d.sizeBytes ? fileSize(d.sizeBytes) : ''].filter(Boolean).join(' · ')}</Text>
            </View>
            <Button title={verb} size="sm" variant="ghost" full={false} loading={busy === d.id} disabled={!!busy && busy !== d.id}
              onPress={() => open(d)} accessibilityLabel={`${verb} ${d.filename}`} />
          </View>
        ))}
      </View>
    </Section>
  );
}

function WhatYouSent({ app }: { app: CandidateApplication }) {
  const { meta } = useMeta();
  const [open, setOpen] = useState(false);
  const f = app.form;
  const answer = (q: RoleQuestion) => {
    const v = String(f.answers?.[q.id] ?? '').trim();
    if (!v) return 'Not answered';
    if (q.type === 'yes_no') return v === 'yes' ? 'Yes' : v === 'no' ? 'No' : v;
    return v;
  };
  const items: { label: string; value?: React.ReactNode }[] = [
    { label: 'Name', value: f.fullName },
    { label: 'Email', value: f.email },
    { label: 'Phone', value: f.phone },
    { label: 'Country', value: countryName(f.country, meta?.countries) },
    { label: 'Time zone', value: f.timezone },
    {
      label: 'Links',
      value: f.links?.length ? (
        <View style={{ gap: 2 }}>{f.links.map((l) => <Text key={l} style={[careersStyles.body, { color: colors.text }]} selectable>{l}</Text>)}</View>
      ) : '',
    },
    { label: 'Link to your CV', value: f.cvLink ? <Text style={[careersStyles.body, { color: colors.text }]} selectable>{f.cvLink}</Text> : '' },
    { label: 'Experience', value: f.experience },
    ...app.questions.map((q) => ({ label: q.prompt, value: answer(q) })),
    { label: 'Adjustments you asked for', value: f.adjustments },
  ];
  return (
    <Section>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }}
        accessibilityLabel={`What you sent. ${open ? 'Hide' : 'Show'} the details`} style={({ hovered }: any) => [styles.disclosure, hovered && { borderColor: colors.primaryLine }]}>
        <Text style={styles.disclosureTitle}>What you sent</Text>
        <Text style={careersStyles.link}>{open ? 'Hide' : 'Show'}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.primaryText} />
      </Pressable>
      {open ? (
        <Panel style={{ marginTop: space.md }}>
          <KeyValueList items={items} />
          {f.adjustments ? <Text style={[careersStyles.caption, { marginTop: space.md }]}>Only the people arranging your interviews can see the adjustments you asked for.</Text> : null}
          <Text style={[careersStyles.caption, { marginTop: space.md }]}>
            {app.canMessage ? 'Need to correct something? Send the hiring team a message.' : 'This application is closed, so it can no longer be changed.'}
          </Text>
        </Panel>
      ) : null}
    </Section>
  );
}

function AboutRole({ app }: { app: CandidateApplication }) {
  const r = app.role;
  const family = typeof r.family === 'string' ? r.family : r.family?.name;
  return (
    <Section title="About the role">
      <Panel style={{ gap: space.xs }}>
        <Text style={styles.fileName}>{r.title}</Text>
        <Text style={careersStyles.caption}>{[family, formatLocations(r.locations), r.workModeName, r.employmentTypeName].filter(Boolean).join(' · ')}</Text>
        {r.partner?.name ? <Text style={careersStyles.caption}>Hiring with {r.partner.name}</Text> : null}
        <NavLink screen="CareersRole" params={{ slug: r.slug }} style={styles.roleLink} accessibilityLabel={`View the role: ${r.title}`}>
          <Text style={careersStyles.link}>View the role</Text>
        </NavLink>
        {r.contactEmail ? (
          <Text style={careersStyles.caption}>
            {app.canMessage ? `Questions? Send the hiring team a message, or email ${r.contactEmail}.` : `Questions about this role? Email ${r.contactEmail}.`}
          </Text>
        ) : null}
      </Panel>
    </Section>
  );
}

// ---------------- The offer ----------------

/** What happened to an offer that can no longer be answered, in the candidate's words. */
function offerOutcome(o: CandidateOffer, open: boolean) {
  if (o.status === 'accepted') return `You accepted on ${formatDate(o.answeredAt)}. The hiring team will contact you about the next steps, such as your start date.`;
  if (o.status === 'declined') return `You declined on ${formatDate(o.answeredAt)}.`;
  if (o.status === 'withdrawn') return open ? 'The hiring team withdrew this offer. Your application is still open, and they will tell you what happens next.' : 'The hiring team withdrew this offer.';
  if (o.status === 'expired' || (o.status === 'extended' && !o.canAnswer)) {
    return open ? 'The date to reply has passed. Your application is still open: send the hiring team a message if you would still like the role.' : 'The date to reply passed.';
  }
  return '';
}

function Offer({ app, setApp, reload }: { app: CandidateApplication; setApp: SetApp; reload: () => void }) {
  const toast = useToast();
  const [asking, setAsking] = useState<'' | 'accepted' | 'declined'>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const offers = app.offers || [];
  const current = offers[0];
  const open = app.status === 'active';

  const reply = async (answer: 'accepted' | 'declined', note: string) => {
    if (!current) return;
    setBusy(true);
    setError(null);
    try {
      setApp(await Careers.answerOffer(app.id, { offerId: current.id, answer, ...(note ? { note } : {}) }));
      setAsking('');
      toast.show(answer === 'accepted' ? 'Thank you. The hiring team has been told that you accepted.' : 'Thank you. The hiring team has been told that you declined.');
    } catch (e) {
      if (isCode(e, 'OFFER_STATUS', 'REPLY_DATE_PASSED', 'NOT_ACTIVE') || (e instanceof ApiError && e.status === 404)) {
        // Withdrawn, answered or past its date in the meantime.
        setAsking('');
        toast.show(errorMessage(e), 'error');
        reload();
      } else setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title={current?.canAnswer ? 'Your offer' : 'Offer'}>
      {app.waitlist ? (
        <Banner tone="info" title="You're on the waitlist" style={{ marginBottom: space.md }}
          text={`The hiring team would like to offer you a place, but every seat for this role is taken for now. You're number ${app.waitlist.position} on the waitlist. If a seat comes back, they'll send you the offer here.`} />
      ) : null}
      {current ? (
        <Panel style={{ gap: space.md }}>
          <Text style={careersStyles.h3}>{current.statusName}</Text>
          <KeyValueList items={[
            { label: 'Job title', value: current.jobTitle },
            { label: 'Start date', value: formatDate(current.startDate) },
            { label: 'Pay', value: formatOfferPay(current.pay) },
            { label: 'Work mode', value: current.workModeName },
            { label: 'Place of work', value: current.location },
            { label: 'Other terms', value: current.terms },
            { label: 'Reply by', value: formatDate(current.respondBy) },
            { label: 'Sent', value: formatDate(current.sentAt) },
          ]} />
          {current.canAnswer ? (
            <View style={{ gap: space.sm }}>
              <Text style={careersStyles.body}>
                Please reply by {formatDate(current.respondBy)}. Your answer goes to the hiring team straight away.{app.canMessage ? ' If you have questions first, send them a message below.' : ''}
              </Text>
              <View style={styles.actions}>
                <Button title="Accept the offer" full={false} onPress={() => { setError(null); setAsking('accepted'); }} />
                <Button title="Decline" variant="dangerOutline" full={false} onPress={() => { setError(null); setAsking('declined'); }} />
              </View>
            </View>
          ) : <Text style={careersStyles.body}>{offerOutcome(current, open)}</Text>}
          {current.yourNote ? <Text style={careersStyles.meta}>Your note: {current.yourNote}</Text> : null}
          <Text style={careersStyles.caption}>
            This is the offer as the hiring team entered it. A formal offer letter or contract, if there is one, comes from them. Sambandh Setu never asks applicants to pay for anything.
          </Text>
        </Panel>
      ) : null}
      {offers.length > 1 ? (
        <Text style={[careersStyles.caption, { marginTop: space.sm }]}>
          Earlier offers: {offers.slice(1).map((o) => `sent ${formatDate(o.sentAt)}, ${o.statusName.toLowerCase()}`).join('; ')}.
        </Text>
      ) : null}
      <NoteDialog visible={asking === 'accepted'} title="Accept this offer?" confirmLabel="Accept the offer" busy={busy}
        message={`The hiring team is told that you accept the offer for ${current?.jobTitle || app.role.title}. They will contact you about the next steps.`}
        noteLabel="Anything you'd like to add?" placeholder="You don't have to say anything. Up to 1,000 characters."
        error={error ? fieldError(error, 'note') || errorMessage(error) : null}
        onCancel={() => setAsking('')} onConfirm={(note) => reply('accepted', note)} />
      <NoteDialog visible={asking === 'declined'} destructive title="Decline this offer?" confirmLabel="Decline the offer" busy={busy}
        message="The hiring team is told that you decline. You can't change your answer here afterwards; if you change your mind, send them a message."
        noteLabel="Would you like to say why?" placeholder="You don't have to say. Up to 1,000 characters."
        error={error ? fieldError(error, 'note') || errorMessage(error) : null}
        onCancel={() => setAsking('')} onConfirm={(note) => reply('declined', note)} />
    </Section>
  );
}

// ---------------- Withdraw ----------------

function Withdraw({ app, setApp, reload }: { app: CandidateApplication; setApp: SetApp; reload: () => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const go = async (reason: string) => {
    setBusy(true);
    setError(null);
    try {
      const next = await Careers.withdraw(app.id, reason || undefined);
      setOpen(false);
      setApp(next);
      toast.show('Your application was withdrawn');
    } catch (e) {
      if (isCode(e, 'NOT_ACTIVE')) {
        setOpen(false);
        toast.show(errorMessage(e), 'error');
        reload();
      } else setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="Withdraw">
      <Panel>
        <Text style={[careersStyles.body, { marginBottom: space.md }]}>
          If you no longer want to be considered for this role, you can withdraw your application. The hiring team will be told, and any interviews that are booked will be cancelled.
        </Text>
        <Button title="Withdraw application" variant="dangerOutline" full={false} onPress={() => { setError(null); setOpen(true); }} />
      </Panel>
      <NoteDialog visible={open} destructive title="Withdraw your application?" confirmLabel="Withdraw application" busy={busy}
        message={`Your application for ${app.role.title} will be closed and any booked interviews cancelled. You can't undo this, but you can apply again while the role is open.`}
        noteLabel="Why are you withdrawing?" placeholder="You don't have to say. Up to 300 characters."
        error={error ? fieldError(error, 'reason') || errorMessage(error) : null}
        onCancel={() => setOpen(false)} onConfirm={go} />
    </Section>
  );
}

function Line({ icon, text, strong }: { icon: IconName; text: string; strong?: boolean }) {
  if (!text) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
      <Ionicons name={icon} size={15} color={strong ? colors.primaryText : colors.muted} style={{ marginTop: 2 }} />
      <Text style={[careersStyles.meta, { flex: 1 }, strong && { color: colors.text, fontFamily: fonts.semibold }]} selectable>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { gap: 6, marginBottom: space.xl },
  back: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  backText: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.primaryText },
  title: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 36, color: colors.text },
  headRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm, marginTop: 2 },
  block: { marginBottom: space.xl },
  nextCard: { gap: space.sm },
  eyebrow: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.primaryText },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs },
  inlineLink: { fontFamily: fonts.semibold, color: colors.primaryText, textDecorationLine: 'underline' },
  step: { flexDirection: 'row', gap: space.md },
  stepDot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.borderStrong, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  stepDone: { backgroundColor: colors.mint, borderColor: colors.mint },
  stepNow: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  stepLine: { flex: 1, width: 2, minHeight: 12, backgroundColor: colors.border, marginVertical: 2 },
  stepText: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colors.textSoft },
  nowTag: { backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 1 },
  nowTagText: { fontFamily: fonts.semibold, fontSize: 11, color: '#fff' },
  zone: { flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap', columnGap: 8, rowGap: 2, marginBottom: space.md },
  ivHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  dateTile: { width: 52, borderRadius: radius.card, borderWidth: 1, borderColor: colors.primaryLine, backgroundColor: colors.primarySoft, alignItems: 'center', paddingVertical: 6 },
  dateMonth: { fontFamily: fonts.semibold, fontSize: 11.5, textTransform: 'uppercase', color: colors.primaryText },
  dateDay: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 24, color: colors.text },
  linkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, minHeight: 28 },
  respond: { marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border, gap: space.sm },
  thread: { backgroundColor: '#FFFFFF', borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: space.md },
  msgRow: { width: '100%' },
  bubble: { maxWidth: '88%', borderRadius: radius.lg, paddingHorizontal: space.md, paddingVertical: 10, gap: 4 },
  bubbleTheirs: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.border, borderTopLeftRadius: 4 },
  bubbleMine: { backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.primaryLine, borderTopRightRadius: 4 },
  msgHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  msgFrom: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.primaryText },
  msgSubject: { fontFamily: fonts.semibold, fontSize: 14.5, lineHeight: 21, color: colors.text },
  msgBody: { fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 22, color: colors.text },
  msgTime: { fontFamily: fonts.regular, fontSize: 11.5, color: colors.muted },
  newTag: { backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 1 },
  newTagText: { fontFamily: fonts.semibold, fontSize: 10.5, color: '#fff' },
  safety: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: space.lg, padding: space.md, borderRadius: radius.card, backgroundColor: colors.successSoft },
  list: { backgroundColor: '#FFFFFF', borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  fileName: { fontFamily: fonts.semibold, fontSize: 14.5, lineHeight: 21, color: colors.text },
  disclosure: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 52, paddingHorizontal: space.lg, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FFFFFF' },
  disclosureTitle: { flex: 1, fontFamily: fonts.bold, fontSize: 17, color: colors.text },
  roleLink: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
});
