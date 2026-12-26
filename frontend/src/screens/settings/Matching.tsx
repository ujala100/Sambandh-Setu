import React, { useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { ApiError, Dealbreakers, MatchingApi, MatchingPatch, MatchingState, MatchingWork, errorMessage } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useLoad } from '../../hooks/useAsync';
import { colors, fonts, space } from '../../theme';
import {
  Button, ButtonRow, Card, CheckRow, ConfirmDialog, EmptyState, ErrorState, InfoNote, ListRow, RadioRow, SectionTitle, SelectField, Sheet,
  Skeleton, SkeletonList, TextField, TextLink, ToggleRow, useGoBack, useToast,
} from '../../ui';
import { OFFERED_INTENTS, intentLabel } from '../../content/forms';
import {
  ACTIVITIES, ACTIVITY_GROUPS, CASUAL_AGREEMENT, DEALBREAKER_NOT_SET, DEALBREAKER_ORDER, DEALBREAKER_TEXT, DealbreakerKey, FREE_DAYS, FRIENDS_GENDERS,
  FRIENDS_NOTE, FreeDays, MATCHING_TEXT, MAX_ACTIVITIES, MAX_FREE_ACTIVITIES, OPEN_TO_CASUAL_TYPES, SHOW_IN, ShowIn, activityLabel, activitySentence,
  MEET_GENDERS, MEET_TEXT, WORK_TEXT, agreementLines, closeTypes, daysPhrase, friendsAgesFor, listOf, toggleFriendsGender, toggleMeetGender,
} from '../../content/matching';
import { careerList } from '../../content/career';
import { MeetChooser } from '../../components/MeetChooser';
import { SettingsPage } from './SettingsHome';

/**
 * Settings > Matching: Date and Friends, Looking for (with Casual behind its own agreement),
 * dealbreakers, work (colleagues and a confirmed work email), the Friends profile, activities and
 * Free this week. The server checks every rule again (PUT /me/matching, POST and DELETE
 * /me/matching/casual, PUT and DELETE /me/availability).
 */

const AGES = Array.from({ length: 63 }, (_, i) => String(18 + i)); // 18 to 80

/** Loads the member's matching state. After each save AuthContext is refreshed, so user.profile stays current. */
function useMatching() {
  const { refresh } = useAuth();
  const toast = useToast();
  const load = useLoad(() => MatchingApi.get());
  const { data, setData } = load;
  // Saves run one at a time and in order, so the server never applies two at once and its answers
  // arrive in order. Changes still waiting to be saved are drawn over the last state the server
  // confirmed: an earlier answer never hides a later change, and a failed save undoes only its own.
  const confirmed = useRef<MatchingState | null>(null);
  const waiting = useRef<((s: MatchingState) => MatchingState)[]>([]);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => { if (data && !waiting.current.length) confirmed.current = data; }, [data]);
  const draw = (base: MatchingState) => setData(waiting.current.reduce((s, change) => change(s), base));
  const sync = (next: MatchingState) => {
    confirmed.current = next;
    draw(next);
    refresh().catch(() => {});
    return next;
  };
  /**
   * Saves a change. With `optimistic` the screen shows the change at once and switches back if the
   * save fails. Errors are shown as a toast unless `quiet`, and are always passed on to the caller.
   */
  const save = (patch: MatchingPatch, opts: { optimistic?: (s: MatchingState) => MatchingState; quiet?: boolean; done?: string | false } = {}): Promise<MatchingState> => {
    const change = opts.optimistic;
    if (change) {
      waiting.current = [...waiting.current, change];
      setData((cur) => (cur ? change(cur) : cur));
    }
    const settled = () => { if (change) waiting.current = waiting.current.filter((c) => c !== change); };
    const run = async () => {
      try {
        const answer = await MatchingApi.update(patch);
        settled();
        const next = sync(answer);
        if (opts.done !== false) toast.show(opts.done || 'Saved');
        return next;
      } catch (e) {
        settled();
        if (confirmed.current) draw(confirmed.current);
        if (!opts.quiet) toast.show(errorMessage(e), 'error');
        throw e;
      }
    };
    const result = queue.current.then(run, run);
    queue.current = result.catch(() => {});
    return result;
  };
  return { ...load, save, sync };
}
type MatchingHook = ReturnType<typeof useMatching>;

/** A form error next to its field, read out when it appears. */
function FieldError({ text }: { text?: string | null }) {
  if (!text) return null;
  return <Text style={styles.err} accessibilityLiveRegion="polite">{text}</Text>;
}

/** Scrolls long sheet content on small screens. */
function SheetScroll({ children }: { children: React.ReactNode }) {
  const { height } = useWindowDimensions();
  return <ScrollView style={{ maxHeight: Math.max(280, Math.round(height * 0.62)) }} keyboardShouldPersistTaps="handled">{children}</ScrollView>;
}

// ---------------- Friends fields (Matching card and the sheet that turns Friends on) ----------------

type FriendsForm = { genders: string[]; ageMin: number; ageMax: number; bio: string };
type FriendsErrors = Partial<Record<'genders' | 'ages' | 'bio' | 'form', string>>;

