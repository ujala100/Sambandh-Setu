import React, { useState } from 'react';
import { View } from 'react-native';
import { LIMIT_REACHED, MEMBERSHIP_REQUIRED, MatchingMode, People, PersonProfile as P, Requests, errorMessage } from '../../api';
import { LimitReached, MembershipNeeded, limitPeriod } from '../../components/MembershipNeeded';
import { useLoad } from '../../hooks/useAsync';
import { useLayout } from '../../hooks/useLayout';
import { space } from '../../theme';
import { Button, ButtonRow, Card, ErrorState, IconButton, InfoNote, Loading, Screen, Txt, useToast } from '../../ui';
import { FriendsProfileDetail, ProfileDetail } from '../../components/ProfileDetail';
import { ActionMenu, RequestTarget, SendRequestSheet, SkippedNotice, useBlock, useCloseConnection } from '../../components/People';
import { formatDate, nameAge } from '../../utils/format';

/** Where a new connection opens: the Setu journey, or the chat for friends and casual connections. */
export const openConnection = (navigation: any, r: { connectionId: string; chatId?: string | null; kind?: string | null }) => {
  if (r.kind && r.kind !== 'setu' && r.chatId) navigation.navigate('ChatThread', { chatId: r.chatId });
  else navigation.navigate('Journey', { connectionId: r.connectionId });
};

/**
 * Actions for another member, depending on the relationship. "Not Interested" keeps the profile
 * open with an Undo; `onSkipped` lets a list (Discover) show its own Undo as well. `stacked` puts a
 * pair of buttons one above the other, the main one first: the side panel of a wide window is too
 * narrow for "Not Interested" and "Interested" side by side. The profile's `mode` decides the words:
 * interest in Date, a friend request in Friends.
 */
export function usePersonActions(p: P | null | undefined, after: () => void, navigation: any, { onSkipped, stacked = false }: { onSkipped?: (p: P) => void; stacked?: boolean } = {}) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [sendTo, setSendTo] = useState<RequestTarget | null>(null);
  const run = async (key: string, fn: () => Promise<any>, msg?: string) => {
    setBusy(key);
    try { await fn(); if (msg) toast.show(msg); after(); return true; } catch (e) { toast.show(errorMessage(e), 'error'); return false; } finally { setBusy(null); }
  };
  const block = useBlock(() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Main'));
  const close = useCloseConnection(after);
  const mode: MatchingMode = p?.mode === 'friends' ? 'friends' : 'date';
  const friends = mode === 'friends';
  const dialog = (
    <>
      {block.dialog}{close.dialog}
      <SendRequestSheet target={sendTo} mode={mode} onClose={() => setSendTo(null)}
        onSent={(t) => { setSendTo(null); toast.show(friends ? `Friend request sent to ${t.name}` : `Interest sent to ${t.name}`); after(); }} />
    </>
  );
  if (!p) return { bar: null, menu: null, dialog };
  // "Send friend request" is too long to share a phone's width with "Not Interested", so Friends stacks.
  const pair = (secondary: React.ReactNode, main: React.ReactNode, stack = stacked) => (
    stack ? <View style={{ gap: 10 }}>{main}{secondary}</View> : <ButtonRow>{secondary}{main}</ButtonRow>
  );

  let bar: React.ReactNode = null;
  if (p.relation === 'none' || p.relation === 'closed') {
    const skip = async () => { if (await run('skip', () => People.skip(p.id, mode))) onSkipped?.(p); };
    const undo = () => run('unskip', () => People.unskip(p.id), `${p.name} can appear in your Discover again`);
    const blocked = p.canSendInterest === false;
    bar = (
      <View style={{ gap: 10 }}>
        {p.relation === 'closed' ? <InfoNote icon="close-circle-outline" text={`Your connection with ${p.name} was closed${p.closedAt ? ` on ${formatDate(p.closedAt)}` : ''}. The chat has ended for both of you.`} /> : null}
        {blocked && p.interestNote ? <InfoNote icon="information-circle-outline" text={p.interestNote} /> : null}
        {p.skipped && !onSkipped ? <SkippedNotice name={p.name} onUndo={undo} busy={busy === 'unskip'} onOpenList={() => navigation.navigate('Main', { screen: 'Connections', params: { tab: 'saved', list: 'skipped' } })} /> : null}
        {pair(
          !p.skipped ? <Button title="Not Interested" variant="outline" icon="eye-off-outline" onPress={skip} loading={busy === 'skip'} accessibilityLabel={`Not interested in ${p.name}. Hide from Discover`} /> : null,
          !blocked ? (friends
            ? <Button title="Send friend request" onPress={() => setSendTo(p)} accessibilityLabel={`Send a friend request to ${p.name}`} />
            : <Button title="Interested" icon="heart" onPress={() => setSendTo(p)} accessibilityLabel={`Express interest in ${p.name}`} />) : null,
          stacked || friends,
        )}
      </View>
    );
  } else if (p.relation === 'request_received' && p.requestId) {
    bar = pair(
        <Button title="Decline" variant="outline" onPress={() => run('decline', () => Requests.decline(p.requestId!), 'Request declined')} loading={busy === 'decline'} />,
        <Button title="Accept" icon="checkmark" onPress={() => run('accept', async () => { const r = await Requests.accept(p.requestId!); openConnection(navigation, r); }, friends ? 'You are now connected as friends.' : `You and ${p.name} are now connected`)} loading={busy === 'accept'} />,
    );
  } else if (p.relation === 'request_sent' && p.requestId) {
    bar = (
      <View style={{ gap: 10 }}>
        <InfoNote icon="time-outline" text={friends ? `Friend request sent. Waiting for ${p.name} to respond.` : `Interest sent. Waiting for ${p.name} to respond.`} />
        <Button title={friends ? 'Withdraw request' : 'Withdraw Interest'} variant="outline" onPress={() => run('withdraw', () => Requests.withdraw(p.requestId!), friends ? 'Friend request withdrawn' : 'Interest withdrawn')} loading={busy === 'withdraw'} />
      </View>
    );
  } else if (p.relation === 'connected' && p.kind && p.kind !== 'setu') {
    // Friends and casual connections have no stages: Message comes first, and the connection page
    // is where either of you can suggest starting the Setu journey.
    // One under the other: side by side on a phone, "Your connection" is cut short.
    bar = pair(
        p.connectionId ? <Button title="Your connection" variant="outline" onPress={() => navigation.navigate('Journey', { connectionId: p.connectionId })} /> : null,
        p.chatId ? <Button title="Message" icon="chatbubble-ellipses-outline" onPress={() => navigation.navigate('ChatThread', { chatId: p.chatId })} /> : null,
        true,
    );
  } else if (p.relation === 'connected') {
    // One under the other: side by side on a phone, "Continue Journey" is cut short.
    bar = pair(
        p.chatId ? <Button title="Message" variant="outline" icon="chatbubble-ellipses-outline" onPress={() => navigation.navigate('ChatThread', { chatId: p.chatId })} /> : null,
        p.connectionId ? <Button title="Continue Journey" arrow onPress={() => navigation.navigate('Journey', { connectionId: p.connectionId })} /> : null,
        true,
    );
  }
  const menu = (
    <ActionMenu actions={[
      { label: p.bookmarked ? 'Remove from Saved' : 'Save for later', icon: p.bookmarked ? 'bookmark' : 'bookmark-outline', onPress: () => run('bm', () => People.bookmark(p.id, !p.bookmarked, mode), p.bookmarked ? 'Removed from Saved' : 'Saved for later. Only you can see your Saved list.') },
      ...(p.relation === 'connected' && p.connectionId ? [{ label: 'Close connection', icon: 'close-circle-outline' as const, onPress: () => close.ask(p.connectionId!, p.name) }] : []),
      { label: 'Report', icon: 'flag-outline', onPress: () => navigation.navigate('ReportFlow', { userId: p.id, name: p.name }) },
      { label: 'Block', icon: 'ban-outline', danger: true, onPress: () => block.ask(p.id, p.name) },
    ]} />
  );
  return { bar, menu, dialog };
}

