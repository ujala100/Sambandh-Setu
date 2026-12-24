import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useLayout } from '../../hooks/useLayout';
import { useLoad } from '../../hooks/useAsync';
import { colors, fonts, space } from '../../theme';
import { Button, UnderlineTabs } from '../../ui';
import { FeatherIcon } from '../../pen/FeatherIcon';
import { serif } from '../../pen/Markdown';
import { PenApi } from '../../pen/api';
import { useMember, usePen } from '../../pen/session';
import { FeedList, PenFrame, PenHeading, TextChoices, usePenFeed } from '../../pen/ui';

type Tab = 'for_you' | 'following' | 'latest';
type Group = '' | 'writing' | 'ideas' | 'life';

const GROUPS: { key: Group; label: string }[] = [
  { key: '', label: 'Everything' },
  { key: 'writing', label: 'Writing' },
  { key: 'ideas', label: 'Ideas and work' },
  { key: 'life', label: 'Life and perspective' },
];

const EMPTY: Record<Tab, { title: string; text: string }> = {
  for_you: { title: 'Nothing to suggest yet', text: 'Follow writers and topics you like, or read Latest. Suggestions come from what you follow and read on Pen, never from your dating profile.' },
  following: { title: 'Nothing from people you follow yet', text: 'Writing from people and topics you follow appears here. Following is one way and never opens chat.' },
  latest: { title: 'No publications yet', text: 'When members publish on Pen, their work appears here.' },
};

/** Pen: the feed. One feather-pen entry in the app's navigation opens it. */
export function PenHome({ navigation }: any) {
  const member = useMember();
  // On a wide screen Pen is a destination in the side navigation (like Home): no back arrow.
  const { wide } = useLayout();
  const [tab, setTab] = useState<Tab>(member ? 'for_you' : 'latest');
  const [group, setGroup] = useState<Group>('');
  const current: Tab = member ? tab : 'latest';
  const feed = usePenFeed((cursor) => PenApi.feed({ tab: current, group: group || undefined, cursor }), [current, group]);
  return (
    <PenFrame title="Pen" subtitle="Writing, ideas and work that members chose to share." back={wide ? false : 'Main'} maxWidth={720}
      headerRight={member ? <WriteButton /> : undefined} aside={<HomeAside />} refreshing={feed.refreshing} onRefresh={feed.refresh}>
      <Intro />
      {member ? (
        <UnderlineTabs value={tab} onChange={setTab} options={[{ key: 'for_you', label: 'For you' }, { key: 'following', label: 'Following' }, { key: 'latest', label: 'Latest' }]} />
      ) : null}
      <TextChoices options={GROUPS} value={group} onChange={setGroup} label="Kinds of work" />
      <FeedList feed={feed} emptyTitle={EMPTY[current].title} emptyText={EMPTY[current].text}
        emptyAction={current !== 'latest' ? 'Read Latest' : undefined} onEmptyAction={() => setTab('latest')} />
    </PenFrame>
  );
}

function WriteButton() {
  const pen = usePen();
  const nav = useNavigation<any>();
  return <Button title="Write" icon="create-outline" size="sm" full={false} onPress={() => pen.ready(() => nav.navigate('PenCompose'), 'write')} />;
}

/** Members without a Pen profile see one quiet line; visitors see what Pen is. */
function Intro() {
  const pen = usePen();
  const { wide } = useLayout();
  const nav = useNavigation<any>();
  if (!pen.member) {
    return (
      <View style={styles.intro}>
        <Text style={styles.introText}>Pen is where members of Sambandh Setu publish poetry, essays, stories, ideas and work. Reading public work needs no account. A writer’s dating profile is never shown here.</Text>
      </View>
    );
  }
  return (
    <View>
      {!wide ? (
        <View style={styles.phoneLinks}>
          {[['Your publications', 'PenMine'], ['Saved', 'PenSaved'], ['People', 'PenPeople'], ['Settings', 'PenSettings']].map(([label, screen]) => (
            <Text key={screen} style={styles.phoneLink} onPress={() => pen.ready(() => nav.navigate(screen), 'use Pen')} accessibilityRole="link">{label}</Text>
          ))}
        </View>
      ) : null}
      {pen.me && !pen.profile ? (
        <View style={styles.intro}>
          <Text style={styles.introText}>You can read Pen without setting anything up. To write, follow or respond, choose a pen name and handle. They are separate from your dating profile.</Text>
          <Pressable onPress={() => pen.ready(() => {}, 'use Pen')} accessibilityRole="button"><Text style={styles.introLink}>Choose how you appear on Pen</Text></Pressable>
        </View>
      ) : null}
    </View>
  );
}