function checkFriends(f: FriendsForm): FriendsErrors {
  const e: FriendsErrors = {};
  if (!f.genders.length) e.genders = 'Choose who you would like to meet.';
  if (f.ageMin > f.ageMax) e.ages = 'The From age must not be above the To age.';
  return e;
}

/** Places the server's answer next to the field it is about. */
function friendsServerError(e: unknown): FriendsErrors {
  const msg = errorMessage(e);
  const field = e instanceof ApiError ? e.field || '' : '';
  if (e instanceof ApiError && e.code === 'FRIENDS_PREFS_REQUIRED') return { genders: msg };
  if (field.includes('genders')) return { genders: msg };
  if (field.includes('age')) return { ages: msg };
  if (field.includes('bio')) return { bio: msg };
  return { form: msg };
}

function FriendsFields({ value, onChange, errors }: { value: FriendsForm; onChange: (v: FriendsForm) => void; errors: FriendsErrors }) {
  return (
    <View>
      <Text style={styles.label}>Who I would like to meet</Text>
      {FRIENDS_GENDERS.map((g) => (
        <CheckRow key={g.value} label={g.label} checked={value.genders.includes(g.value)} onPress={() => onChange({ ...value, genders: toggleFriendsGender(value.genders, g.value) })} />
      ))}
      <FieldError text={errors.genders} />
      <Text style={styles.label}>Ages</Text>
      <View style={styles.pair}>
        <View style={{ flex: 1 }}><SelectField label="From" value={String(value.ageMin)} options={AGES} onChange={(v) => onChange({ ...value, ageMin: Number(v) })} /></View>
        <View style={{ flex: 1 }}><SelectField label="To" value={String(value.ageMax)} options={AGES} onChange={(v) => onChange({ ...value, ageMax: Number(v) })} /></View>
      </View>
      <FieldError text={errors.ages} />
      <TextField label="About me for friends" optional multiline value={value.bio} onChangeText={(t) => onChange({ ...value, bio: t.slice(0, 300) })} counter={300}
        helper={MATCHING_TEXT.friendsBioHelper} error={errors.bio} placeholder="For example: weekend treks, board games and trying new cafés" containerStyle={{ marginTop: space.md }} />
    </View>
  );
}

const friendsFormOf = (s: MatchingState, age?: number | null): FriendsForm => {
  const fallback = friendsAgesFor(age);
  return { genders: s.friends.genders || [], ageMin: s.friends.ageMin || fallback.ageMin, ageMax: s.friends.ageMax || fallback.ageMax, bio: s.friends.bio || '' };
};

/** Opens when Friends is turned on before the Friends choices are set. Saving it turns Friends on. */
function FriendsSheet({ visible, s, onClose, onSave }: { visible: boolean; s: MatchingState; onClose: () => void; onSave: (f: FriendsForm) => Promise<void> }) {
  const { user } = useAuth();
  const [f, setF] = useState<FriendsForm>(() => friendsFormOf(s, user?.profile.age));
  const [errors, setErrors] = useState<FriendsErrors>({});
  const [busy, setBusy] = useState(false);
  // Each time the sheet opens it starts again from the saved choices.
  const [shown, setShown] = useState(visible);
  if (shown !== visible) {
    setShown(visible);
    if (visible) { setF(friendsFormOf(s, user?.profile.age)); setErrors({}); }
  }
  const submit = async () => {
    const e = checkFriends(f);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try { await onSave(f); } catch (err) { setErrors(friendsServerError(err)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Turn on Friends" maxWidth={520} focusTitle>
      <SheetScroll>
        <Text style={styles.body}>{FRIENDS_NOTE.text}</Text>
        <FriendsFields value={f} onChange={setF} errors={errors} />
      </SheetScroll>
      <FieldError text={errors.form} />
      <ButtonRow style={{ marginTop: space.md }}>
        <Button title="Not now" variant="ghost" onPress={onClose} />
        <Button title="Turn on Friends" onPress={submit} loading={busy} />
      </ButtonRow>
    </Sheet>
  );
}

function FriendsCard({ s, m }: { s: MatchingState; m: MatchingHook }) {
  const { user } = useAuth();
  const [f, setF] = useState<FriendsForm>(() => friendsFormOf(s, user?.profile.age));
  const [errors, setErrors] = useState<FriendsErrors>({});
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const e = checkFriends(f);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await m.save({ friends: f, ...(s.reviewed ? {} : { reviewed: true }) }, { quiet: true });
    } catch (err) { setErrors(friendsServerError(err)); } finally { setBusy(false); }
  };
  return (
    <Card style={styles.card}>
      <Text style={styles.h} accessibilityRole="header">Friends</Text>
      <FriendsFields value={f} onChange={(v) => { setF(v); setErrors({}); }} errors={errors} />
      <Button title="Save Friends profile" variant="secondary" full={false} onPress={save} loading={busy} style={{ marginTop: space.sm }} />
      <FieldError text={errors.form} />
    </Card>
  );
}

// ---------------- Casual: the agreement, leaving, and Open to casual ----------------

type Problem = { text: string; action?: 'verify' | 'standing' | 'reload' };

