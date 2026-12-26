import React, { useEffect, useMemo, useState } from 'react';
import { ariaCurrent } from '../ui/a11y';
import { AccessibilityInfo, Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ActivityRef, Connections as ConnApi, FreeThisWeekCard, MatchingMode, Person, People as PeopleApi, Requests, Safety, assetUrl, errorMessage } from '../api';
import { useFeature } from '../context/LiveContext';
import { MATCHING_TEXT, activityLabel, activityRefsSentence, freeThisWeekLine } from '../content/matching';
import { colors, fonts, radius, shadow, space } from '../theme';
import { useLayout } from '../hooks/useLayout';
import { Avatar, Button, ConfirmDialog, IconButton, IconName, InfoNote, SelectField, Sheet, Tag, TextField, TextLink, useToast } from '../ui';
import { nameAge } from '../utils/format';

export function VerifiedTick({ size = 16 }: { size?: number }) {
  return <Ionicons name="checkmark-circle" size={size} color={colors.primary} accessibilityLabel="Verified" />;
}

export function Meta({ icon, text, lines = 1 }: { icon: IconName; text?: string; lines?: number }) {
  if (!text) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: lines > 1 ? 'flex-start' : 'center', gap: 6, marginTop: 3 }}>
      <Ionicons name={icon} size={13} color={colors.muted} style={lines > 1 ? { marginTop: 2 } : undefined} />
      <Text style={styles.meta} numberOfLines={lines}>{text}</Text>
    </View>
  );
}

/**
 * "Enjoys hiking or trekking, board games and coffee or chai" and "Free this week: a walk, coffee or
 * chai · at the weekend": two plain lines on cards (3.7). Nothing while activities are switched off.
 */
export function ActivityLines({ p, lines = 2 }: { p: { activities?: ActivityRef[]; freeThisWeek?: FreeThisWeekCard | null }; lines?: number }) {
  const on = useFeature('activities');
  if (!on) return null;
  const enjoys = p.activities?.length ? `Enjoys ${activityRefsSentence(p.activities)}` : '';
  const free = p.freeThisWeek ? `Free this week: ${freeThisWeekLine(p.freeThisWeek)}` : '';
  if (!enjoys && !free) return null;
  return (
    <>
      <Meta icon="bicycle-outline" text={enjoys} lines={lines} />
      <Meta icon="calendar-outline" text={free} lines={lines} />
    </>
  );
}

/** Spoken form of the reasons, for labels of whole cards and rows. */
export const reasonsLabel = (reasons?: string[]) => (reasons && reasons.length ? `Why this profile appears: ${reasons.join('. ')}.` : '');

/**
 * "Why this profile appears": plain reasons from what both people show on their profiles
 * ("You both value Honesty"). Never a score, a percentage or a prediction.
 */
export function Reasons({ reasons, compact, title = 'Why this profile appears' }: { reasons?: string[]; compact?: boolean; title?: string }) {
  if (!reasons || !reasons.length) return null;
  if (compact) {
    return (
      <View style={styles.reasonLine} accessibilityLabel={`${title}: ${reasons.join('. ')}`}>
        <Ionicons name="information-circle-outline" size={14} color={colors.primary} />
        <Text style={styles.reasonText} numberOfLines={2}>{reasons.slice(0, 2).join(' · ')}</Text>
      </View>
    );
  }
  return (
    <View style={styles.reasonBox} accessible accessibilityLabel={`${title}: ${reasons.join('. ')}`}>
      <Text style={styles.reasonHead}>{title.toUpperCase()}</Text>
      {reasons.slice(0, 3).map((r) => (
        <View key={r} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
          <Ionicons name="checkmark-circle" size={14} color={colors.primary} />
          <Text style={styles.reasonText}>{r}</Text>
        </View>
      ))}
    </View>
  );
}

