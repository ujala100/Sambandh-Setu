import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NotificationItem, Notifications as Api } from '../../api';
import { useLoad } from '../../hooks/useAsync';
import { useLiveRefresh } from '../../context/LiveContext';
import { colors, fonts, radius, space } from '../../theme';
import { EmptyState, ErrorState, Screen, SkeletonList, TextLink } from '../../ui';
import { timeAgo } from '../../utils/format';
import { FeatherIcon } from '../../pen/FeatherIcon';

const ICON: Record<string, [any, keyof typeof colors.tint]> = {
  request_received: ['heart-outline', 'pink'], request_accepted: ['people-outline', 'green'], message: ['chatbubble-ellipses-outline', 'blue'],
  stage_completed: ['infinite', 'purple'], stage_advanced: ['flag-outline', 'purple'], reflection_shared: ['eye-outline', 'purple'],
  connection_paused: ['pause-circle-outline', 'amber'], connection_resumed: ['play-circle-outline', 'green'],
  family_accepted: ['people-circle-outline', 'teal'], family_declined: ['people-circle-outline', 'slate'], verification_update: ['shield-checkmark-outline', 'green'],
  report_reviewed: ['flag-outline', 'green'], moderation_action: ['alert-circle-outline', 'amber'], appeal_decided: ['scale-outline', 'blue'],
  membership_intro: ['card-outline', 'pink'], membership_ending: ['card-outline', 'amber'], matchmaking_update: ['people-circle-outline', 'purple'],
  journey_invite: ['trail-sign-outline', 'purple'], journey_started: ['trail-sign-outline', 'green'],
  safety_update: ['shield-outline', 'teal'], safety_urgent: ['shield-half-outline', 'amber'],
};
/** Friend requests (payload mode "friends") carry no heart. */
const FRIENDS_ICON: Record<string, [any, keyof typeof colors.tint]> = {
  request_received: ['person-add-outline', 'green'], request_accepted: ['people-outline', 'green'],
};

export default function Notifications({ navigation }: any) {
  const { data, error, loading, reload, refreshing, refresh, setData } = useLoad(() => Api.list());
  useLiveRefresh((s) => s.notifications.latest, reload);

  const open = async (n: NotificationItem) => {
    if (!n.read) { Api.read(n.id).catch(() => {}); setData((d) => d && { ...d, items: d.items.map((i) => (i.id === n.id ? { ...i, read: true } : i)) }); }
    if (n.target === 'requests') navigation.navigate('Main', { screen: 'Connections', params: { tab: 'requests' } });
    else if (n.target === 'chat' && n.refId) navigation.navigate('ChatThread', { chatId: n.refId });
    else if ((n.target === 'journey' || n.target === 'connection') && n.refId) navigation.navigate('Journey', { connectionId: n.refId });
    else if (n.target === 'family') navigation.navigate('FamilyAccess');
    else if (n.target === 'verification') navigation.navigate('Verification');
    // A warning, a removal or a decision on a request for review: where the member can ask for a review.
    else if (n.target === 'appeal') navigation.navigate('Appeals', n.type === 'moderation_action' && n.refId ? { actionId: n.refId } : undefined);
    else if (n.target === 'safety') navigation.navigate('ReportSafety');
    // A private update from the safety team: read in the Safety Centre, never in the notification itself.
    else if (n.target === 'safety_centre') navigation.navigate('SafetyCentre');
    // For the team: an urgent incident waiting in Flags & cases.
    else if (n.target === 'admin_cases') navigation.navigate('Admin', { section: 'cases' });
    else if (n.target === 'membership') navigation.navigate('Membership');
    else if (n.target === 'matchmaking') navigation.navigate('Matchmaking');
    // Pen: by handle and publication, never by account.
    else if (n.target === 'pen_author' && (n.payload?.handle || n.refId)) navigation.navigate('PenAuthor', { handle: n.payload?.handle || n.refId });
    else if (n.target === 'pen_publication' && n.refId) navigation.navigate('PenPublication', { slug: n.refId });
    else if (n.target === 'pen_connections') navigation.navigate('PenPeople', { tab: 'connections' });
    else if (n.target === 'pen_invitations') navigation.navigate('PenInvitations');
    // Events & Competitions in Pen: the event itself when the update is about one.
    else if (n.target === 'pen_events') navigation.navigate(n.payload?.instanceId ? 'PenEvent' : 'PenEvents', n.payload?.instanceId ? { id: n.payload.instanceId } : undefined);
    else if (n.target === 'pen_event_reviews') navigation.navigate('PenEventReviews');
  };

  const readAll = async () => {
    await Api.readAll().catch(() => {});
    setData((d) => d && { ...d, unread: 0, items: d.items.map((i) => ({ ...i, read: true })) });
  };

  return (
    <Screen title="Notifications" subtitle="Updates about your requests, connections and journey." back="Main" refreshing={refreshing} onRefresh={refresh} maxWidth={760}
      headerRight={data?.unread ? <TextLink title="Mark all read" size={13} onPress={readAll} /> : undefined}>
      {loading && !data ? <SkeletonList rows={5} /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data?.items.length ? (
        <EmptyState icon="notifications-outline" tint="blue" title="No notifications yet" text="When someone shows interest, accepts your request or moves your journey forward, you'll see it here." />
      ) : (
        <View style={styles.list}>
          {data.items.map((n, i) => {
            const [icon, tint] = (n.payload?.mode === 'friends' ? FRIENDS_ICON[n.type] : undefined) || ICON[n.type] || ['notifications-outline', 'blue'];
            return (
              <Pressable key={n.id} onPress={() => open(n)} accessibilityRole="button" accessibilityLabel={`${n.read ? '' : 'Unread. '}${n.title}. ${n.body}`}
                style={({ hovered }: any) => [styles.row, i > 0 && styles.border, !n.read && { backgroundColor: '#F5F9FF' }, hovered && { backgroundColor: colors.bg }]}>
                {n.type.startsWith('pen_') || n.type === 'utsav_update' ? (
                  <View style={[styles.icon, { backgroundColor: colors.tint.green.bg }]}><FeatherIcon size={19} color={colors.tint.green.fg} /></View>
                ) : <View style={[styles.icon, { backgroundColor: colors.tint[tint].bg }]}><Ionicons name={icon} size={19} color={colors.tint[tint].fg} /></View>}
                <View style={{ flex: 1 }}>
                  <Text style={[styles.title, !n.read && { fontFamily: fonts.bold }]}>{n.title}</Text>
                  <Text style={styles.body}>{n.body}</Text>
                  <Text style={styles.time}>{timeAgo(n.createdAt)}</Text>
                </View>
                {!n.read ? <View style={styles.dot} /> : null}
              </Pressable>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { backgroundColor: '#fff', borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: space.lg },
  border: { borderTopWidth: 1, borderTopColor: colors.border },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted, marginTop: 2 },
  time: { fontFamily: fonts.regular, fontSize: 12, color: colors.faint, marginTop: 4 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.primary, marginTop: 6 },
});