/** What the member sees when the agreement is refused (3.4). */
function casualProblem(e: unknown): Problem {
  const code = e instanceof ApiError ? e.code : '';
  if (code === 'VERIFICATION_REQUIRED') return { text: 'Casual is open to members with a verified identity. Verify your identity first.', action: 'verify' };
  if (code === 'CASUAL_RESTRICTED') return { text: 'You can\'t use Casual. Our team removed you from Casual under the Community Guidelines.', action: 'standing' };
  if (code === 'CASUAL_NOT_AVAILABLE') return { text: 'Casual is paused at the moment.' };
  if (code === 'CONSENT_VERSION_CHANGED') return { text: 'The rules were updated. Please read them again.', action: Platform.OS === 'web' ? 'reload' : undefined };
  if (code === 'RATE_LIMITED') return { text: 'You have changed this several times today. Please try again tomorrow.' };
  return { text: errorMessage(e) };
}

function CasualAgreementSheet({ choice, serverVersion, onClose, onDone, navigation }: {
  choice: 'casual' | 'open' | null; serverVersion: string; onClose: () => void; onDone: (choice: 'casual' | 'open', next: MatchingState) => void; navigation: any;
}) {
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  // The app's copy of the rules is older or newer than the server's: agreeing would be refused.
  const outdated = !!serverVersion && serverVersion !== CASUAL_AGREEMENT.version;
  // Each time the sheet opens the box starts unticked.
  const [shownFor, setShownFor] = useState(choice);
  if (shownFor !== choice) {
    setShownFor(choice);
    if (choice) {
      setAgree(false);
      setProblem(outdated ? { text: 'The rules were updated. Please read them again.', action: Platform.OS === 'web' ? 'reload' : undefined } : null);
    }
  }
  const submit = async () => {
    if (!choice || !agree) return;
    setBusy(true);
    setProblem(null);
    try {
      onDone(choice, await MatchingApi.startCasual(choice, CASUAL_AGREEMENT.version));
    } catch (e) {
      const p = casualProblem(e);
      if (e instanceof ApiError && e.code === 'CONSENT_VERSION_CHANGED') setAgree(false);
      setProblem(p);
    } finally { setBusy(false); }
  };
  const go = (screen: string) => { onClose(); navigation.navigate(screen); };
  const lines = agreementLines(choice || 'casual');
  return (
    <Sheet visible={!!choice} onClose={onClose} title={choice === 'open' ? CASUAL_AGREEMENT.openTitle : CASUAL_AGREEMENT.title} maxWidth={560} focusTitle>
      <SheetScroll>
        <View role="list">
          {lines.map((line) => (
            <View key={line} style={styles.bullet} role="listitem">
              <Text style={styles.bulletMark} aria-hidden>•</Text>
              <Text style={[styles.body, { flex: 1 }]}>{line}</Text>
            </View>
          ))}
        </View>
        <View style={styles.links}>
          <TextLink title="Community Guidelines" size={13} onPress={() => openArticle(navigation, onClose, 'community-guidelines')} />
          <TextLink title="Privacy Policy" size={13} onPress={() => openArticle(navigation, onClose, 'privacy-policy')} />
          <TextLink title="Meeting someone safely" size={13} onPress={() => openArticle(navigation, onClose, 'safety-meeting')} />
        </View>
        <CheckRow label={CASUAL_AGREEMENT.checkbox} checked={agree} onPress={() => setAgree((v) => !v)} style={{ marginTop: space.md }} />
      </SheetScroll>
      {problem ? (
        <View accessibilityLiveRegion="polite" style={{ marginTop: space.sm }}>
          <InfoNote tone="amber" icon="alert-circle-outline" text={problem.text}>
            {problem.action === 'verify' ? <Button title="Go to Verification" variant="secondary" size="sm" full={false} onPress={() => go('Verification')} style={{ marginTop: space.sm }} /> : null}
            {problem.action === 'standing' ? <TextLink title="Your account standing" size={13} onPress={() => go('Appeals')} style={{ marginTop: 4 }} /> : null}
            {problem.action === 'reload' ? <TextLink title="Load the new rules" size={13} onPress={() => (globalThis as any).location?.reload?.()} style={{ marginTop: 4 }} /> : null}
          </InfoNote>
        </View>
      ) : null}
      <ButtonRow style={{ marginTop: space.md }}>
        <Button title="Not now" variant="ghost" onPress={onClose} />
        <Button title={choice === 'open' ? 'Turn on' : 'Choose Casual'} onPress={submit} loading={busy} disabled={!agree || outdated}
          accessibilityHint={!agree ? 'Tick the box to continue' : undefined} />
      </ButtonRow>
    </Sheet>
  );
}

/** Opens an article from inside a sheet: the sheet closes first. */
function openArticle(navigation: any, close: () => void, slug: string) {
  close();
  navigation.navigate('Info', { slug });
}