/** How suggestions are ordered and explained, in plain words (opened from Discover). */
export function SuggestionsInfo({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  // Casual is named only while it is switched on.
  const casualOn = useFeature('casual_mode');
  return (
    <Sheet visible={visible} onClose={onClose} title="How suggestions work" maxWidth={480}>
      <ScrollView style={{ maxHeight: 420 }}>
      <Text style={styles.infoText}>In Recommended order, people come first when you fit each other's partner preferences and share values, interests, lifestyle, languages, location or what you are looking for. Recent activity, a complete profile, a verified identity, the profiles you viewed, saved, skipped or showed interest in, and the choices of members who showed interest in the same people as you also count. Newer members and people with fewer waiting requests get a fair share of places, and similar profiles are spread out.</Text>
      <Text style={styles.infoText}>Date and Friends are separate. In Date you see people looking for something close to what you are looking for{casualOn ? ', and people in Casual are shown only to others in Casual' : ''}. Dealbreakers work both ways. Activities you share and Free this week can bring people forward too. Friends suggestions use your Friends choices, interests, values, activities, languages and city, never your dating details.</Text>
      <Text style={styles.infoText}>The reasons on a profile only mention things you both show on your profiles. They describe what you have in common. They are not a compatibility score or a prediction, and only you can decide whether someone is right for you.</Text>
      <Text style={styles.infoText}>Discover only shows adults who finished their profile and whose privacy settings include you. It leaves out people you blocked or who blocked you, people you already have a request or connection with, people who declined your interest, and people you marked Not interested. You can bring back anyone you skipped from Saved, under Not interested.</Text>
      </ScrollView>
      <Button title="Close" variant="ghost" onPress={onClose} style={{ marginTop: space.md }} />
    </Sheet>
  );
}

/** Shown right after "Not interested": what happened, with Undo and the full list. */
export function SkippedNotice({ name, onUndo, busy, onDismiss, onOpenList }: { name: string; onUndo: () => void; busy?: boolean; onDismiss?: () => void; onOpenList?: () => void }) {
  const message = `You marked ${name} as not interested. They won't appear in your Discover. Nobody is told.`;
  // Android and web read the live region; iOS needs an announcement.
  useEffect(() => { if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(`${message} Undo is available.`); }, [message]);
  return (
    <View style={styles.notice} accessibilityLiveRegion="polite">
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <Ionicons name="eye-off-outline" size={18} color={colors.textSoft} style={{ marginTop: 1 }} />
        <Text style={styles.noticeText}>{message}</Text>
        {onDismiss ? <IconButton icon="close" label="Dismiss this message" size={32} color={colors.muted} onPress={onDismiss} style={{ marginTop: -10, marginRight: -8 }} /> : null}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginTop: 8 }}>
        <Button title="Undo" icon="arrow-undo-outline" variant="outline" size="sm" full={false} onPress={onUndo} loading={busy} accessibilityLabel={`Undo. Show ${name} in Discover again`} />
        {onOpenList ? <TextLink title="Profiles you skipped" onPress={onOpenList} size={13.5} /> : null}
      </View>
    </View>
  );
}

/** The tags on a card: interests, and in Friends values as well, each once. */
const cardTags = (p: Person, friends: boolean) => [...new Set(friends ? [...(p.interests || []), ...(p.values || [])] : p.interests || [])].slice(0, 4);

/** The main button of a card, by mode: interest in Date, a friend request in Friends. */
const requestButton = (p: Person, mode: MatchingMode, sent?: boolean) => (mode === 'friends'
  ? { title: sent ? 'Request sent' : 'Send friend request', icon: (sent ? 'checkmark' : 'person-add-outline') as IconName, label: sent ? `Friend request sent to ${p.name}` : `Send a friend request to ${p.name}` }
  : { title: sent ? 'Interest Sent' : 'Express Interest', icon: (sent ? 'checkmark' : 'heart') as IconName, label: sent ? `Interest sent to ${p.name}` : `Express interest in ${p.name}` });

/**
 * Large Discover card (App "connection main - discover"). In Friends it never shows profession,
 * education or anything else from the dating profile, and `bio` is About me for friends.
 */
