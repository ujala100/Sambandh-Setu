/**
 * Events & Competitions in Pen (Sambandh Utsav, सम्बन्ध उत्सव): the one entry point inside Pen (PenHome).
 * Published events, taking part (alone or as a couple of two adult members who both confirm), sending an
 * entry, the reviews a member was asked to do, and hosting by verified institutions.
 *
 * Addresses: /pen/events, /pen/events/<id>, /pen/events/reviews, /pen/events/host and
 * /pen/events/host/<id>. Taking part is free; membership, matches and anything from dating never affect
 * how an entry is judged. Members never see a score: only whether an entry was recognised.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { errorMessage } from '../../api';
import {
  UtConfig, UtEntry, UtEvent, UtEventDetail, UtFormat, UtMe, UtPhase, UtRegistration, UtReviewDetail, UtsavApi, UtDeclarations,
} from '../../api/utsav';
import { useLoad } from '../../hooks/useAsync';
import { colors, fonts, space } from '../../theme';
import { Button, CheckRow, ConfirmDialog, EmptyState, ErrorState, InfoNote, Loading, RadioRow, SelectField, SkeletonList, TextField, useToast } from '../../ui';
import { serif } from '../../pen/Markdown';
import { Traditions } from '../../pen/Traditions';
import { usePen } from '../../pen/session';
import { pen } from '../../pen/theme';
import { PenFrame, PenHeading, PenSheet, penStyles } from '../../pen/ui';

// ---------------- Shared ----------------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** A calendar date (YYYY-MM-DD, India time) as "12 Jan 2027", without a time zone shift. */
const day = (s?: string | null) => {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : '';
};
const range = (p: UtPhase) => (p.start === p.end ? day(p.start) : `${day(p.start)} to ${day(p.end)}`);
const MODE_WORDS: Record<string, string> = { online: 'Online', venue: 'At a venue', hybrid: 'Online and at a venue' };
const where = (e: Pick<UtEvent, 'mode' | 'venue' | 'region'>) => [MODE_WORDS[e.mode] || e.mode, e.mode !== 'online' ? e.venue : '', e.region].filter(Boolean).join(', ');

let configCache: UtConfig | null = null;
/** The vocabulary (formats that can be received, phases, kinds of institution), loaded once. */
function useUtsavConfig() {
  const [cfg, setCfg] = useState<UtConfig | null>(configCache);
  useEffect(() => {
    if (cfg) return;
    let live = true;
    UtsavApi.config().then((c) => { configCache = c; if (live) setCfg(c); }).catch(() => {});
    return () => { live = false; };
  }, [cfg]);
  return cfg;
}