/** "Leave Casual?": straight away, with what to look for now ("Decide later" leaves Looking for empty). */
function LeaveCasualDialog({ preselect, busy, error, onLeave, onStay }: { preselect: string | null; busy: boolean; error: string | null; onLeave: (lookingFor: string) => void; onStay: () => void }) {
  const [next, setNext] = useState(preselect || '');
  const [shownFor, setShownFor] = useState(preselect);
  if (shownFor !== preselect) {
    setShownFor(preselect);
    if (preselect !== null) setNext(preselect);
  }
  return (
    <Sheet visible={preselect !== null} onClose={onStay} title="Leave Casual?" maxWidth={520} focusTitle>
      <SheetScroll>
        <Text style={styles.body}>You leave Casual straight away. People you are already connected with stay connected until you or they close the connection.</Text>
        <Text style={styles.label}>What are you looking for now?</Text>
        {OFFERED_INTENTS.map((i) => <RadioRow key={i.value} label={i.label} description={i.text} selected={next === i.value} onPress={() => setNext(i.value)} />)}
        <RadioRow label="Decide later" description="Looking for stays empty until you choose." selected={next === ''} onPress={() => setNext('')} />
      </SheetScroll>
      <FieldError text={error} />
      <ButtonRow style={{ marginTop: space.md }}>
        <Button title="Stay" variant="ghost" onPress={onStay} />
        <Button title="Leave Casual" onPress={() => onLeave(next)} loading={busy} />
      </ButtonRow>
    </Sheet>
  );
}

// ---------------- Settings > Matching ----------------

export function MatchingSettings({ navigation }: any) {
  const m = useMatching();
  return (
    <SettingsPage active="matching" title="Matching" subtitle="What you are looking for, Date and Friends, activities.">
      {m.data ? <MatchingBody s={m.data} m={m} navigation={navigation} />
        : m.loading ? <SkeletonList rows={5} />
        : <ErrorState title="We couldn't load your matching settings." message={m.error} onRetry={m.reload} action="Try again" />}
    </SettingsPage>
  );
}