function HomeAside() {
  const pen = usePen();
  const nav = useNavigation<any>();
  const { data: topics } = useLoad(() => PenApi.topics(), []);
  const me = pen.me;
  const counts = me?.counts;
  const links: [string, string, number | undefined][] = [
    ['Your publications', 'PenMine', counts?.drafts ? counts.drafts : undefined],
    ['Saved and collections', 'PenSaved', undefined],
    ['People', 'PenPeople', counts?.connectionRequests || undefined],
    ['Invitations to co-author', 'PenInvitations', counts?.invitations || undefined],
    ['Pen settings', 'PenSettings', undefined],
  ];
  return (
    <View style={{ gap: space.lg }}>
      {pen.member ? (
        <View style={styles.box}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <FeatherIcon size={20} color={colors.navy} />
            <Text style={styles.boxTitle}>{pen.profile ? pen.profile.displayName : 'Your Pen'}</Text>
          </View>
          {pen.profile ? <Text style={styles.small}>@{pen.profile.handle}</Text> : <Text style={styles.small}>Not set up yet. Reading needs nothing.</Text>}
          <View style={{ marginTop: 10 }}>
            {pen.profile ? <Text style={styles.asideLink} onPress={() => nav.navigate('PenAuthor', { handle: pen.profile!.handle })} accessibilityRole="link">Your Pen page</Text> : null}
            {links.map(([label, screen, n]) => (
              <Text key={screen} style={styles.asideLink} onPress={() => pen.ready(() => nav.navigate(screen), 'use Pen')} accessibilityRole="link">
                {label}{n ? <Text style={styles.count}>{`  ${n}`}</Text> : null}
              </Text>
            ))}
          </View>
        </View>
      ) : null}
      {topics?.items.length ? (
        <View>
          <PenHeading title="Topics" />
          <View style={{ marginTop: 6 }}>
            {topics.items.slice(0, 12).map((t) => (
              <Text key={t.topic} style={styles.asideLink} onPress={() => nav.navigate('PenTopic', { topic: t.topic })} accessibilityRole="link">
                #{t.topic}<Text style={styles.count}>{`  ${t.count}`}</Text>{topics.following.includes(t.topic) ? <Text style={styles.count}>  · following</Text> : null}
              </Text>
            ))}
          </View>
        </View>
      ) : null}
      <View>
        <PenHeading title="About Pen" />
        <Text style={[styles.small, { marginTop: 8, lineHeight: 19 }]}>Pen is separate from dating. Following, appreciating or responding never makes a match or opens chat, and publishing never changes who sees you in Discover.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  intro: { borderLeftWidth: 2, borderLeftColor: colors.primaryLine, paddingLeft: 14, marginBottom: space.lg },
  introText: { fontFamily: serif, fontSize: 16, lineHeight: 25, color: colors.textSoft },
  introLink: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.primaryText, marginTop: 8 },
  phoneLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginBottom: space.md },
  phoneLink: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.primaryText, paddingVertical: 4 },
  box: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 16 },
  boxTitle: { fontFamily: serif, fontSize: 18, fontWeight: '700', color: colors.navy },
  small: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted, marginTop: 2 },
  asideLink: { fontFamily: fonts.medium, fontSize: 14, color: colors.navy, paddingVertical: 6 },
  count: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted },
});