function Fact({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
}

function Paused() {
  return <InfoNote tone="amber" icon="pause-circle-outline" text="Events & Competitions are paused at the moment: nothing new is accepted. Everything you sent is kept, and you can still withdraw." style={{ marginBottom: space.lg }} />;
}

/** The promises that hold for every event. */
function HowItWorks() {
  return (
    <View style={{ marginTop: space.xl }}>
      <PenHeading title="How events work" />
      <View style={{ gap: 8, marginTop: 10 }}>
        {[
          'Taking part is free. Your membership, your matches and anything from dating never affect how an entry is judged.',
          'Every entry is read by people, at least two for each, against criteria published with the event. Reviewers see an entry code, never who wrote it.',
          'You never receive a score: you learn whether your entry was recognised. You can ask for a review of a result once.',
          'Entries that encourage harm to oneself or anyone else, pressure someone, or share someone’s private life cannot take part.',
          'Events are for members aged 18 and over. Your writing stays yours.',
        ].map((t) => <Text key={t} style={penStyles.body}>{t}</Text>)}
      </View>
    </View>
  );
}

// ---------------- Events & Competitions ----------------

/** The list of open events, and the member's own part in them. */
export function PenEvents({ navigation }: any) {
  const session = usePen();
  const list = useLoad(() => UtsavApi.events());
  const me = useLoad(() => (session.member ? UtsavApi.me() : Promise.resolve(null)), [session.member]);
  const on = list.data?.on !== false;
  const events = list.data?.items || [];
  const open = (id: string) => navigation.navigate('PenEvent', { id });
  return (
    <PenFrame title="Events & Competitions" subtitle="Writing celebrated and judged by people, against published criteria. Free to take part." back="PenHome" maxWidth={760}
      refreshing={list.refreshing} onRefresh={() => { list.refresh(); me.reload(); }}>
      {!on ? <Paused /> : null}
      {me.data ? <Yours me={me.data} onChanged={() => { me.reload(); list.reload(); }} /> : null}
      <PenHeading title="Open events" style={{ marginTop: me.data ? space.xl : 0 }} />
      {list.loading && !list.data ? <SkeletonList rows={3} /> : list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : !events.length ? (
        <View style={{ paddingVertical: space.lg }}>
          <Text style={styles.emptyTitle}>No events are open yet</Text>
          <Text style={[penStyles.body, { marginTop: 6 }]}>An event appears here once its format is approved and its reviewers, dates, funding and safety arrangements are confirmed. Nothing is announced before then.</Text>
        </View>
      ) : (
        <View style={{ marginTop: 4 }}>
          {events.map((e, i) => (
            <Pressable key={e.id} onPress={() => open(e.id)} accessibilityRole="link" accessibilityLabel={e.title}
              style={({ hovered }: any) => [styles.eventRow, i < events.length - 1 && penStyles.rule, hovered && { backgroundColor: pen.roseSoft }]}>
              <Text style={penStyles.label}>{e.format.title}{e.host.name ? `  ·  ${e.host.name}` : ''}</Text>
              <Text style={styles.eventTitle}>{e.title}</Text>
              {e.purpose ? <Text style={penStyles.body} numberOfLines={3}>{e.purpose}</Text> : null}
              <Text style={[penStyles.meta, { marginTop: 6 }]}>
                {[e.status === 'postponed' ? 'Postponed' : e.current.label, e.languageLabel, where(e)].filter(Boolean).join('  ·  ')}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      <HowItWorks />
      {session.member ? (
        <Text style={[penStyles.meta, { marginTop: space.xl }]}>
          Represent a university, college or cultural organisation?{' '}
          <Text style={penStyles.link} onPress={() => navigation.navigate('PenEventHost')} accessibilityRole="link">Host an approved event</Text>
        </Text>
      ) : null}
    </PenFrame>
  );
}

/** The member's invitations, registrations, reviews and hosting. */
function Yours({ me, onChanged }: { me: UtMe; onChanged: () => void }) {
  const nav = useNavigation<any>();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const answer = async (r: UtRegistration, accept: boolean) => {
    setBusy(r.id);
    try {
      await UtsavApi.answerPartner(r.id, accept);
      toast.show(accept ? 'You are registered together.' : 'Invitation declined.');
      onChanged();
    } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(null); }
  };
  const active = me.registrations.filter((r) => r.status !== 'withdrawn');
  const toReview = me.reviews.filter((r) => r.status === 'assigned').length;
  const hosting = me.institutions.length + me.hosting.length + me.hosted.length;
  if (!me.invitations.length && !active.length && !me.reviews.length && !hosting) return null;
  return (
    <View>
      <PenHeading title="Yours" />
      {me.invitations.map((r) => (
        <View key={r.id} style={[styles.row, penStyles.rule]}>
          <Text style={penStyles.body}>
            {r.partner ? `${r.partner.name} (@${r.partner.handle})` : 'A Pen writer'} asked you to take part together in <Text style={styles.strong}>{r.event?.title}</Text>.
            Nothing is entered in your name until you accept.
          </Text>
          <View style={styles.buttons}>
            <Button title="Accept" size="sm" full={false} loading={busy === r.id} onPress={() => answer(r, true)} />
            <Button title="Decline" variant="ghost" size="sm" full={false} disabled={busy === r.id} onPress={() => answer(r, false)} />
            <Button title="Read the event" variant="ghost" size="sm" full={false} onPress={() => nav.navigate('PenEvent', { id: r.instanceId })} />
          </View>
        </View>
      ))}
      {active.map((r) => (
        <Pressable key={r.id} onPress={() => nav.navigate('PenEvent', { id: r.instanceId })} accessibilityRole="link"
          style={({ hovered }: any) => [styles.row, penStyles.rule, hovered && { backgroundColor: pen.roseSoft }]}>
          <Text style={styles.rowTitle}>{r.event?.title}</Text>
          <Text style={penStyles.meta}>
            {[
              r.status === 'pending_partner' ? `Waiting for ${r.partner ? `@${r.partner.handle}` : 'your partner'} to accept` : r.partner ? `Together with ${r.partner.name}` : 'Registered',
              r.rulesChanged ? 'The rules changed: read and accept them' : '',
              r.entries?.length ? `${r.entries.filter((x) => x.status === 'submitted').length} ${r.entries.filter((x) => x.status === 'submitted').length === 1 ? 'entry' : 'entries'}` : '',
              r.event?.resultsAnnounced ? 'Results announced' : r.event?.current.label,
            ].filter(Boolean).join('  ·  ')}
          </Text>
        </Pressable>
      ))}
      {me.reviews.length ? (
        <Pressable onPress={() => nav.navigate('PenEventReviews')} accessibilityRole="link" style={({ hovered }: any) => [styles.row, penStyles.rule, hovered && { backgroundColor: pen.roseSoft }]}>
          <Text style={styles.rowTitle}>Entries to review</Text>
          <Text style={penStyles.meta}>{toReview ? `${toReview} waiting for you` : 'All your reviews are sent; you can revise them until results are computed'}</Text>
        </Pressable>
      ) : null}
      {hosting ? (
        <Pressable onPress={() => nav.navigate('PenEventHost')} accessibilityRole="link" style={({ hovered }: any) => [styles.row, hovered && { backgroundColor: pen.roseSoft }]}>
          <Text style={styles.rowTitle}>Hosting</Text>
          <Text style={penStyles.meta}>{[me.institutions.length ? `${me.institutions.length} institution${me.institutions.length === 1 ? '' : 's'}` : '', me.hosted.length ? `${me.hosted.length} event${me.hosted.length === 1 ? '' : 's'} you host` : '', me.hosting.length ? `${me.hosting.length} application${me.hosting.length === 1 ? '' : 's'}` : ''].filter(Boolean).join('  ·  ')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// ---------------- One event ----------------

export function PenEvent({ route, navigation }: any) {
  const id = String(route.params?.id || '');
  const session = usePen();
  const { data, error, loading, reload } = useLoad(() => UtsavApi.event(id), [id, session.member]);
  const title = data?.title;
  useEffect(() => { if (title) navigation.setOptions({ title: `${title} · Events & Competitions · Pen` }); }, [title, navigation]);
  return (
    // Like a publication: the feather mark in the header, and the event's own title as the page heading.
    <PenFrame mark back="PenEvents" maxWidth={760}>
      {loading && !data ? <Loading /> : error || !data ? (
        error && !/not found/i.test(error) ? <ErrorState message={error} onRetry={reload} /> : (
          <EmptyState icon="calendar-outline" tint="slate" title="This event is not available" text="It may not be published yet, or the link may be incomplete." />
        )
      ) : <EventBody ev={data} onChanged={reload} />}
    </PenFrame>
  );
}

function EventBody({ ev, onChanged }: { ev: UtEventDetail; onChanged: () => void }) {
  const nav = useNavigation<any>();
  const closed = ev.status === 'cancelled' || ev.status === 'completed';
  return (
    <View>
      <Text style={penStyles.label}>{ev.format.title}  ·  {ev.format.groupLabel}</Text>
      <Text style={penStyles.pageTitle} accessibilityRole="header">{ev.title}</Text>
      <Text style={[penStyles.meta, { marginTop: 6 }]}>
        {ev.host.id ? `Hosted by ${ev.host.name}${ev.host.city ? `, ${ev.host.city}` : ''} with Sambandh` : 'Run by Sambandh'}
      </Text>
      {ev.purpose ? <Text style={[penStyles.lead, { marginTop: space.lg }]}>{ev.purpose}</Text> : null}
      {ev.statusNote ? <InfoNote tone="amber" title={ev.status === 'cancelled' ? 'Cancelled' : 'Postponed'} text={ev.statusNote} style={{ marginTop: space.lg }} /> : null}
      {ev.organiser ? (
        <InfoNote icon="business-outline" style={{ marginTop: space.lg }} text={['draft', 'review'].includes(ev.status) ? 'You host this event. Only you and the Sambandh team see it until it is approved and published.' : 'You host this event.'}>
          <Text style={[penStyles.link, { marginTop: 6 }]} onPress={() => nav.navigate('PenEventHost', { id: ev.id })} accessibilityRole="link">Open the host’s page</Text>
        </InfoNote>
      ) : null}

      <View style={{ marginTop: space.xl }}>
        <Fact label="Now" value={ev.status === 'postponed' ? 'Postponed' : ev.current.label} />
        <Fact label="Language" value={ev.languageLabel} />
        <Fact label="Where" value={where(ev)} />
        <Fact label="Entries" value={ev.formats.map((f) => f.label).join(', ')} />
        <Fact label="Who can take part" value={`${ev.participation.map((p) => p.label).join(' or ')}. Members aged 18 and over.`} />
        <Fact label="Entries for each participant" value={String(ev.entriesPerParticipant)} />
        <Fact label="Recognition" value={ev.awardPlaces ? `${ev.awardPlaces} recognised place${ev.awardPlaces === 1 ? '' : 's'}${ev.recognition ? `: ${ev.recognition}` : ''}` : ev.recognition || 'Recognition only'} />
        <Fact label="To take part" value="Free" />
      </View>
      {ev.brief ? <Text style={[penStyles.body, { marginTop: space.lg }]}>{ev.brief}</Text> : null}
      {ev.context ? <Text style={[penStyles.body, { marginTop: space.md }]}>{ev.context}</Text> : null}
      <Traditions items={ev.traditions} label="Traditions it draws on" />

      {ev.phases.length ? (
        <View style={{ marginTop: space.xl }}>
          <PenHeading title="Dates" />
          {ev.phases.map((p) => (
            <View key={p.key} style={styles.phase}>
              <Text style={[styles.phaseLabel, ev.current.key === p.key && { color: pen.roseInk }]}>{p.label}{ev.current.key === p.key ? '  (now)' : ''}</Text>
              <Text style={penStyles.meta}>{range(p)}</Text>
            </View>
          ))}
          <Text style={[penStyles.meta, { marginTop: 6 }]}>Dates are India time.</Text>
        </View>
      ) : null}

      {ev.criteria.length ? (
        <View style={{ marginTop: space.xl }}>
          <PenHeading title="How entries are judged" />
          <Text style={[penStyles.body, { marginTop: 8 }]}>
            Each entry is read by {ev.reviewsPerEntry} reviewers who do not know who wrote it. When their views differ widely, another reviewer reads it too. They judge the writing against these criteria:
          </Text>
          <View style={{ marginTop: 8 }}>
            {ev.criteria.map((c) => (
              <View key={c.label} style={styles.phase}>
                <Text style={styles.phaseLabel}>{c.label}</Text>
                <Text style={penStyles.meta}>{c.weight}%</Text>
              </View>
            ))}
          </View>
          <Text style={[penStyles.meta, { marginTop: 6 }]}>A person with the authority to do so approves the results before they are announced.</Text>
        </View>
      ) : null}

      {ev.rules ? (
        <View style={{ marginTop: space.xl }}>
          <PenHeading title={`Rules (version ${ev.rulesVersion})`} />
          <Text style={[styles.rules, { marginTop: 8 }]}>{ev.rules}</Text>
        </View>
      ) : null}

      {ev.recognised?.length ? <Recognised ev={ev} /> : ev.resultsAnnounced ? (
        <View style={{ marginTop: space.xl }}>
          <PenHeading title="Results" />
          <Text style={[penStyles.body, { marginTop: 8 }]}>The results are announced.</Text>
        </View>
      ) : null}

      {!closed || ev.mine ? <YourPart ev={ev} onChanged={onChanged} /> : null}
    </View>
  );
}

function Recognised({ ev }: { ev: UtEventDetail }) {
  const nav = useNavigation<any>();
  return (
    <View style={{ marginTop: space.xl }}>
      <PenHeading title="Recognised entries" />
      {(ev.recognised || []).map((r, i) => (
        <View key={`${r.place}-${i}`} style={[styles.row, penStyles.rule]}>
          <Text style={penStyles.label}>Place {r.place}{r.distinction ? `  ·  ${r.distinction}` : ''}</Text>
          {r.title && r.publicationId ? (
            <Text style={[styles.rowTitle, { color: pen.roseInk }]} onPress={() => nav.navigate('PenPublication', { slug: r.publicationId })} accessibilityRole="link">{r.title}</Text>
          ) : <Text style={penStyles.body}>The writer keeps this entry private.</Text>}
          {r.author ? <Text style={penStyles.meta} onPress={() => nav.navigate('PenAuthor', { handle: r.author!.handle })} accessibilityRole="link">{r.author.name} (@{r.author.handle})</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** Registering, the invitation, the member's entries and sending one. */
function YourPart({ ev, onChanged }: { ev: UtEventDetail; onChanged: () => void }) {
  const session = usePen();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const reg = ev.mine && ev.mine.status !== 'withdrawn' ? ev.mine : null;

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await fn(); toast.show(done); onChanged(); } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };

  if (!session.member) {
    return ev.registrationOpen ? (
      <View style={{ marginTop: space.xl }}>
        <PenHeading title="Take part" />
        <Text style={[penStyles.body, { marginTop: 8 }]}>Members of Sambandh aged 18 and over can take part. It is free.</Text>
        <Button title="Sign in to take part" size="sm" full={false} onPress={() => session.signIn('take part in events')} style={{ marginTop: space.md }} />
      </View>
    ) : null;
  }

  return (
    <View style={{ marginTop: space.xl }}>
      <PenHeading title="Your part" />
      {ev.invitation ? (
        <View style={{ marginTop: 10 }}>
          <Text style={penStyles.body}>
            {ev.invitation.partner ? `${ev.invitation.partner.name} (@${ev.invitation.partner.handle})` : 'A Pen writer'} asked you to take part together. Nothing is entered in your name until you accept; either of you can withdraw later.
          </Text>
          <View style={styles.buttons}>
            <Button title="Accept" size="sm" full={false} loading={busy} onPress={() => run(() => UtsavApi.answerPartner(ev.invitation!.id, true), 'You are registered together.')} />
            <Button title="Decline" variant="ghost" size="sm" full={false} disabled={busy} onPress={() => run(() => UtsavApi.answerPartner(ev.invitation!.id, false), 'Invitation declined.')} />
          </View>
        </View>
      ) : reg ? (
        <View style={{ marginTop: 10 }}>
          <Text style={penStyles.body}>
            {reg.status === 'pending_partner'
              ? `You registered as a couple. We asked ${reg.partner ? `@${reg.partner.handle}` : 'your partner'} to confirm; you can send entries once they accept.`
              : reg.participation === 'couple' && reg.partner ? `You are taking part together with ${reg.partner.name} (@${reg.partner.handle}).` : 'You are taking part.'}
          </Text>
          {reg.rulesChanged ? (
            <InfoNote tone="amber" title="The rules changed" style={{ marginTop: space.md }}
              text={`Read the rules above (version ${ev.rulesVersion}). Accept them to keep taking part, or withdraw if you prefer. Entries cannot be sent until you decide.`}>
              <Button title={`Accept version ${ev.rulesVersion}`} size="sm" full={false} loading={busy} onPress={() => run(() => UtsavApi.acceptRules(reg.id, ev.rulesVersion), 'Thank you. You accepted the new rules.')} style={{ marginTop: space.sm }} />
            </InfoNote>
          ) : null}
          {(reg.entries || []).map((x) => <EntryRow key={x.id} entry={x} ev={ev} onChanged={onChanged} />)}
          {ev.submissionsOpen && reg.status === 'active' && !reg.rulesChanged ? <EntryForm ev={ev} onSent={onChanged} /> : null}
          {!ev.resultsAnnounced ? (
            <Text style={[penStyles.link, { marginTop: space.lg }]} onPress={() => setConfirmWithdraw(true)} accessibilityRole="button">Withdraw from this event</Text>
          ) : null}
          <ConfirmDialog visible={confirmWithdraw} title="Withdraw from this event?" destructive busy={busy} confirmLabel="Withdraw"
            message={reg.participation === 'couple' ? 'Your registration and your entries are withdrawn, for both of you. Your writing stays yours.' : 'Your registration and your entries are withdrawn. Your writing stays yours.'}
            onCancel={() => setConfirmWithdraw(false)} onConfirm={() => { setConfirmWithdraw(false); run(() => UtsavApi.withdraw(reg.id), 'You withdrew from the event.'); }} />
        </View>
      ) : ev.registrationOpen ? <RegisterForm ev={ev} onDone={onChanged} /> : (
        <Text style={[penStyles.body, { marginTop: 10 }]}>{ev.status === 'published' ? 'Registration is not open now.' : 'This event is not open for registration.'}</Text>
      )}
    </View>
  );
}

function RegisterForm({ ev, onDone }: { ev: UtEventDetail; onDone: () => void }) {
  const toast = useToast();
  const [participation, setParticipation] = useState(ev.participation[0]?.key || 'individual');
  const [handle, setHandle] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const couple = participation === 'couple';
  const send = async () => {
    setError(null);
    setBusy(true);
    try {
      await UtsavApi.register(ev.id, { participation, partnerHandle: couple ? handle.trim() : undefined, acceptRules: ev.rulesVersion });
      toast.show(couple ? 'Registered. We asked your partner to confirm.' : 'You are registered.');
      onDone();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <View style={{ marginTop: 10 }}>
      {ev.participation.length > 1 ? (
        <View style={{ gap: 8, marginBottom: space.md }}>
          {ev.participation.map((p) => (
            <RadioRow key={p.key} label={p.label} selected={participation === p.key} onPress={() => setParticipation(p.key)}
              description={p.key === 'couple' ? 'You both take part as adult members, and your partner confirms before anything is entered.' : undefined} />
          ))}
        </View>
      ) : null}
      {couple ? (
        <TextField label="Your partner’s Pen name" value={handle} onChangeText={(t) => setHandle(t.replace(/\s+/g, '').slice(0, 40))} placeholder="@handle" autoCapitalize="none" autoCorrect={false}
          helper="They must be a member with a Pen name. They are asked to confirm, and can decline." />
      ) : null}
      <CheckRow label={`I have read the rules (version ${ev.rulesVersion}) and accept them`} checked={accepted} onPress={() => setAccepted(!accepted)} />
      {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}
      <Button title="Register" full={false} loading={busy} disabled={!accepted || (couple && handle.replace(/^@+/, '').length < 3)} onPress={send} style={{ marginTop: space.md }} />
      <Text style={[penStyles.meta, { marginTop: 8 }]}>Free. Organisers see how many people registered, never who.</Text>
    </View>
  );
}

function EntryRow({ entry, ev, onChanged }: { entry: UtEntry; ev: UtEventDetail; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState(false);
  const formatLabel = ev.formats.find((f) => f.key === entry.format)?.label || entry.format;
  const withdraw = async () => {
    setConfirm(false);
    setBusy(true);
    try { await UtsavApi.withdrawEntry(entry.id); toast.show('Entry withdrawn.'); onChanged(); } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  const appeal = async () => {
    setBusy(true);
    try { await UtsavApi.appeal(entry.id, reason.trim()); toast.show('We received your request. A person will answer it.'); setAsking(false); onChanged(); } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  return (
    <View style={[styles.entry]}>
      <Text style={penStyles.label}>Entry {entry.code}  ·  {formatLabel}</Text>
      <Text style={styles.rowTitle}>{entry.title || 'Untitled'}</Text>
      <Text style={penStyles.meta}>{entry.state}{entry.outcome ? `  ·  ${entry.outcome.text}${entry.outcome.distinction ? ` (${entry.outcome.distinction})` : ''}` : ''}</Text>
      {entry.note ? <Text style={[penStyles.body, { marginTop: 6 }]}>{entry.note}</Text> : null}
      {entry.support ? <InfoNote tone="pink" icon="heart-outline" text={entry.support} style={{ marginTop: space.sm }} /> : null}
      {entry.appeal ? (
        <Text style={[penStyles.body, { marginTop: 6 }]}>{entry.appeal.status === 'open' ? 'You asked for a review of this result. A person will answer.' : `Your request for a review was answered: ${entry.appeal.answer || ''}`}</Text>
      ) : null}
      <View style={styles.links}>
        {entry.status === 'submitted' && !ev.resultsAnnounced ? <Text style={penStyles.link} onPress={() => setConfirm(true)} accessibilityRole="button">Withdraw this entry</Text> : null}
        {entry.outcome && !entry.appeal ? <Text style={penStyles.link} onPress={() => setAsking(!asking)} accessibilityRole="button">Ask for a review of the result</Text> : null}
      </View>
      {asking ? (
        <View style={{ marginTop: space.sm }}>
          <TextField label="What should be looked at again?" multiline value={reason} onChangeText={(t) => setReason(t.slice(0, 2000))} counter={2000}
            helper="At least 20 characters. One request per entry, within 30 days of the results. Scores are not shown, but a person reads the entry and the reviews again." />
          <Button title="Send the request" size="sm" full={false} loading={busy} disabled={reason.trim().length < 20} onPress={appeal} />
        </View>
      ) : null}
      <ConfirmDialog visible={confirm} title="Withdraw this entry?" message="It is no longer judged. Your writing stays yours." confirmLabel="Withdraw" destructive busy={busy}
        onCancel={() => setConfirm(false)} onConfirm={withdraw} />
    </View>
  );
}

const NO_DECLARATIONS: UtDeclarations = { original: false, rights: false, privacy: false, ai: '' };

function EntryForm({ ev, onSent }: { ev: UtEventDetail; onSent: () => void }) {
  const toast = useToast();
  const cfg = useUtsavConfig();
  const receivable = useMemo(() => ev.formats.filter((f) => !cfg || cfg.formats.find((x) => x.key === f.key)?.text !== false), [ev.formats, cfg]);
  const later = ev.formats.filter((f) => !receivable.includes(f));
  const pubs = (ev.myPublications || []).filter((p) => p.status === 'published' || p.status === 'draft');
  // The first receivable format until one is chosen (the formats can arrive after the page).
  const [picked, setFormat] = useState('');
  const format = receivable.some((f) => f.key === picked) ? picked : receivable[0]?.key || '';
  const [source, setSource] = useState<'write' | 'publication'>('write');
  const [publicationId, setPublicationId] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [d, setD] = useState<UtDeclarations>(NO_DECLARATIONS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [support, setSupport] = useState<string | null>(null);
  const ready = format && d.original && d.rights && d.privacy && d.ai && (source === 'publication' ? !!publicationId : body.trim().length >= 50);
  const send = async () => {
    setError(null);
    setBusy(true);
    try {
      const r = await UtsavApi.submit(ev.id, { format, declarations: d, ...(source === 'publication' ? { publicationId } : { title: title.trim(), body }) });
      setSupport(r.support || null);
      toast.show(r.entry.state === 'Received' ? 'Entry received.' : 'Entry received. A person from our team reads it before it goes to the reviewers.');
      setTitle(''); setBody(''); setPublicationId(''); setD(NO_DECLARATIONS);
      onSent();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  if (!receivable.length) return <Text style={[penStyles.body, { marginTop: space.md }]}>Entries in this event’s formats cannot be received online yet.</Text>;
  return (
    <View style={[styles.form]}>
      <Text style={styles.formTitle}>Send an entry</Text>
      {support ? <InfoNote tone="pink" icon="heart-outline" text={support} style={{ marginBottom: space.md }} /> : null}
      <SelectField label="Format" value={format} onChange={setFormat} options={receivable.map((f) => ({ value: f.key, label: f.label }))} />
      {later.length ? <Text style={[penStyles.meta, { marginTop: -8, marginBottom: space.md }]}>Not received online yet: {later.map((f) => f.label).join(', ')}.</Text> : null}
      {pubs.length ? (
        <View style={{ gap: 8, marginBottom: space.md }}>
          <RadioRow label="Write it here" selected={source === 'write'} onPress={() => setSource('write')} />
          <RadioRow label="Enter one of my Pen pieces" description="A copy of it as it is now is entered; your piece stays as it is on Pen." selected={source === 'publication'} onPress={() => setSource('publication')} />
        </View>
      ) : null}
      {source === 'publication' ? (
        <SelectField label="Your piece" value={publicationId} onChange={setPublicationId} placeholder="Choose" options={pubs.map((p) => ({ value: p.id, label: `${p.title}${p.status === 'draft' ? ' (draft)' : ''}` }))} />
      ) : (
        <>
          <TextField label="Title" optional value={title} onChangeText={(t) => setTitle(t.slice(0, 200))} />
          <TextField label="Your entry" multiline value={body} onChangeText={(t) => setBody(t.slice(0, 100000))} style={{ minHeight: 220, fontFamily: serif, fontSize: 16, lineHeight: 25 }}
            helper={body.trim().length < 50 ? `At least 50 characters (${body.trim().length} so far).` : `${body.trim().length.toLocaleString('en-IN')} characters.`} />
        </>
      )}
      <View style={{ gap: 8 }}>
        <CheckRow label="This is my own work" checked={d.original} onPress={() => setD({ ...d, original: !d.original })} />
        <CheckRow label="I have the right to enter it" description="Nobody else holds rights that stop me, and it is not entered elsewhere where that is not allowed." checked={d.rights} onPress={() => setD({ ...d, rights: !d.rights })} />
        <CheckRow label="It shares no one’s private life without their consent" checked={d.privacy} onPress={() => setD({ ...d, privacy: !d.privacy })} />
      </View>
      <Text style={[styles.question, { marginTop: space.md }]}>Did you use AI?</Text>
      <View style={{ gap: 8 }}>
        <RadioRow label="No, I wrote it without AI help" selected={d.ai === 'none'} onPress={() => setD({ ...d, ai: 'none' })} />
        <RadioRow label="I used AI help (spelling, grammar or translation) and wrote it myself" selected={d.ai === 'assisted'} onPress={() => setD({ ...d, ai: 'assisted' })} />
      </View>
      <Text style={[penStyles.meta, { marginTop: 8 }]}>Entries written by AI are not eligible.</Text>
      {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}
      <Button title="Send the entry" full={false} loading={busy} disabled={!ready} onPress={send} style={{ marginTop: space.md }} />
      <Text style={[penStyles.meta, { marginTop: 8 }]}>Reviewers see an entry code, never your name. You can withdraw the entry until the results are approved.</Text>
    </View>
  );
}

// ---------------- Reviews ----------------

/** The entries a member was asked to review: the conflict question first, then the entry and the criteria. */
export function PenEventReviews({ navigation }: any) {
  const { data, error, loading, reload } = useLoad(() => UtsavApi.reviews());
  const [openId, setOpenId] = useState<string | null>(null);
  const items = data?.items || [];
  return (
    <PenFrame title="Entries to review" subtitle="Judge the writing against the criteria, never the person." back="PenEvents" maxWidth={760}>
      {openId ? <ReviewDetail id={openId} onBack={() => { setOpenId(null); reload(); }} /> : loading && !data ? <SkeletonList rows={3} /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !items.length ? (
        <EmptyState icon="reader-outline" tint="slate" title="Nothing to review" text="When the team asks you to review entries for an event, they appear here." action="Events & Competitions" onAction={() => navigation.navigate('PenEvents')} />
      ) : (
        <PenSheet>
          {items.map((r, i) => (
            <Pressable key={r.id} onPress={() => setOpenId(r.id)} accessibilityRole="button" style={({ hovered }: any) => [styles.row, i < items.length - 1 && penStyles.rule, hovered && { backgroundColor: pen.roseSoft }]}>
              <Text style={penStyles.label}>{r.title}</Text>
              <Text style={styles.rowTitle}>Entry {r.code}</Text>
              <Text style={penStyles.meta}>{r.status === 'submitted' ? 'Your review is sent; you can revise it until results are computed' : r.conflict === 'undeclared' ? 'Waiting for you' : 'Opened'}</Text>
            </Pressable>
          ))}
        </PenSheet>
      )}
    </PenFrame>
  );
}

function ReviewDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const toast = useToast();
  const { data, setData, error, loading, reload } = useLoad(() => UtsavApi.review(id), [id], { onFocus: false });
  const [declaring, setDeclaring] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<UtReviewDetail>, done: string) => {
    setBusy(true);
    try { setData(await fn()); toast.show(done); } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  const back = <Text style={[penStyles.link, { marginBottom: space.md }]} onPress={onBack} accessibilityRole="button">All entries to review</Text>;
  if (loading && !data) return <Loading />;
  if (error || !data) return <View>{back}<ErrorState message={error} onRetry={reload} /></View>;
  return (
    <View>
      {back}
      <Text style={penStyles.label}>{data.title}</Text>
      <Text style={penStyles.pageTitleSmall}>Entry {data.code}</Text>
      {data.needsDeclaration ? (
        <View style={{ marginTop: space.lg }}>
          <Text style={penStyles.body}>
            Before you read it: do you have a conflict of interest? For example, you may know who wrote it, you are related to, work with or are close to someone taking part, or there is another reason you could not judge it fairly.
          </Text>
          {declaring ? (
            <View style={{ marginTop: space.md }}>
              <TextField label="What is the conflict?" optional multiline value={note} onChangeText={(t) => setNote(t.slice(0, 500))} helper="Seen only by the team. The entry goes to another reviewer." />
              <Button title="Declare the conflict" size="sm" full={false} loading={busy} onPress={() => act(() => UtsavApi.declare(id, 'declared', note.trim()), 'Thank you. The entry goes to another reviewer.')} />
            </View>
          ) : (
            <View style={styles.buttons}>
              <Button title="No conflict: show the entry" size="sm" full={false} loading={busy} onPress={() => act(() => UtsavApi.declare(id, 'none'), 'Thank you.')} />
              <Button title="I have a conflict" variant="ghost" size="sm" full={false} onPress={() => setDeclaring(true)} />
            </View>
          )}
        </View>
      ) : data.conflict === 'declared' ? (
        <Text style={[penStyles.body, { marginTop: space.lg }]}>You declared a conflict of interest, so this entry goes to another reviewer. Thank you.</Text>
      ) : data.unavailable || !data.entry ? (
        <Text style={[penStyles.body, { marginTop: space.lg }]}>This entry is no longer being judged: it was withdrawn, or our team is reading it under the safety rules.</Text>
      ) : (
        <View style={{ marginTop: space.lg }}>
          {data.entry.title ? <Text style={styles.entryTitle}>{data.entry.title}</Text> : null}
          <Text style={styles.entryBody} selectable>{data.entry.body}</Text>
          {/* Keyed by the saved review, so a saved or revised review starts the form from what was saved. */}
          <ScoreForm key={`${data.id}:${data.submittedAt || ''}`} data={data} busy={busy}
            onSend={(scores, comment) => act(() => UtsavApi.score(id, scores, comment), 'Review saved. You can revise it until results are computed.')} />
          <SafetyAsk busy={busy} onSend={(reason) => act(() => UtsavApi.flag(id, reason), 'Thank you. The safety team will read it; the entry waits until they decide.')} />
        </View>
      )}
      <Text style={[penStyles.meta, { marginTop: space.xl }]}>Judge only what is written. Never the writer, their relationship, wealth, status or community. Membership never counts.</Text>
    </View>
  );
}

/** For harm the screen missed: the entry goes to the safety team, and the reason with it (not who asked). */
function SafetyAsk({ busy, onSend }: { busy: boolean; onSend: (reason: string) => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!open) return <Text style={[penStyles.link, { marginTop: space.lg }]} onPress={() => setOpen(true)} accessibilityRole="button">Ask the safety team to read this entry</Text>;
  return (
    <View style={{ marginTop: space.lg }}>
      <TextField label="What concerns you?" multiline value={reason} onChangeText={(t) => setReason(t.slice(0, 500))}
        helper="For example, it presses someone to prove their love, or shares someone’s private life. The writer is not told who asked." />
      <View style={styles.buttons}>
        <Button title="Send to the safety team" size="sm" full={false} loading={busy} disabled={reason.trim().length < 10} onPress={() => onSend(reason.trim())} />
        <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => setOpen(false)} />
      </View>
    </View>
  );
}

function ScoreForm({ data, busy, onSend }: { data: UtReviewDetail; busy: boolean; onSend: (scores: Record<string, number>, comment: string) => void }) {
  const [scores, setScores] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(data.scores || {}).map(([k, v]) => [k, String(v)])));
  const [comment, setComment] = useState(data.comment || '');
  const valid = (v: string) => /^\d{1,2}(\.\d)?$/.test(v.trim()) && Number(v) >= 0 && Number(v) <= 10;
  const complete = data.criteria.every((c) => valid(scores[c.key] || ''));
  return (
    <View style={[styles.form, { marginTop: space.xl }]}>
      <Text style={styles.formTitle}>Your review</Text>
      <Text style={[penStyles.meta, { marginBottom: space.md }]}>A score from 0 to 10 for each criterion (one decimal place). The weights are applied for you.</Text>
      {data.criteria.map((c) => (
        <TextField key={c.key} label={`${c.label} (${c.weight}%)`} value={scores[c.key] || ''} onChangeText={(t) => setScores({ ...scores, [c.key]: t.replace(',', '.').replace(/[^0-9.]/g, '').slice(0, 4) })}
          keyboardType="decimal-pad" placeholder="0 to 10" error={scores[c.key] && !valid(scores[c.key]) ? 'A score from 0 to 10' : null} />
      ))}
      <TextField label="A note for the team" optional multiline value={comment} onChangeText={(t) => setComment(t.slice(0, 2000))} counter={2000} helper="About the writing only. The writer does not see it." />
      <Button title={data.status === 'submitted' ? 'Save the changes' : 'Send the review'} full={false} loading={busy} disabled={!complete}
        onPress={() => onSend(Object.fromEntries(data.criteria.map((c) => [c.key, Number(scores[c.key])])), comment.trim())} />
    </View>
  );
}

// ---------------- Hosting ----------------

const INSTITUTION_WORDS: Record<string, string> = {
  pending: 'Waiting for the team to verify it', needs_info: 'The team asked for more information', verified: 'Verified', rejected: 'Not verified', suspended: 'Suspended',
};
const HOSTING_WORDS: Record<string, string> = {
  pending: 'Waiting for the team', needs_info: 'The team asked for more information', approved: 'Approved: a draft event was made', rejected: 'Not approved', withdrawn: 'Withdrawn',
};
const RESPONSIBLE_WORDS: Record<string, string> = { sambandh: 'Sambandh', host: 'Your institution', shared: 'Shared', none: 'No one (online only, for the venue)' };
const STATUS_WORDS: Record<string, string> = { draft: 'Draft', review: 'With the team for review', published: 'Published', postponed: 'Postponed', completed: 'Completed', cancelled: 'Cancelled' };

/** Institutions, applications to host, and the events a member hosts. With an id: one hosted event. */
export function PenEventHost({ route, navigation }: any) {
  const id = route.params?.id ? String(route.params.id) : '';
  return (
    <PenFrame title={id ? 'The event you host' : 'Hosting'} subtitle={id ? undefined : 'Verified institutions host approved formats. Individuals do not host.'} back="PenEvents" maxWidth={760}>
      {id ? <HostedEvent id={id} onBack={() => navigation.setParams({ id: undefined })} /> : <HostingHome onOpen={(x) => navigation.setParams({ id: x })} />}
    </PenFrame>
  );
}

function HostingHome({ onOpen }: { onOpen: (id: string) => void }) {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => UtsavApi.me());
  const [applying, setApplying] = useState<'institution' | 'hosting' | null>(null);
  if (loading && !data) return <SkeletonList rows={3} />;
  if (error || !data) return <ErrorState message={error} onRetry={reload} />;
  const verified = data.institutions.filter((i) => i.status === 'verified');
  const withdraw = async (hid: string) => {
    try { await UtsavApi.withdrawHosting(hid); toast.show('Application withdrawn.'); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  return (
    <View>
      {!data.on ? <Paused /> : null}
      {data.hosted.length ? (
        <View style={{ marginBottom: space.xl }}>
          <PenHeading title="Events you host" />
          {data.hosted.map((h) => (
            <Pressable key={h.id} onPress={() => onOpen(h.id)} accessibilityRole="link" style={({ hovered }: any) => [styles.row, penStyles.rule, hovered && { backgroundColor: pen.roseSoft }]}>
              <Text style={styles.rowTitle}>{h.title}</Text>
              <Text style={penStyles.meta}>{STATUS_WORDS[h.status] || h.status}  ·  {h.current.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <PenHeading title="Your institutions" />
      {data.institutions.length ? data.institutions.map((i) => (
        <View key={i.id} style={[styles.row, penStyles.rule]}>
          <Text style={styles.rowTitle}>{i.name}</Text>
          <Text style={penStyles.meta}>{[INSTITUTION_WORDS[i.status] || i.status, i.city, i.website].filter(Boolean).join('  ·  ')}</Text>
          {i.decisionNote && i.status !== 'verified' ? <Text style={[penStyles.body, { marginTop: 4 }]}>{i.decisionNote}</Text> : null}
        </View>
      )) : <Text style={[penStyles.body, { marginTop: 8 }]}>You do not coordinate an institution on Sambandh yet.</Text>}
      {applying === 'institution' ? <InstitutionForm onDone={() => { setApplying(null); reload(); }} onCancel={() => setApplying(null)} /> : (
        <Text style={[penStyles.link, { marginTop: space.md }]} onPress={() => setApplying('institution')} accessibilityRole="button">Apply for your institution</Text>
      )}

      <PenHeading title="Applications to host" style={{ marginTop: space.xl }} />
      {data.hosting.length ? data.hosting.map((h) => (
        <View key={h.id} style={[styles.row, penStyles.rule]}>
          <Text style={styles.rowTitle}>{h.templateTitle || h.templateKey.replace(/_/g, ' ')}</Text>
          <Text style={penStyles.meta}>{[HOSTING_WORDS[h.status] || h.status, h.institutionName].filter(Boolean).join(' · ')}</Text>
          {h.decisionNote ? <Text style={[penStyles.body, { marginTop: 4 }]}>{h.decisionNote}</Text> : null}
          <View style={styles.links}>
            {h.instanceId ? <Text style={penStyles.link} onPress={() => onOpen(h.instanceId!)} accessibilityRole="link">Open the draft event</Text> : null}
            {['pending', 'needs_info'].includes(h.status) ? <Text style={penStyles.link} onPress={() => withdraw(h.id)} accessibilityRole="button">Withdraw</Text> : null}
          </View>
        </View>
      )) : <Text style={[penStyles.body, { marginTop: 8 }]}>No applications yet.</Text>}
      {applying === 'hosting' ? <HostingForm institutions={verified} onDone={() => { setApplying(null); reload(); }} onCancel={() => setApplying(null)} /> : verified.length ? (
        <Text style={[penStyles.link, { marginTop: space.md }]} onPress={() => setApplying('hosting')} accessibilityRole="button">Apply to host an approved format</Text>
      ) : (
        <Text style={[penStyles.meta, { marginTop: space.md }]}>Once the team verifies your institution, you can apply to host one of the approved formats.</Text>
      )}
      <Text style={[penStyles.meta, { marginTop: space.xl }]}>
        Hosts adapt the language, region, venue, cultural context, dates and number of places. The format, its rules and how entries are judged stay as approved. Hosts see how many people registered and sent entries, never who they are, and nothing from dating.
      </Text>
    </View>
  );
}

function InstitutionForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const cfg = useUtsavConfig();
  const toast = useToast();
  const [f, setF] = useState({ name: '', kind: '', city: '', website: '', officialEmail: '', coordinatorRole: '', about: '' });
  const [resources, setResources] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const send = async () => {
    setBusy(true); setError(null);
    try {
      await UtsavApi.applyInstitution({ ...f, country: 'IN', resources });
      toast.show('Application sent. The team checks it against official sources and tells you.');
      onDone();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <View style={styles.form}>
      <Text style={styles.formTitle}>Your institution</Text>
      <TextField label="Name" value={f.name} onChangeText={set('name')} />
      <SelectField label="Kind" value={f.kind} onChange={set('kind')} placeholder="Choose" options={(cfg?.institutionKinds || []).map((k) => ({ value: k.key, label: k.label }))} />
      <TextField label="City" value={f.city} onChangeText={set('city')} />
      <TextField label="Official website" value={f.website} onChangeText={set('website')} autoCapitalize="none" keyboardType="url" placeholder="https://" />
      <TextField label="Your address at the institution" value={f.officialEmail} onChangeText={set('officialEmail')} autoCapitalize="none" keyboardType="email-address"
        helper="The same domain as the website. The team writes to it to check." />
      <TextField label="Your role there" value={f.coordinatorRole} onChangeText={set('coordinatorRole')} placeholder="For example: Head, Department of Literature" />
      <TextField label="About the institution" optional multiline value={f.about} onChangeText={(t) => set('about')(t.slice(0, 1000))} counter={1000} />
      <Text style={styles.question}>What it can offer</Text>
      <View style={{ gap: 6, marginBottom: space.md }}>
        {(cfg?.resources || []).map((r) => (
          <CheckRow key={r} label={r} boxed={false} checked={resources.includes(r)} onPress={() => setResources(resources.includes(r) ? resources.filter((x) => x !== r) : [...resources, r])} />
        ))}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.buttons}>
        <Button title="Send the application" size="sm" full={false} loading={busy} disabled={!f.name.trim() || !f.kind || !f.website.trim() || !f.officialEmail.trim() || f.coordinatorRole.trim().length < 2} onPress={send} />
        <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={onCancel} />
      </View>
    </View>
  );
}

function HostingForm({ institutions, onDone, onCancel }: { institutions: UtMe['institutions']; onDone: () => void; onCancel: () => void }) {
  const cfg = useUtsavConfig();
  const toast = useToast();
  const { data: formats } = useLoad(() => UtsavApi.formats(), [], { onFocus: false });
  const hostable = (formats?.items || []).filter((x: UtFormat) => x.hostable);
  const [institutionId, setInstitutionId] = useState(institutions[0]?.id || '');
  const [templateKey, setTemplateKey] = useState('');
  const [a, setA] = useState({ language: 'en', region: '', mode: 'online', venue: '', context: '', capacity: '', plan: '', judges: '', fundingFormat: 'institution' });
  const [resp, setResp] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof a) => (v: string) => setA({ ...a, [k]: v });
  const chosen = hostable.find((x) => x.key === templateKey);
  const send = async () => {
    setBusy(true); setError(null);
    try {
      await UtsavApi.applyHosting({
        templateKey, institutionId, language: a.language, region: a.region.trim(), mode: a.mode, venue: a.mode === 'online' ? '' : a.venue.trim(), context: a.context.trim(),
        ...(a.capacity ? { capacity: Number(a.capacity) } : {}), plan: a.plan.trim(), judges: a.judges.trim(), fundingFormat: a.fundingFormat, resources: [], responsibilities: resp,
      });
      toast.show('Application sent. If it is approved, a draft event is made for you to adapt.');
      onDone();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  if (formats && !hostable.length) {
    return <View style={styles.form}><Text style={penStyles.body}>No format can be hosted yet: the team approves formats one by one.</Text><Button title="Close" variant="ghost" size="sm" full={false} onPress={onCancel} style={{ marginTop: space.md }} /></View>;
  }
  return (
    <View style={styles.form}>
      <Text style={styles.formTitle}>Apply to host</Text>
      {institutions.length > 1 ? <SelectField label="Institution" value={institutionId} onChange={setInstitutionId} options={institutions.map((i) => ({ value: i.id, label: i.name }))} /> : null}
      <SelectField label="Approved format" value={templateKey} onChange={setTemplateKey} placeholder="Choose" options={hostable.map((x) => ({ value: x.key, label: x.title, description: x.groupLabel }))} />
      {chosen ? <Text style={[penStyles.body, { marginTop: -6, marginBottom: space.md }]}>{chosen.purpose}</Text> : null}
      <SelectField label="Language" value={a.language} onChange={set('language')} options={(cfg?.languages || [{ key: 'en', label: 'English' }]).map((l) => ({ value: l.key, label: l.label }))} />
      <TextField label="Region" optional value={a.region} onChangeText={set('region')} placeholder="For example: Pune, Maharashtra" />
      <View style={{ gap: 8, marginBottom: space.md }}>
        {Object.entries(MODE_WORDS).map(([k, label]) => <RadioRow key={k} label={label} selected={a.mode === k} onPress={() => set('mode')(k)} />)}
      </View>
      {a.mode !== 'online' ? <TextField label="Venue" value={a.venue} onChangeText={set('venue')} /> : null}
      <TextField label="Number of places" optional value={a.capacity} onChangeText={(t) => set('capacity')(t.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" />
      <TextField label="Cultural context" optional multiline value={a.context} onChangeText={(t) => set('context')(t.slice(0, 1000))} />
      <TextField label="How you would run it" multiline value={a.plan} onChangeText={(t) => set('plan')(t.slice(0, 3000))} counter={3000}
        helper="At least 40 characters: who coordinates, how participants get help, accessibility, and what happens if something changes." />
      <TextField label="Judges you could offer" optional multiline value={a.judges} onChangeText={(t) => set('judges')(t.slice(0, 1000))} helper="Sambandh confirms every reviewer." />
      <SelectField label="Funding" value={a.fundingFormat} onChange={set('fundingFormat')} options={(cfg?.fundingFormats || []).map((x) => ({ value: x.key, label: x.label }))} />
      <Text style={styles.question}>Who is responsible for what</Text>
      {(cfg?.responsibilities || []).map((r) => (
        <SelectField key={r.key} label={r.label} value={resp[r.key] || ''} onChange={(v) => setResp({ ...resp, [r.key]: v })} placeholder="Choose"
          options={(cfg?.responsible || []).filter((x) => x !== 'none' || r.key === 'venue').map((x) => ({ value: x, label: RESPONSIBLE_WORDS[x] || x }))} />
      ))}
      <Text style={[penStyles.meta, { marginBottom: space.md }]}>Everything about money is agreed with the Sambandh team before anything is published.</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.buttons}>
        <Button title="Send the application" size="sm" full={false} loading={busy} disabled={!templateKey || !institutionId || a.plan.trim().length < 40} onPress={send} />
        <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={onCancel} />
      </View>
    </View>
  );
}

const CRITERION_WORDS: Record<string, string> = { missing: 'Not done yet', blocked: 'Blocked', awaiting_confirmation: 'Waiting for a second person', not_applicable: 'Not applicable', confirmed: 'Done' };

function HostedEvent({ id, onBack }: { id: string; onBack: () => void }) {
  const cfg = useUtsavConfig();
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => UtsavApi.organiserEvent(id), [id]);
  const [edit, setEdit] = useState<Record<string, string> | null>(null);
  const [phases, setPhases] = useState<Record<string, { start: string; end: string }>>({});
  const [busy, setBusy] = useState(false);
  const back = <Text style={[penStyles.link, { marginBottom: space.md }]} onPress={onBack} accessibilityRole="button">Hosting</Text>;
  if (loading && !data) return <Loading />;
  if (error || !data) return <View>{back}<ErrorState message={error} onRetry={reload} /></View>;
  const ev = data.event;
  const startEdit = () => {
    setEdit({ language: ev.language, region: ev.region, mode: ev.mode, venue: ev.venue, context: ev.context, capacity: String(ev.capacity || ''), note: '' });
    setPhases(Object.fromEntries(ev.phases.map((p) => [p.key, { start: p.start, end: p.end }])));
  };
  const save = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      // The phases are sent only once their names are known, so a slow load never clears the dates.
      const list = cfg ? cfg.phases.map((p) => ({ key: p.key, ...phases[p.key] })).filter((p) => p.start) : null;
      await UtsavApi.organiserUpdate(id, { language: edit.language, region: edit.region.trim(), mode: edit.mode, venue: edit.mode === 'online' ? '' : edit.venue.trim(), context: edit.context.trim(),
        capacity: Number(edit.capacity || 0), ...(list ? { phases: list.map((p) => ({ key: p.key, start: p.start, end: p.end || p.start })) } : {}), note: edit.note.trim() });
      toast.show('Saved.');
      setEdit(null);
      reload();
    } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  const submit = async () => {
    setBusy(true);
    try { await UtsavApi.organiserSubmit(id); toast.show('Sent to the team. They check every readiness criterion before anything is published.'); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  const count = (o: Record<string, number>) => Object.values(o).reduce((n, x) => n + x, 0);
  return (
    <View>
      {back}
      <Text style={penStyles.label}>{ev.format.title}  ·  {STATUS_WORDS[ev.status] || ev.status}</Text>
      <Text style={penStyles.pageTitleSmall}>{ev.title}</Text>
      <View style={{ marginTop: space.lg }}>
        <Fact label="Language" value={ev.languageLabel} />
        <Fact label="Where" value={where(ev)} />
        <Fact label="Places" value={ev.capacity ? String(ev.capacity) : 'Not set'} />
        <Fact label="Dates" value={ev.phases.length ? `${day(ev.phases[0].start)} to ${day(ev.phases[ev.phases.length - 1].end)}` : 'Not set'} />
        <Fact label="Registered" value={`${count(data.counts.registrations)} (numbers only)`} />
        <Fact label="Entries" value={`${count(data.counts.entries)} (numbers only)`} />
      </View>

      {edit ? (
        <View style={styles.form}>
          <Text style={styles.formTitle}>Adapt the event</Text>
          <SelectField label="Language" value={edit.language} onChange={(v) => setEdit({ ...edit, language: v })} options={(cfg?.languages || []).map((l) => ({ value: l.key, label: l.label }))} />
          <TextField label="Region" optional value={edit.region} onChangeText={(v) => setEdit({ ...edit, region: v })} />
          <View style={{ gap: 8, marginBottom: space.md }}>
            {Object.entries(MODE_WORDS).map(([k, label]) => <RadioRow key={k} label={label} selected={edit.mode === k} onPress={() => setEdit({ ...edit, mode: k })} />)}
          </View>
          {edit.mode !== 'online' ? <TextField label="Venue" value={edit.venue} onChangeText={(v) => setEdit({ ...edit, venue: v })} /> : null}
          <TextField label="Number of places" value={edit.capacity} onChangeText={(v) => setEdit({ ...edit, capacity: v.replace(/\D/g, '').slice(0, 6) })} keyboardType="number-pad" />
          <TextField label="Cultural context" optional multiline value={edit.context} onChangeText={(v) => setEdit({ ...edit, context: v.slice(0, 1000) })} />
          <Text style={styles.question}>Dates (YYYY-MM-DD, India time; leave a phase empty to skip it)</Text>
          {(cfg?.phases || []).map((p) => (
            <View key={p.key} style={styles.dateRow}>
              <Text style={[styles.phaseLabel, { flex: 1 }]}>{p.label}</Text>
              <TextField value={phases[p.key]?.start || ''} onChangeText={(v) => setPhases({ ...phases, [p.key]: { start: v.slice(0, 10), end: phases[p.key]?.end || '' } })} placeholder="Start" containerStyle={styles.dateField} accessibilityLabel={`${p.label} start`} />
              <TextField value={phases[p.key]?.end || ''} onChangeText={(v) => setPhases({ ...phases, [p.key]: { start: phases[p.key]?.start || '', end: v.slice(0, 10) } })} placeholder="End" containerStyle={styles.dateField} accessibilityLabel={`${p.label} end`} />
            </View>
          ))}
          <TextField label="What changed" optional value={edit.note} onChangeText={(v) => setEdit({ ...edit, note: v.slice(0, 300) })} />
          <View style={styles.buttons}>
            <Button title="Save" size="sm" full={false} loading={busy} onPress={save} />
            <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => setEdit(null)} />
          </View>
        </View>
      ) : ev.editable ? (
        <View style={styles.buttons}>
          <Button title="Adapt the event" variant="outline" size="sm" full={false} onPress={startEdit} />
          {ev.status === 'draft' ? <Button title="Send it to the team for review" size="sm" full={false} loading={busy} onPress={submit} /> : null}
        </View>
      ) : <Text style={[penStyles.meta, { marginTop: space.md }]}>The event is {STATUS_WORDS[ev.status]?.toLowerCase() || ev.status}: ask the Sambandh team for any change.</Text>}

      <View style={{ marginTop: space.xl }}>
        <PenHeading title={`Readiness: ${data.readiness.passed} of ${data.readiness.total}`} />
        <Text style={[penStyles.meta, { marginTop: 6, marginBottom: 6 }]}>Every criterion must pass before the team can publish the event. Money, safety and law are confirmed by two people.</Text>
        {data.readiness.criteria.map((c) => (
          <View key={c.key} style={[styles.phase, { alignItems: 'flex-start' }]}>
            <Text style={[styles.phaseLabel, { flex: 1 }]}>{c.label}{c.reason ? <Text style={penStyles.meta}>{`\n${c.reason}`}</Text> : null}</Text>
            <Text style={[penStyles.meta, c.status === 'confirmed' && { color: colors.success }]}>{CRITERION_WORDS[c.status] || c.status}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  emptyTitle: { fontFamily: serif, fontSize: 20, fontWeight: '700', color: pen.ink },
  eventRow: { paddingVertical: 16, paddingHorizontal: 4, borderRadius: 8 },
  eventTitle: { fontFamily: serif, fontSize: 21, lineHeight: 28, fontWeight: '700', color: pen.ink, marginTop: 4, marginBottom: 4 },
  row: { paddingVertical: 14, paddingHorizontal: 4, borderRadius: 8 },
  rowTitle: { fontFamily: serif, fontSize: 17, lineHeight: 24, fontWeight: '700', color: pen.ink, marginTop: 2 },
  strong: { fontFamily: fonts.semibold, color: pen.ink },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: space.md },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 18, marginTop: 8 },
  fact: { flexDirection: 'row', gap: 16, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: pen.line },
  factLabel: { width: 150, fontFamily: fonts.medium, fontSize: 13.5, color: pen.muted },
  factValue: { flex: 1, fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 21, color: pen.ink },
  phase: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: pen.line },
  phaseLabel: { fontFamily: fonts.medium, fontSize: 14.5, color: pen.ink },
  rules: { fontFamily: serif, fontSize: 15.5, lineHeight: 25, color: pen.soft },
  entry: { paddingVertical: 14, borderTopWidth: 1, borderTopColor: pen.line, marginTop: space.md },
  form: { backgroundColor: pen.surface, borderWidth: 1, borderColor: pen.line, borderRadius: 14, padding: 18, marginTop: space.lg },
  formTitle: { fontFamily: serif, fontSize: 19, fontWeight: '700', color: pen.ink, marginBottom: space.md },
  question: { fontFamily: fonts.semibold, fontSize: 14, color: pen.ink, marginBottom: 8 },
  error: { fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 20, color: colors.danger, marginTop: space.sm },
  entryTitle: { fontFamily: serif, fontSize: 22, lineHeight: 30, fontWeight: '700', color: pen.ink, marginBottom: space.md },
  entryBody: { fontFamily: serif, fontSize: 17, lineHeight: 28, color: pen.ink },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dateField: { width: 120, marginBottom: 8 },
});