function MatchingBody({ s, m, navigation }: { s: MatchingState; m: MatchingHook; navigation: any }) {
  const { user } = useAuth();
  const toast = useToast();
  const [agreement, setAgreement] = useState<'casual' | 'open' | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [stopOpen, setStopOpen] = useState(false);
  const [friendsSheet, setFriendsSheet] = useState(false);
  const [dateSheet, setDateSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const flags = s.features;
  const meet = s.date?.genders || [];
  const isCasual = s.lookingFor === 'casual';
  // Saving anything on this screen also answers the check-in.
  const review = (p: MatchingPatch): MatchingPatch => (s.reviewed ? p : { ...p, reviewed: true });
  const reviewed = (x: MatchingState): MatchingState => ({ ...x, reviewed: true });

  const setMode = (k: 'date' | 'friends', v: boolean) => {
    const otherOn = k === 'date' ? s.modes.friends : s.modes.date;
    if (!v && !otherOn) { toast.show(MATCHING_TEXT.keepOneMode, 'info'); return; }
    if (k === 'friends' && v && !s.friends.genders?.length) { setFriendsSheet(true); return; }
    if (k === 'date' && v && !meet.length) { setDateSheet(true); return; }
    const modes = k === 'date' ? { date: v } : { friends: v };
    m.save(review({ modes }), { optimistic: (x) => reviewed({ ...x, modes: { ...x.modes, ...modes } }) }).catch(() => {});
  };
  const turnOnFriends = async (f: FriendsForm) => {
    await m.save(review({ modes: { friends: true }, friends: f }), { quiet: true });
    setFriendsSheet(false);
  };
  const turnOnDate = async (genders: string[]) => {
    await m.save(review({ modes: { date: true }, date: { genders } }), { quiet: true });
    setDateSheet(false);
  };
  // Who to meet in Date: saved on each tap; at least one choice stays ticked.
  const chooseMeet = (value: string) => {
    const next = toggleMeetGender(meet, value);
    if (!next.length) { toast.show(MEET_TEXT.required, 'info'); return; }
    m.save({ date: { genders: next } }, { optimistic: (x) => ({ ...x, date: { genders: next } }) }).catch(() => {});
  };

  const chooseType = (value: string) => {
    if (value === s.lookingFor) return;
    if (isCasual) { setLeaveError(null); setLeaving(value); return; }
    const losesOpen = s.openToCasual && !OPEN_TO_CASUAL_TYPES.includes(value);
    m.save(review({ lookingFor: value }), {
      optimistic: (x) => reviewed({ ...x, lookingFor: value, openToCasual: losesOpen ? false : x.openToCasual }),
      done: losesOpen ? 'Saved. You are no longer open to casual.' : 'Saved',
    }).catch(() => {});
  };
  const agreed = (choice: 'casual' | 'open', next: MatchingState) => {
    setAgreement(null);
    m.sync(next);
    toast.show(choice === 'casual' ? 'You are in Casual. Only adults in Casual can see you there.' : 'Open to casual is on. Only adults in Casual can see it.');
    if (!next.reviewed) MatchingApi.update({ reviewed: true }).then(m.sync).catch(() => {});
  };
  const leave = async (lookingFor: string) => {
    setBusy(true);
    setLeaveError(null);
    try {
      m.sync(await MatchingApi.stopCasual(lookingFor || undefined));
      setLeaving(null);
      toast.show('You left Casual');
    } catch (e) { setLeaveError(errorMessage(e)); } finally { setBusy(false); }
  };
  const stopOpenToCasual = async () => {
    setBusy(true);
    try {
      m.sync(await MatchingApi.stopCasual());
      setStopOpen(false);
      toast.show('Saved');
    } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };

  // Dealbreakers: each description is built from the member's own Partner preferences.
  const prefs = user?.profile.preferences || {};
  const basic = prefs.basic || {};
  const languages: string[] = (prefs.additional?.languages || []).filter((l: string) => String(l).toLowerCase() !== 'open to more');
  const describe = (k: DealbreakerKey): string => {
    const t = DEALBREAKER_TEXT[k];
    if (k === 'type') {
      if (!s.dealbreakerAvailable.type) return isCasual ? 'Not used while you are looking for Casual.' : 'Choose what you are looking for above first.';
      const close = OFFERED_INTENTS.filter((i) => closeTypes(s.lookingFor, i.value)).map((i) => i.label);
      return t.text({ label: intentLabel(s.lookingFor), close: close.join('; ') });
    }
    if (!s.dealbreakerAvailable[k]) return `${DEALBREAKER_NOT_SET}.`;
    if (k === 'ageRange') {
      const min = Number(basic.ageMin) || 0, max = Number(basic.ageMax) || 0;
      if (min && max) return t.text({ min, max });
      return min ? `Only people aged ${min} or over.` : `Only people aged ${max} or under.`;
    }
    if (k === 'maritalStatus') return t.text({ status: String(basic.maritalStatus || '').toLowerCase() });
    if (k === 'languages') return t.text({ languages: listOf(languages, 'or') });
    if (k === 'career') return t.text({ stages: careerList(basic.careerStages) });
    return t.text({});
  };
  // Only the dealbreakers this server knows (an older one has no career stage).
  const dealbreakerKeys = DEALBREAKER_ORDER.filter((k) => s.dealbreakerAvailable[k] !== undefined);
  const setDealbreaker = (k: DealbreakerKey, v: boolean) => {
    const change = { [k]: v } as Partial<Dealbreakers>;
    m.save(review({ dealbreakers: change }), { optimistic: (x) => reviewed({ ...x, dealbreakers: { ...x.dealbreakers, ...change } }) }).catch(() => {});
  };
  // Work: hide from colleagues (Date and Friends) and only people with a confirmed work email (Date).
  const work = s.work;
  const setWork = (change: Partial<Pick<MatchingWork, 'hideColleagues' | 'confirmedOnly'>>) => {
    m.save(review({ work: change }), {
      optimistic: (x) => {
        if (!x.work) return reviewed(x);
        const next = { ...x.work, ...change };
        return reviewed({ ...x, work: { ...next, confirmedOnlyActive: next.confirmedOnly && next.confirmed } });
      },
    }).catch(() => {});
  };
  const hideText = !work ? '' : !work.confirmed ? WORK_TEXT.hideNoEmail : !work.organisation ? WORK_TEXT.hideShared
    : work.hideColleagues ? WORK_TEXT.hideOn(work.organisation) : WORK_TEXT.hideOff(work.organisation);
  const confirmedText = !work ? '' : work.confirmedOnly && !work.confirmed ? WORK_TEXT.confirmedLapsed
    : work.confirmed ? WORK_TEXT.confirmedText : `${WORK_TEXT.confirmedText} ${WORK_TEXT.confirmedNeeds}`;

  const openOffered = flags.casual && s.casual.offered && OPEN_TO_CASUAL_TYPES.includes(s.lookingFor);
  // Withdrawing stays one tap away while Casual or Friends is paused (consent can always be withdrawn).
  const openShown = openOffered || s.openToCasual;
  const activitiesCount = s.activities.length;

  return (
    <View>
      {!s.reviewed ? (
        <InfoNote text={MATCHING_TEXT.checkIn} style={styles.card}>
          <Button title="Keep my choices" variant="secondary" size="sm" full={false} style={{ marginTop: space.sm }}
            onPress={() => m.save({ reviewed: true }, { optimistic: reviewed }).catch(() => {})} />
        </InfoNote>
      ) : null}

      <Card style={styles.card}>
        <Text style={styles.h} accessibilityRole="header">I am here for</Text>
        <ToggleRow title="Date" description={MATCHING_TEXT.date} value={s.modes.date} onChange={(v) => setMode('date', v)} />
        <ToggleRow title="Friends" description={flags.friends ? MATCHING_TEXT.friendsProfile : MATCHING_TEXT.friendsPaused} value={s.modes.friends}
          onChange={(v) => setMode('friends', v)} disabled={!flags.friends && !s.modes.friends} last />
      </Card>

      {s.modes.date ? (
        <Card style={styles.card}>
          <Text style={styles.h} accessibilityRole="header">{MEET_TEXT.heading}</Text>
          {!meet.length ? <InfoNote tone="amber" text={MEET_TEXT.required} style={{ marginBottom: space.sm }} /> : null}
          {MEET_GENDERS.map((g) => <CheckRow key={g.value} label={g.label} checked={meet.includes(g.value)} onPress={() => chooseMeet(g.value)} />)}
          <Text style={[styles.small, { marginTop: space.sm }]}>{MEET_TEXT.note}</Text>
        </Card>
      ) : null}

      {s.modes.date ? (
        <Card style={styles.card}>
          <Text style={styles.h} accessibilityRole="header">Looking for</Text>
          {s.lookingFor === 'friendship' ? (
            <RadioRow label={intentLabel('friendship')} description={MATCHING_TEXT.friendship} selected onPress={() => {}} />
          ) : null}
          {OFFERED_INTENTS.map((i) => (
            <RadioRow key={i.value} label={i.label} description={i.text} selected={s.lookingFor === i.value} onPress={() => chooseType(i.value)} />
          ))}
          {flags.casual && s.casual.offered ? (
            <View style={styles.divided}>
              <RadioRow label="Casual" description={MATCHING_TEXT.casualRow} selected={isCasual} onPress={() => (isCasual ? null : setAgreement('casual'))} />
            </View>
          ) : null}
          {isCasual && !(flags.casual && s.casual.offered) ? <InfoNote tone="amber" text={MATCHING_TEXT.casualPaused} style={{ marginTop: space.xs }} /> : null}
          {isCasual ? (
            <Button title="Leave Casual" variant="ghost" size="sm" full={false} style={{ marginTop: space.sm }} onPress={() => { setLeaveError(null); setLeaving(''); }} />
          ) : null}
          {openShown ? (
            <View style={styles.divided}>
              <ToggleRow title="Open to casual" description={openOffered ? MATCHING_TEXT.openToCasual : MATCHING_TEXT.openToCasualPaused} value={s.openToCasual}
                onChange={(v) => (v ? (openOffered ? setAgreement('open') : undefined) : setStopOpen(true))} disabled={!openOffered && !s.openToCasual} last />
            </View>
          ) : null}
        </Card>
      ) : null}

      {s.modes.date ? (
        <Card style={styles.card}>
          <Text style={styles.h} accessibilityRole="header">Dealbreakers</Text>
          <Text style={styles.body}>{MATCHING_TEXT.dealbreakers}</Text>
          {dealbreakerKeys.map((k, i) => {
            const available = !!s.dealbreakerAvailable[k];
            const needsPreference = !available && k !== 'type';
            const last = i === dealbreakerKeys.length - 1;
            return (
              <View key={k} style={!last ? styles.rule : undefined}>
                <ToggleRow title={DEALBREAKER_TEXT[k].title} description={describe(k)} value={available && !!s.dealbreakers[k]} onChange={(v) => setDealbreaker(k, v)} disabled={!available} last />
                {needsPreference ? (
                  <TextLink title="Open Partner preferences" size={13} style={{ marginTop: -6, marginBottom: 8 }}
                    onPress={() => navigation.navigate('PreferencesEdit', { section: DEALBREAKER_TEXT[k].section })} />
                ) : null}
              </View>
            );
          })}
        </Card>
      ) : null}

      {work ? (
        <Card style={styles.card}>
          <Text style={styles.h} accessibilityRole="header">{WORK_TEXT.heading}</Text>
          <View style={s.modes.date ? styles.rule : undefined}>
            <ToggleRow title={WORK_TEXT.hideTitle} description={hideText} value={work.hideColleagues} onChange={(v) => setWork({ hideColleagues: v })} last />
          </View>
          {s.modes.date ? (
            <ToggleRow title={WORK_TEXT.confirmedTitle} description={confirmedText} value={work.confirmedOnly}
              onChange={(v) => setWork({ confirmedOnly: v })} disabled={!work.confirmed && !work.confirmedOnly} last />
          ) : null}
          {!work.confirmed ? (
            <TextLink title={work.confirmedOnly ? WORK_TEXT.confirmAgain : WORK_TEXT.confirmLink} size={13} style={{ marginTop: space.xs }}
              onPress={() => navigation.navigate('WorkEmail')} />
          ) : null}
        </Card>
      ) : null}

      {s.modes.friends ? <FriendsCard s={s} m={m} /> : null}

      {flags.activities ? (
        <Card padded={false} style={styles.card}>
          <ListRow icon="bicycle-outline" tint="green" title="Activities I enjoy" value={activitiesCount ? `${activitiesCount} of ${MAX_ACTIVITIES}` : 'None yet'} onPress={() => navigation.navigate('MatchingActivities')} />
          <ListRow icon="calendar-outline" tint="blue" title="Free this week" subtitle={s.availability ? `On until ${s.availability.endsLabel}` : 'Off'} onPress={() => navigation.navigate('FreeThisWeek')} last />
        </Card>
      ) : null}

      <Text style={styles.small}>{MATCHING_TEXT.footer}</Text>
      <TextLink title="How Looking for, Date and Friends work" size={13} onPress={() => navigation.navigate('Info', { slug: 'matching' })} style={{ marginTop: space.xs }} />

      <FriendsSheet visible={friendsSheet} s={s} onClose={() => setFriendsSheet(false)} onSave={turnOnFriends} />
      <Sheet visible={dateSheet} onClose={() => setDateSheet(false)} title="Turn on Date" maxWidth={520} focusTitle>
        <MeetChooser intro={MEET_TEXT.question} saveLabel="Turn on Date" onCancel={() => setDateSheet(false)} onSave={turnOnDate} />
      </Sheet>
      <CasualAgreementSheet choice={agreement} serverVersion={s.casual.consentVersion} onClose={() => setAgreement(null)} onDone={agreed} navigation={navigation} />
      <LeaveCasualDialog preselect={leaving} busy={busy} error={leaveError} onLeave={leave} onStay={() => setLeaving(null)} />
      <ConfirmDialog visible={stopOpen} title="Stop being open to casual?" message="Adults in Casual no longer see you. You stay in Date as before." confirmLabel="Stop" cancelLabel="Keep"
        onConfirm={stopOpenToCasual} onCancel={() => setStopOpen(false)} busy={busy} />
    </View>
  );
}

// ---------------- Activities I enjoy ----------------

export function MatchingActivities({ navigation }: any) {
  const m = useMatching();
  const toast = useToast();
  const back = useGoBack('MatchingSettings');
  const s = m.data;
  const [picked, setPicked] = useState<string[] | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The saved choices until the member changes something.
  const chosen = picked ?? s?.activities ?? [];
  const full = chosen.length >= MAX_ACTIVITIES;
  const toggle = (key: string) => {
    setError(null);
    setPicked(chosen.includes(key) ? chosen.filter((k) => k !== key) : full ? chosen : [...chosen, key]);
  };
  // Free this week can only use activities that are still chosen.
  const freeLeft = s?.availability ? s.availability.activities.filter((k) => chosen.includes(k)) : null;
  const save = async (confirmed = false) => {
    if (freeLeft && !freeLeft.length && !confirmed) { setConfirm(true); return; }
    setConfirm(false);
    setBusy(true);
    setError(null);
    try {
      await m.save({ activities: chosen }, { quiet: true });
      back();
    } catch (e) {
      setError(errorMessage(e));
      toast.show(errorMessage(e), 'error');
    } finally { setBusy(false); }
  };
  const paused = s && !s.features.activities;
  return (
    <SettingsPage active="matching" back="MatchingSettings" title="Activities I enjoy" subtitle="Choose up to 5. They show on your profile, help people suggest a plan, and can be used in Free this week."
      footer={s && !paused ? <View style={{ gap: 6 }}><FieldError text={error} /><Button title="Save" onPress={() => save()} loading={busy} /></View> : undefined}>
      {!s ? (m.loading ? <SkeletonList rows={5} /> : <ErrorState title="We couldn't load your activities." message={m.error} onRetry={m.reload} action="Try again" />)
        : paused ? <InfoNote text="Activities and Free this week are paused at the moment. Your choices are kept." />
        : (
          <View>
            <Text style={styles.count} accessibilityLiveRegion="polite">{chosen.length} of {MAX_ACTIVITIES} chosen</Text>
            {full ? <Text style={styles.small}>You have chosen 5. Untick one to choose another.</Text> : null}
            {ACTIVITY_GROUPS.map((g) => {
              const items = ACTIVITIES.filter((x) => x.group === g);
              return (
                <View key={g} style={{ marginTop: space.lg }}>
                  <SectionTitle title={g} style={{ marginBottom: space.sm }} />
                  <Card padded={false} style={{ paddingHorizontal: space.lg }}>
                    {items.map((x, i) => {
                      const on = chosen.includes(x.key);
                      return <CheckRow key={x.key} label={x.label} checked={on} onPress={() => toggle(x.key)} disabled={full && !on} boxed={false} style={i < items.length - 1 ? styles.rule : undefined} />;
                    })}
                  </Card>
                </View>
              );
            })}
          </View>
        )}
      <ConfirmDialog visible={confirm} title="This turns off Free this week. Continue?" message="None of its activities would be left." confirmLabel="Continue" cancelLabel="Cancel"
        onConfirm={() => save(true)} onCancel={() => setConfirm(false)} />
    </SettingsPage>
  );
}

// ---------------- Free this week ----------------

type FreeForm = { activities: string[]; days: FreeDays; showIn: ShowIn };

export function FreeThisWeek({ navigation }: any) {
  const m = useMatching();
  const toast = useToast();
  const s = m.data;
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<FreeForm>({ activities: [], days: 'any', showIn: 'both' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Friends counts only while it is switched on for everyone; the server checks the same (modesOn).
  const friendsWorks = (state: MatchingState) => state.modes.friends && state.features.friends;
  const bothModes = !!s && s.modes.date && friendsWorks(s);
  const onlyMode: ShowIn = s?.modes.date ? 'date' : 'friends';
  const noMode = !!s && !s.modes.date && !friendsWorks(s);
  const startForm = (state: MatchingState) => {
    const a = state.availability;
    const both = state.modes.date && friendsWorks(state);
    setForm({
      activities: a ? a.activities.filter((k) => state.activities.includes(k)) : [],
      days: a?.days || 'any',
      showIn: both ? (a?.showIn || 'both') : state.modes.date ? 'date' : 'friends',
    });
    setError(null);
  };
  // Only activities the member still has can be used: they can change on another screen.
  const stillOwn = (list: string[]) => (s ? list.filter((k) => s.activities.includes(k)) : list);
  const picked = stillOwn(form.activities);

  const toggle = (key: string) => {
    setError(null);
    setForm((f) => {
      const list = stillOwn(f.activities);
      return { ...f, activities: list.includes(key) ? list.filter((k) => k !== key) : list.length >= MAX_FREE_ACTIVITIES ? list : [...list, key] };
    });
  };
  const turnOn = async () => {
    if (!s) return;
    if (!picked.length) { setError('Choose at least one activity.'); return; }
    setBusy(true);
    setError(null);
    try {
      const r = await MatchingApi.setFreeThisWeek({ activities: picked, days: form.days, showIn: bothModes ? form.showIn : onlyMode });
      m.setData({ ...s, availability: r.availability });
      setEditing(false);
      toast.show('Free this week is on');
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'RATE_LIMITED' ? 'You have changed this a lot in the last hour. Please try again later.' : errorMessage(e));
    } finally { setBusy(false); }
  };
  const turnOff = async () => {
    if (!s) return;
    setBusy(true);
    try {
      await MatchingApi.clearFreeThisWeek();
      m.setData({ ...s, availability: null });
      setEditing(false);
      startForm({ ...s, availability: null });
      toast.show('Free this week is off');
    } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };

  let body: React.ReactNode;
  if (!s) {
    body = m.loading
      ? <Card><Skeleton height={18} width="60%" /><Skeleton height={14} style={{ marginTop: 12 }} /><Skeleton height={14} width="80%" style={{ marginTop: 8 }} /></Card>
      : <ErrorState title="We couldn't load Free this week." message={m.error} onRetry={m.reload} action="Try again" />;
  } else if (!s.features.activities) {
    body = <InfoNote text="Activities and Free this week are paused at the moment. Your choices are kept." />;
  } else if (noMode && !s.availability) {
    body = <InfoNote text={MATCHING_TEXT.freeNoMode} />;
  } else if (!s.activities.length) {
    body = <Card><EmptyState icon="bicycle-outline" title="Choose some activities first" text="Free this week uses the activities you enjoy." action="Choose activities" onAction={() => navigation.navigate('MatchingActivities')} /></Card>;
  } else if (s.availability && !editing) {
    const a = s.availability;
    body = (
      <Card>
        <Text style={styles.h} accessibilityRole="header">Free this week is on until {a.endsLabel}.</Text>
        <Text style={styles.body}>For {activitySentence(a.activities)}, {daysPhrase(a.days)}.</Text>
        <Text style={[styles.small, { marginTop: 4 }]}>Shown in {a.showIn === 'both' ? 'Date and Friends' : a.showIn === 'friends' ? 'Friends' : 'Date'}.</Text>
        <View style={styles.actions}>
          {!noMode ? <Button title="Change" variant="secondary" size="sm" full={false} onPress={() => { startForm(s); setEditing(true); }} /> : null}
          <Button title="Turn off now" variant="ghost" size="sm" full={false} onPress={turnOff} loading={busy} />
        </View>
      </Card>
    );
  } else {
    const own = s.activities.filter((k) => !!activityLabel(k));
    const full = picked.length >= MAX_FREE_ACTIVITIES;
    body = (
      <View>
        <Card style={styles.card}>
          <Text style={styles.h} accessibilityRole="header">What would you like to do?</Text>
          <Text style={styles.small}>Choose up to 3</Text>
          {own.map((k, i) => {
            const on = picked.includes(k);
            return <CheckRow key={k} label={activityLabel(k)} checked={on} onPress={() => toggle(k)} disabled={full && !on} boxed={false} style={i < own.length - 1 ? styles.rule : undefined} />;
          })}
        </Card>
        <Card style={styles.card}>
          <Text style={styles.h} accessibilityRole="header">Which days?</Text>
          {FREE_DAYS.map((d) => <RadioRow key={d.value} label={d.label} selected={form.days === d.value} onPress={() => setForm((f) => ({ ...f, days: d.value }))} />)}
        </Card>
        {bothModes ? (
          <Card style={styles.card}>
            <Text style={styles.h} accessibilityRole="header">Show in</Text>
            {SHOW_IN.map((o) => <RadioRow key={o.value} label={o.label} selected={form.showIn === o.value} onPress={() => setForm((f) => ({ ...f, showIn: o.value }))} />)}
          </Card>
        ) : null}
        <FieldError text={error} />
        {/* One under the other: side by side, "Turn on for 7 days" is cut short on phones. */}
        <View style={{ gap: 10, marginTop: space.sm }}>
          <Button title="Turn on for 7 days" onPress={turnOn} loading={busy} />
          {editing ? <Button title="Cancel" variant="ghost" onPress={() => { setEditing(false); setError(null); }} /> : null}
        </View>
      </View>
    );
  }
  return (
    <SettingsPage active="matching" back="MatchingSettings" title="Free this week" subtitle="Let people know you are free to meet this week, and for what. It turns itself off after 7 days. We never show a time or your exact location.">
      {body}
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: space.lg },
  h: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text, marginBottom: 8 },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.textSoft },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  label: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.text, marginTop: space.lg, marginBottom: 10 },
  count: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  err: { fontFamily: fonts.medium, fontSize: 12.5, lineHeight: 18, color: colors.danger, marginTop: 6 },
  pair: { flexDirection: 'row', gap: 12 },
  rule: { borderBottomWidth: 1, borderBottomColor: colors.border },
  divided: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: space.sm, paddingTop: space.md },
  bullet: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  bulletMark: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 21, color: colors.primary },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, marginTop: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: space.md },
});