/** The words beside the actions, by relationship, mode and kind of connection. */
const nextStepText = (p: P) => {
  if (p.relation === 'connected') {
    if (p.kind === 'friends') return 'You are connected as friends. Say hello when you are ready.';
    if (p.kind === 'casual') return 'You are connected. Say hello when you are ready.';
    return 'Continue your Setu journey together at your own pace.';
  }
  if (p.mode === 'friends') return 'If you would like to be friends, send a friend request. Friend requests are for friendship, not dating.';
  return 'If you feel there is a potential match, express your interest and start a meaningful conversation.';
};

export default function PersonProfile({ route, navigation }: any) {
  const userId = route.params?.userId;
  // A hint from Discover, Saved or Requests; an open connection or a request decides the view first.
  const mode: MatchingMode | undefined = route.params?.mode === 'friends' ? 'friends' : undefined;
  const { data: loaded, error, errorCode, errorDetails, loading, reload } = useLoad(() => People.get(userId, mode), [userId, mode]);
  // Only this person's profile, and none once a limit stopped it (never the previous person's).
  const data = loaded && loaded.id === userId && !(error && errorCode === LIMIT_REACHED) ? loaded : null;
  const { wide } = useLayout();
  // From Discover and Saved: the name, so reporting and blocking are offered even when a limit or a needed membership stops the profile.
  const name: string = route.params?.name || 'this member';
  const { bar, menu, dialog } = usePersonActions(data, reload, navigation, { stacked: wide });
  const aside = data ? (
    <Card>
      <Txt variant="section">Take the next step</Txt>
      <Txt variant="body" style={{ marginVertical: 8 }}>{nextStepText(data)}</Txt>
      {bar}
    </Card>
  ) : null;
  return (
    <Screen title={data ? nameAge(data) : 'Profile'} variant="center" back="Main" maxWidth={720} aside={aside}
      headerRight={menu} footer={!wide && data ? bar : undefined}>
      {loading && !data ? <Loading /> : error && !data ? (
        errorCode === MEMBERSHIP_REQUIRED ? <MembershipNeeded title="Viewing new profiles needs a membership" navigation={navigation} person={{ id: userId, name }} /> : errorCode === LIMIT_REACHED ? <LimitReached message={error} period={limitPeriod(errorDetails)} navigation={navigation} person={{ id: userId, name }} /> : <ErrorState title="This profile is not available" message={error} onRetry={reload} />
      ) : data ? (
        <View style={{ paddingBottom: space.lg }}>
          {data.mode === 'friends' ? <FriendsProfileDetail p={data} /> : <ProfileDetail p={data} tab={route.params?.tab} />}
        </View>
      ) : null}
      {dialog}
    </Screen>
  );
}