export function DiscoverCard({ p, onView, onInterest, onBookmark, onSkip, sent, mode = 'date' }: { p: Person; onView: () => void; onInterest: () => void; onBookmark: () => void; onSkip?: () => void; sent?: boolean; mode?: MatchingMode }) {
  const friends = mode === 'friends';
  const main = requestButton(p, mode, sent);
  const tags = cardTags(p, friends);
  // Equal halves where both labels fit (phones 390 wide and up). On 360-wide phones each button takes
  // the room its label needs, so "Express Interest" is not cut short; below 280 they stack.
  // "Send friend request" is longer, so Friends needs more room for each.
  const [buttonsWidth, setButtonsWidth] = useState(0);
  const [equalAt, labelAt] = friends ? [372, 300] : [324, 280];
  const fit = !buttonsWidth || buttonsWidth >= equalAt ? 'equal' : buttonsWidth >= labelAt ? 'label' : 'stack';
  const cell = fit === 'equal' ? { flex: 1 } : fit === 'label' ? { flexGrow: 1, flexBasis: 'auto' as const } : undefined;
  return (
    <View style={styles.big}>
      <Pressable onPress={onView} accessibilityRole="button" accessibilityLabel={`View ${p.name}'s profile`}>
        {p.photoUrl ? <Image source={{ uri: assetUrl(p.photoUrl) }} style={styles.bigPhoto} resizeMode="cover" accessibilityLabel={`${p.name}'s photo`} /> : (
          <View style={[styles.bigPhoto, styles.noPhoto]}><Text style={styles.initial}>{p.name.slice(0, 1)}</Text><Text style={styles.noPhotoText}>No photo shared yet</Text></View>
        )}
      </Pressable>
      <IconButton icon={p.bookmarked ? 'bookmark' : 'bookmark-outline'} label={p.bookmarked ? `Remove ${p.name} from Saved` : `Save ${p.name} for later`} color={colors.primary} bg="#fff" size={36} onPress={onBookmark} style={styles.bookmark} />
      <View style={{ padding: space.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={styles.bigName}>{nameAge(p)}</Text>
          {p.verified ? <VerifiedTick /> : null}
          {p.online ? <View style={styles.onlineDot} accessibilityLabel="Online" /> : null}
        </View>
        {!friends ? <Text style={styles.sub}>{[p.profession, p.location?.split(',')[0]].filter(Boolean).join(' · ')}</Text> : null}
        {!friends ? <Meta icon="school-outline" text={p.education} /> : null}
        <Meta icon="location-outline" text={p.location} />
        <ActivityLines p={p} />
        {p.bio ? <Text style={styles.quote} numberOfLines={3}>“{p.bio}”</Text> : null}
        {tags.length ? <View style={styles.tags}>{tags.map((t) => <Tag key={t} label={t} />)}</View> : null}
        <Reasons reasons={p.reasons} />
        <View onLayout={(e) => setButtonsWidth(Math.round(e.nativeEvent.layout.width))} style={{ flexDirection: fit === 'stack' ? 'column' : 'row', gap: 10, marginTop: space.md }}>
          <View style={cell}><Button title={friends ? 'View profile' : 'View Profile'} variant="outline" size="sm" onPress={onView} accessibilityLabel={`View ${p.name}'s profile`} /></View>
          <View style={cell}><Button title={main.title} icon={main.icon} size="sm" onPress={onInterest} disabled={sent} accessibilityLabel={main.label} /></View>
        </View>
        {onSkip ? <Button title="Not interested" icon="eye-off-outline" variant="text" size="sm" full={false} onPress={onSkip} accessibilityLabel={`Not interested in ${p.name}. Hide from Discover`} style={{ alignSelf: 'center', marginTop: 6 }} /> : null}
      </View>
    </View>
  );
}

/** Compact Discover row (Web "Connections - Discover" list). Friends rows leave out the profession. */
export function DiscoverRow({ p, selected, onSelect, onView, onInterest, onBookmark, onSkip, sent, mode = 'date' }: { p: Person; selected?: boolean; onSelect: () => void; onView: () => void; onInterest: () => void; onBookmark: () => void; onSkip?: () => void; sent?: boolean; mode?: MatchingMode }) {
  const friends = mode === 'friends';
  const main = requestButton(p, mode, sent);
  const tags = cardTags(p, friends);
  // In a narrow column (small laptop windows, a phone's desktop site) "Not interested" goes under the
  // two buttons, as on the large card, instead of the button labels being cut short. "Send friend
  // request" needs more room again, so in a very narrow column the two buttons stack.
  const [buttonsWidth, setButtonsWidth] = useState(0);
  // Measured with Inter: inline, Friends needs about 520 pixels ("Send friend request" is the longest
  // label) and Date about 474; the two Friends buttons side by side need about 367.
  const narrow = !!buttonsWidth && buttonsWidth < (friends ? 524 : 480);
  const stack = friends && !!buttonsWidth && buttonsWidth < 370;
  const skip = onSkip ? <Button title="Not interested" icon="eye-off-outline" variant="text" size="sm" full={false} onPress={onSkip} accessibilityLabel={`Not interested in ${p.name}. Hide from Discover`} style={narrow ? { alignSelf: 'center', marginTop: 6 } : undefined} /> : null;
  return (
    <Pressable onPress={onSelect} accessibilityRole="button" accessibilityLabel={`${nameAge(p)}. ${reasonsLabel(p.reasons)} Show details`} {...ariaCurrent(!!selected, 'true')} style={({ hovered }: any) => [styles.row, selected && styles.rowOn, hovered && !selected && { borderColor: colors.primaryLine }]}>
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <Avatar uri={p.photoUrl} name={p.name} size={64} rounded online={p.online} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={styles.rowName}>{nameAge(p)}</Text>
            {p.verified ? <VerifiedTick size={15} /> : null}
          </View>
          <Meta icon="location-outline" text={p.location} />
          {!friends ? <Meta icon="briefcase-outline" text={p.profession} /> : null}
          <ActivityLines p={p} lines={1} />
          {p.bio ? <Text style={styles.rowQuote} numberOfLines={1}>“{p.bio}”</Text> : null}
          {tags.length ? <View style={[styles.tags, { marginTop: 8 }]}>{tags.map((t) => <Tag key={t} label={t} />)}</View> : null}
          <Reasons reasons={p.reasons} compact />
        </View>
        <IconButton icon={p.bookmarked ? 'bookmark' : 'bookmark-outline'} label={p.bookmarked ? `Remove ${p.name} from Saved` : `Save ${p.name} for later`} color={colors.primary} size={34} onPress={onBookmark} />
      </View>
      <View onLayout={(e) => setButtonsWidth(Math.round(e.nativeEvent.layout.width))} style={{ flexDirection: stack ? 'column' : 'row', gap: 10, marginTop: 12 }}>
        {narrow ? null : skip}
        <View style={stack ? undefined : { flex: 1 }}><Button title={friends ? 'View profile' : 'View Profile'} variant="outline" size="sm" onPress={onView} accessibilityLabel={`View ${p.name}'s profile`} /></View>
        <View style={stack ? undefined : { flex: 1 }}><Button title={main.title} icon={main.icon} size="sm" onPress={onInterest} disabled={sent} accessibilityLabel={main.label} /></View>
      </View>
      {narrow ? skip : null}
    </Pressable>
  );
}

export type MenuAction = { label: string; icon: IconName; onPress: () => void; danger?: boolean };

/** "⋮" menu as a bottom sheet / dialog. */
export function ActionMenu({ actions, label = 'More options', size = 36 }: { actions: MenuAction[]; label?: string; size?: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton icon="ellipsis-vertical" label={label} size={size} color={colors.muted} onPress={() => setOpen(true)} />
      <Sheet visible={open} onClose={() => setOpen(false)} title="Options" maxWidth={380}>
        {actions.map((a) => (
          <Pressable key={a.label} onPress={() => { setOpen(false); setTimeout(a.onPress, 50); }} accessibilityRole="menuitem"
            style={({ hovered }: any) => [styles.menuItem, hovered && { backgroundColor: colors.bg }]}>
            <Ionicons name={a.icon} size={20} color={a.danger ? colors.dangerStrong : colors.textSoft} />
            <Text style={[styles.menuText, a.danger && { color: colors.dangerStrong }]}>{a.label}</Text>
          </Pressable>
        ))}
      </Sheet>
    </>
  );
}

/** Block confirmation + call, shared by profile, chat and request menus. */
export function useBlock(onDone?: () => void) {
  const toast = useToast();
  const [target, setTarget] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const dialog = (
    <ConfirmDialog visible={!!target} destructive icon="ban-outline" title={`Block ${target?.name}?`}
      message="You won't see each other anywhere on Sambandh. Pending requests are withdrawn and an active connection is paused. You can unblock later from Settings."
      confirmLabel="Block" busy={busy} onCancel={() => setTarget(null)}
      onConfirm={async () => {
        if (!target) return;
        setBusy(true);
        try { await Safety.block(target.id); toast.show(`${target.name} has been blocked`); setTarget(null); onDone?.(); } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
      }} />
  );
  return { ask: (id: string, name: string) => setTarget({ id, name }), dialog };
}

export function useBookmark() {
  const toast = useToast();
  return async (p: Person, update: (on: boolean) => void) => {
    const on = !p.bookmarked;
    update(on);
    try { await PeopleApi.bookmark(p.id, on, p.mode); toast.show(on ? 'Saved for later. Only you can see your Saved list.' : 'Removed from Saved', 'info'); } catch (e) { update(!on); toast.show(errorMessage(e), 'error'); }
  };
}

export type RequestTarget = { id: string; name: string; activities?: ActivityRef[]; freeThisWeek?: FreeThisWeekCard | null };

/**
 * "Send interest to {name}" in Date, "Send a friend request to {name}" in Friends (3.9): an optional
 * note and, while activities are on, one of their activities to suggest as a plan. Errors stay in the
 * sheet, next to the field they belong to or under the button, and nothing typed is lost.
 */
export function SendRequestSheet({ target, mode, onClose, onSent }: { target: RequestTarget | null; mode: MatchingMode; onClose: () => void; onSent: (target: RequestTarget, r: { id: string; mode?: MatchingMode }) => void }) {
  const activitiesOn = useFeature('activities');
  const [note, setNote] = useState('');
  const [activity, setActivity] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ message?: string; activity?: string; form?: string }>({});
  // Each time the sheet opens, for anyone, it starts empty.
  const [openFor, setOpenFor] = useState(target?.id);
  if (openFor !== target?.id) {
    setOpenFor(target?.id);
    if (target) { setNote(''); setActivity(''); setErrors({}); }
  }
  const friends = mode === 'friends';
  // Their activities and their Free this week activities, each once.
  const options = useMemo(() => {
    const seen = new Set<string>();
    return [...(target?.activities || []), ...(target?.freeThisWeek?.activities || [])].filter((a) => a?.key && !seen.has(a.key) && (seen.add(a.key), true));
  }, [target]);
  const send = async () => {
    if (!target || busy) return;
    setBusy(true);
    setErrors({});
    try {
      const r = await Requests.send(target.id, note.trim() || undefined, mode, activitiesOn && activity ? activity : undefined);
      onSent(target, r);
    } catch (e: any) {
      const field = String(e?.field || '');
      if (field === 'message') setErrors({ message: errorMessage(e) });
      else if (field === 'activity') setErrors({ activity: errorMessage(e) });
      else setErrors({ form: errorMessage(e) });
    } finally { setBusy(false); }
  };
  return (
    <Sheet visible={!!target} onClose={busy ? () => undefined : onClose} title={target ? (friends ? `Send a friend request to ${target.name}` : `Send interest to ${target.name}`) : undefined} maxWidth={480}>
      <TextField label="Add a note" optional value={note} onChangeText={(t) => { setNote(t.slice(0, 300)); if (errors.message) setErrors((x) => ({ ...x, message: undefined })); }}
        multiline counter={300} error={errors.message} helper={friends ? MATCHING_TEXT.friendRequestHelper : undefined} />
      {activitiesOn && options.length ? (
        <SelectField label="Suggest an activity" optional value={activity} error={errors.activity} placeholder="No suggestion"
          onChange={(v) => { setActivity(v); if (errors.activity) setErrors((x) => ({ ...x, activity: undefined })); }}
          options={[{ value: '', label: 'No suggestion' }, ...options.map((a) => ({ value: a.key, label: activityLabel(a.key) || a.label }))]} />
      ) : null}
      <View style={{ gap: 10 }}>
        <Button title={friends ? 'Send friend request' : 'Send interest'} onPress={send} loading={busy} />
        <Button title="Cancel" variant="ghost" onPress={onClose} disabled={busy} />
      </View>
      {errors.form ? <View accessibilityLiveRegion="polite"><InfoNote tone="red" icon="alert-circle" text={errors.form} style={{ marginTop: space.md }} /></View> : null}
    </Sheet>
  );
}

/** What closing a connection (unmatching) does, in the words every close dialog uses. */
export const CLOSE_CONNECTION_MESSAGE = 'The chat and your journey end for both of you, and neither of you can read or send messages in it again. They are not notified and no reason is shown. Only you can send interest again later.';

/** "Close connection" (unmatch) confirmation + call, shared by the chat and profile screens. */
export function useCloseConnection(onDone?: () => void) {
  const toast = useToast();
  const [target, setTarget] = useState<{ connectionId: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const dialog = (
    <ConfirmDialog visible={!!target} destructive icon="close-circle-outline" title={`Close your connection with ${target?.name}?`}
      message={CLOSE_CONNECTION_MESSAGE} confirmLabel="Close connection" busy={busy} onCancel={() => setTarget(null)}
      onConfirm={async () => {
        if (!target) return;
        setBusy(true);
        try { await ConnApi.close(target.connectionId); toast.show(`Your connection with ${target.name} is closed`, 'info'); setTarget(null); onDone?.(); } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
      }} />
  );
  return { ask: (connectionId: string, name: string) => setTarget({ connectionId, name }), dialog };
}

export function PersonLine({ p, right, onPress, subtitle, extra }: { p: Person; right?: React.ReactNode; onPress?: () => void; subtitle?: string; extra?: React.ReactNode }) {
  const { wide } = useLayout();
  return (
    <View style={styles.line}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${nameAge(p)}. View profile`} style={{ flexDirection: 'row', flex: 1, gap: 12, alignItems: 'center' }}>
        <Avatar uri={p.photoUrl} name={p.name} size={wide ? 58 : 52} rounded={wide} online={p.online} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Text style={styles.rowName}>{nameAge(p)}</Text>{p.verified ? <VerifiedTick size={15} /> : null}</View>
          <Meta icon="location-outline" text={p.location} />
          {subtitle ? <Meta icon="briefcase-outline" text={subtitle} /> : null}
          {extra}
        </View>
      </Pressable>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  meta: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted, flexShrink: 1 },
  big: { backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', ...shadow.card },
  bigPhoto: { width: '100%' as any, height: 260, backgroundColor: colors.primarySoft },
  noPhoto: { alignItems: 'center', justifyContent: 'center', height: 110, flexDirection: 'row', gap: 12 },
  initial: { fontFamily: fonts.bold, fontSize: 40, color: colors.primary },
  noPhotoText: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted },
  bookmark: { position: 'absolute', top: 10, right: 10, ...shadow.card },
  bigName: { fontFamily: fonts.bold, fontSize: 20, color: colors.text },
  sub: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.textSoft, marginTop: 2 },
  quote: { fontFamily: fonts.regular, fontStyle: 'italic', fontSize: 13.5, lineHeight: 20, color: colors.textSoft, marginTop: 10 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  onlineDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.online },
  row: { backgroundColor: '#fff', borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 16, ...shadow.card },
  rowOn: { borderColor: colors.primary, borderWidth: 1.5 },
  rowName: { fontFamily: fonts.semibold, fontSize: 15.5, color: colors.text },
  rowQuote: { fontFamily: fonts.regular, fontStyle: 'italic', fontSize: 12.5, color: colors.textSoft, marginTop: 6 },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingHorizontal: 8, borderRadius: radius.sm },
  menuText: { fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  reasonBox: { marginTop: 12, backgroundColor: colors.bgTint, borderRadius: radius.card, padding: 10, borderWidth: 1, borderColor: colors.border },
  reasonHead: { fontFamily: fonts.semibold, fontSize: 10.5, letterSpacing: 0.8, color: colors.muted },
  reasonLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  reasonText: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.textSoft, flexShrink: 1 },
  infoText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.textSoft, marginBottom: 10 },
  notice: { backgroundColor: colors.bgTint, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, padding: 12 },
  noticeText: { flex: 1, fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 19, color: colors.text },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 14, ...shadow.card },
});
