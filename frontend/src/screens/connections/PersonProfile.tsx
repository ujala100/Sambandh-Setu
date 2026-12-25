import React, { useState } from 'react';
import { View } from 'react-native';
import { MEMBERSHIP_REQUIRED, People, PersonProfile as P, Requests, errorMessage } from '../../api';
import { MembershipNeeded } from '../../components/MembershipNeeded';
import { useLoad } from '../../hooks/useAsync';
import { useLayout } from '../../hooks/useLayout';
import { space } from '../../theme';
import { Button, ButtonRow, Card, ErrorState, IconButton, InfoNote, Loading, Screen, Txt, useToast } from '../../ui';
import { ProfileDetail } from '../../components/ProfileDetail';
import { ActionMenu, SkippedNotice, useBlock, useCloseConnection } from '../../components/People';
import { formatDate, nameAge } from '../../utils/format';

/**
 * Actions for another member, depending on the relationship. "Not Interested" keeps the profile
 * open with an Undo; `onSkipped` lets a list (Discover) show its own Undo as well. `stacked` puts a
 * pair of buttons one above the other, the main one first: the side panel of a wide window is too
 * narrow for "Not Interested" and "Interested" side by side.
 */
export function usePersonActions(p: P | null | undefined, after: () => void, navigation: any, { onSkipped, stacked = false }: { onSkipped?: (p: P) => void; stacked?: boolean } = {}) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, fn: () => Promise<any>, msg?: string) => {
    setBusy(key);
    try { await fn(); if (msg) toast.show(msg); after(); return true; } catch (e) { toast.show(errorMessage(e), 'error'); return false; } finally { setBusy(null); }
  };
  const block = useBlock(() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Main'));
  const close = useCloseConnection(after);
  const dialog = <>{block.dialog}{close.dialog}</>;
  if (!p) return { bar: null, menu: null, dialog };
  const pair = (secondary: React.ReactNode, main: React.ReactNode) => (
    stacked ? <View style={{ gap: 10 }}>{main}{secondary}</View> : <ButtonRow>{secondary}{main}</ButtonRow>
  );

  let bar: React.ReactNode = null;
  if (p.relation === 'none' || p.relation === 'closed') {
    const skip = async () => { if (await run('skip', () => People.skip(p.id))) onSkipped?.(p); };
    const undo = () => run('unskip', () => People.unskip(p.id), `${p.name} can appear in your Discover again`);
    const blocked = p.canSendInterest === false;
    bar = (
      <View style={{ gap: 10 }}>
        {p.relation === 'closed' ? <InfoNote icon="close-circle-outline" text={`Your connection with ${p.name} was closed${p.closedAt ? ` on ${formatDate(p.closedAt)}` : ''}. The chat has ended for both of you.`} /> : null}
        {blocked && p.interestNote ? <InfoNote icon="information-circle-outline" text={p.interestNote} /> : null}
        {p.skipped && !onSkipped ? <SkippedNotice name={p.name} onUndo={undo} busy={busy === 'unskip'} onOpenList={() => navigation.navigate('Main', { screen: 'Connections', params: { tab: 'saved', list: 'skipped' } })} /> : null}
        {pair(
          !p.skipped ? <Button title="Not Interested" variant="outline" icon="eye-off-outline" onPress={skip} loading={busy === 'skip'} accessibilityLabel={`Not interested in ${p.name}. Hide from Discover`} /> : null,
          !blocked ? <Button title="Interested" icon="heart" onPress={() => run('send', () => Requests.send(p.id), `Interest sent to ${p.name}`)} loading={busy === 'send'} accessibilityLabel={`Express interest in ${p.name}`} /> : null,
        )}
      </View>
    );
  } else if (p.relation === 'request_received' && p.requestId) {
    bar = pair(
        <Button title="Decline" variant="outline" onPress={() => run('decline', () => Requests.decline(p.requestId!), 'Request declined')} loading={busy === 'decline'} />,
        <Button title="Accept" icon="checkmark" onPress={() => run('accept', async () => { const r = await Requests.accept(p.requestId!); navigation.navigate('Journey', { connectionId: r.connectionId }); }, `You and ${p.name} are now connected`)} loading={busy === 'accept'} />,
    );
  } else if (p.relation === 'request_sent' && p.requestId) {
    bar = (
      <View style={{ gap: 10 }}>
        <InfoNote icon="time-outline" text={`Interest sent. Waiting for ${p.name} to respond.`} />
        <Button title="Withdraw Interest" variant="outline" onPress={() => run('withdraw', () => Requests.withdraw(p.requestId!), 'Interest withdrawn')} loading={busy === 'withdraw'} />
      </View>
    );
  } else if (p.relation === 'connected') {
    bar = pair(
        p.chatId ? <Button title="Message" variant="outline" icon="chatbubble-ellipses-outline" onPress={() => navigation.navigate('ChatThread', { chatId: p.chatId })} /> : null,
        p.connectionId ? <Button title="Continue Journey" arrow onPress={() => navigation.navigate('Journey', { connectionId: p.connectionId })} /> : null,
    );
  }
  const menu = (
    <ActionMenu actions={[
      { label: p.bookmarked ? 'Remove from Saved' : 'Save for later', icon: p.bookmarked ? 'bookmark' : 'bookmark-outline', onPress: () => run('bm', () => People.bookmark(p.id, !p.bookmarked), p.bookmarked ? 'Removed from Saved' : 'Saved for later. Only you can see your Saved list.') },
      ...(p.relation === 'connected' && p.connectionId ? [{ label: 'Close connection', icon: 'close-circle-outline' as const, onPress: () => close.ask(p.connectionId!, p.name) }] : []),
      { label: 'Report', icon: 'flag-outline', onPress: () => navigation.navigate('ReportFlow', { userId: p.id, name: p.name }) },
      { label: 'Block', icon: 'ban-outline', danger: true, onPress: () => block.ask(p.id, p.name) },
    ]} />
  );
  return { bar, menu, dialog };
}

export default function PersonProfile({ route, navigation }: any) {
  const userId = route.params?.userId;
  const { data, error, errorCode, loading, reload } = useLoad(() => People.get(userId), [userId]);
  const { wide } = useLayout();
  const { bar, menu, dialog } = usePersonActions(data, reload, navigation, { stacked: wide });
  const aside = data ? (
    <Card>
      <Txt variant="section">Take the next step</Txt>
      <Txt variant="body" style={{ marginVertical: 8 }}>{data.relation === 'connected' ? 'Continue your Setu journey together at your own pace.' : 'If you feel there is a potential match, express your interest and start a meaningful conversation.'}</Txt>
      {bar}
    </Card>
  ) : null;
  return (
    <Screen title={data ? nameAge(data) : 'Profile'} variant="center" back="Main" maxWidth={720} aside={aside}
      headerRight={menu} footer={!wide && data ? bar : undefined}>
      {loading && !data ? <Loading /> : error && !data ? (
        errorCode === MEMBERSHIP_REQUIRED ? <MembershipNeeded title="Viewing new profiles needs a membership" navigation={navigation} /> : <ErrorState title="This profile is not available" message={error} onRetry={reload} />
      ) : data ? (
        <View style={{ paddingBottom: space.lg }}>
          <ProfileDetail p={data} tab={route.params?.tab} />
        </View>
      ) : null}
      {dialog}
    </Screen>
  );
}

