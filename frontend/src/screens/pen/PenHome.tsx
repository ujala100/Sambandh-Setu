import React, { useEffect, useRef, useState } from 'react';
import { ariaCurrent } from '../../ui/a11y';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useLayout } from '../../hooks/useLayout';
import { useLoad } from '../../hooks/useAsync';
import { fonts, space } from '../../theme';
import { Button, ErrorState, IconName, Sheet, SkeletonList } from '../../ui';
import { FeatherIcon } from '../../pen/FeatherIcon';
import { serif } from '../../pen/Markdown';
import { PenApi, PenItem, PenPage } from '../../pen/api';
import { useMember, usePen } from '../../pen/session';
import { CATEGORIES, pen } from '../../pen/theme';
import { FeedList, Initial, PenCards, PenEmpty, PenFrame, PenHeading, PersonRow, usePenFeed } from '../../pen/ui';

const PRIMARY = CATEGORIES.filter((c) => c.primary);
const SECONDARY = CATEGORIES.filter((c) => !c.primary);

/** The composer's shortcuts (section 08): each opens the editor ready for that kind of piece. */
const STARTS: { key: string; label: string; icon: IconName; params?: Record<string, string> }[] = [
  { key: 'write', label: 'Write', icon: 'create-outline' },
  { key: 'moment', label: 'Share a moment', icon: 'sunny-outline', params: { kind: 'thought' } },
  { key: 'talent', label: 'Showcase your talent', icon: 'sparkles-outline', params: { pick: 'ideas' } },
  { key: 'dedicate', label: 'Dedicate something', icon: 'gift-outline', params: { kind: 'dedication' } },
  { key: 'more', label: 'More', icon: 'ellipsis-horizontal', params: { pick: 'all' } },
];

/** Discover continues with everything else, newest first, once suggestions run out (repeats are skipped). */
const LATER = 'latest:';
const latestPage = async (q: { category?: string; cursor?: string }): Promise<PenPage> => {
  const r = await PenApi.feed({ tab: 'latest', ...q });
  return { ...r, nextCursor: r.nextCursor ? `${LATER}${r.nextCursor}` : null };
};

/**
 * Pen's home. Visitors see one line about Pen and can create or explore; members go straight to
 * their feed with "What's on your mind?". Tabs: Discover, Following, the categories and More
 * (section 07); search covers writers, pieces, topics and your own collections (section 06).
 * Addresses: /pen, /pen/<category>, /pen?tab=following, /pen?q=<words>.
 */
export function PenHome({ route, navigation }: any) {
  const member = useMember();
  const { wide } = useLayout();
  const q = typeof route.params?.q === 'string' ? route.params.q.trim().slice(0, 80) : '';
  const category = CATEGORIES.find((c) => c.key === route.params?.c);
  const tab = category?.key || (route.params?.tab === 'following' && member ? 'following' : 'discover');
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const feedY = useRef(0);

  useEffect(() => {
    navigation.setOptions({ title: q ? `Search: ${q} · Pen` : category ? `${category.label} · Pen · Sambandh` : 'Pen · Sambandh' });
  }, [q, category, navigation]);

  const feed = usePenFeed(async (cursor) => {
    if (cursor?.startsWith(LATER)) return latestPage({ category: category?.key, cursor: cursor.slice(LATER.length) });
    if (category) return latestPage({ category: category.key, cursor });
    if (tab === 'following') return PenApi.feed({ tab: 'following', cursor });
    if (!member) return latestPage({ cursor });
    const r = await PenApi.feed({ tab: 'for_you', cursor });
    if (!cursor && !r.items.length) return latestPage({});
    return r.nextCursor ? r : { ...r, nextCursor: LATER };
  }, [tab, member]);

  const go = (params: { c?: string; tab?: string; q?: string }) => navigation.setParams({ c: undefined, tab: undefined, q: undefined, ...params });
  const explore = () => {
    const to = (animated: boolean) => scrollRef.current?.scrollTo({ y: Math.max(0, feedY.current - 8), animated });
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => to(!reduce)).catch(() => to(false));
  };

  return (
    <PenFrame mark back={wide ? false : 'Main'} variant={wide ? 'large' : 'center'} maxWidth={member ? 680 : 760} scrollRef={scrollRef}
      headerRight={member ? <WriteButton /> : undefined} aside={member && wide ? <HomeAside /> : undefined} refreshing={feed.refreshing} onRefresh={feed.refresh}>
      {member ? <Composer /> : <Hero onExplore={explore} />}
      {member && !wide ? <PhoneLinks /> : null}
      <View onLayout={(e) => { feedY.current = e.nativeEvent.layout.y; }}>
        <SearchField key={q} value={q} onSubmit={(text) => go(text ? { q: text } : {})} />
        {q ? <SearchResults q={q} onClear={() => go({})} /> : (
          <>
            <PenTabs current={tab} onPick={(key) => go(key === 'discover' ? {} : key === 'following' ? { tab: 'following' } : { c: key })} />
            <HomeFeed feed={feed} tab={tab} onDiscover={() => go({})} />
          </>
        )}
      </View>
    </PenFrame>
  );
}

function WriteButton() {
  const session = usePen();
  const nav = useNavigation<any>();
  return <Button title="Write" icon="create-outline" size="sm" full={false} onPress={() => session.ready(() => nav.navigate('PenCompose'), 'write')} />;
}

/** Visitors: the feather, one line, Create and Explore (section 06). */
function Hero({ onExplore }: { onExplore: () => void }) {
  const session = usePen();
  return (
    <View style={styles.hero}>
      <FeatherIcon size={46} color={pen.rose} />
      <Text style={styles.heroTitle} accessibilityRole="header">Let someone fall for the way you think.</Text>
      <View style={styles.heroActs}>
        <Button title="Create" full={false} onPress={() => session.signIn('write on Pen')} style={{ minWidth: 140 }} />
        <Button title="Explore" variant="outline" full={false} onPress={onExplore} style={{ minWidth: 140 }} />
      </View>
      <EventsLink style={styles.heroEvents} />
    </View>
  );
}

/**
 * The one entry point to Events & Competitions (Sambandh Utsav) inside Pen: under the hero for visitors
 * (the server-rendered Pen home, services/pen/pages.js, has the same link in the same place), in the row of
 * links on phones and in the side column on wide screens; never more than one on a page.
 * Opening it needs no Pen profile: published events can be read by anyone.
 */
function EventsLink({ style }: { style: any }) {
  const nav = useNavigation<any>();
  return <Text style={style} onPress={() => nav.navigate('PenEvents')} accessibilityRole="link">Events & Competitions</Text>;
}

/** "What's on your mind?" and the shortcuts (section 08). */
function Composer() {
  const session = usePen();
  const nav = useNavigation<any>();
  const write = (params?: Record<string, string>) => session.ready(() => nav.navigate('PenCompose', params), 'write');
  return (
    <View style={styles.composer}>
      <Pressable onPress={() => write()} accessibilityRole="button" accessibilityLabel="What’s on your mind? Write something"
        style={({ hovered }: any) => [styles.prompt, hovered && { borderColor: pen.rose }]}>
        {session.profile ? <Initial name={session.profile.displayName} size={38} /> : <View style={styles.promptMark}><FeatherIcon size={19} color={pen.rose} /></View>}
        <Text style={styles.promptText}>What’s on your mind?</Text>
      </Pressable>
      <View style={styles.starts}>
        {STARTS.map((s) => (
          <Pressable key={s.key} onPress={() => write(s.params)} accessibilityRole="button" style={({ hovered, pressed }: any) => [styles.start, (hovered || pressed) && { backgroundColor: pen.roseSoft }]}>
            <Ionicons name={s.icon} size={18} color={pen.rose} />
            <Text style={styles.startText}>{s.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Phones: your own Pen pages, as one quiet row of links. */
function PhoneLinks() {
  const session = usePen();
  const nav = useNavigation<any>();
  return (
    <View style={styles.phoneLinks}>
      {[['Your publications', 'PenMine'], ['Saved', 'PenSaved'], ['People', 'PenPeople'], ['Settings', 'PenSettings']].map(([label, screen]) => (
        <Text key={screen} style={styles.phoneLink} onPress={() => session.ready(() => nav.navigate(screen), 'use Pen')} accessibilityRole="link">{label}</Text>
      ))}
      <EventsLink style={styles.phoneLink} />
    </View>
  );
}

/** Keyed by the current search, so it shows the words of the search on the page. */
function SearchField({ value, onSubmit }: { value: string; onSubmit: (q: string) => void }) {
  const [text, setText] = useState(value);
  return (
    <View style={styles.search} accessibilityRole="search">
      <Ionicons name="search" size={18} color={pen.muted} />
      <TextInput value={text} onChangeText={(t) => setText(t.slice(0, 80))} onSubmitEditing={() => onSubmit(text.trim())} placeholder="Search writers, pieces and topics"
        placeholderTextColor={pen.muted} returnKeyType="search" accessibilityLabel="Search Pen" autoCapitalize="none" autoCorrect={false} style={styles.searchInput} />
      {text ? (
        <Pressable onPress={() => { setText(''); onSubmit(''); }} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8}>
          <Ionicons name="close-circle" size={18} color={pen.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Discover, Following, the primary categories, the current other category, and More. */
function PenTabs({ current, onPick }: { current: string; onPick: (key: string) => void }) {
  const session = usePen();
  const [more, setMore] = useState(false);
  const extra = SECONDARY.find((c) => c.key === current);
  const items = [{ key: 'discover', label: 'Discover' }, { key: 'following', label: 'Following' }, ...PRIMARY, ...(extra ? [extra] : [])];
  const pick = (key: string) => {
    if (key === 'following' && !session.member) return session.signIn('follow writers');
    onPick(key);
  };
  return (
    <View style={styles.tabsWrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist" accessibilityLabel="Pen">
        {items.map((t) => {
          const on = t.key === current;
          return (
            <Pressable key={t.key} onPress={() => pick(t.key)} accessibilityRole="tab" aria-selected={on}
              style={({ hovered }: any) => [styles.tab, on && styles.tabOn, hovered && !on && { backgroundColor: pen.roseSoft }]}>
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{t.label}</Text>
            </Pressable>
          );
        })}
        <Pressable onPress={() => setMore(true)} accessibilityRole="button" accessibilityLabel="More categories" style={({ hovered }: any) => [styles.tab, { flexDirection: 'row', alignItems: 'center', gap: 4 }, hovered && { backgroundColor: pen.roseSoft }]}>
          <Text style={styles.tabText}>More</Text>
          <Ionicons name="chevron-down" size={14} color={pen.muted} />
        </Pressable>
      </ScrollView>
      <Sheet visible={more} onClose={() => setMore(false)} title="More on Pen" maxWidth={520}>
        <ScrollView style={{ maxHeight: 460 }}>
          <View style={styles.moreGrid}>
            {SECONDARY.map((c) => (
              <Pressable key={c.key} onPress={() => { setMore(false); onPick(c.key); }} accessibilityRole="link" {...ariaCurrent(c.key === current)}
                style={({ hovered }: any) => [styles.moreItem, (hovered || c.key === current) && { backgroundColor: pen.roseSoft }]}>
                <Text style={[styles.moreText, c.key === current && { color: pen.roseInk, fontFamily: fonts.semibold }]}>{c.label}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      </Sheet>
    </View>
  );
}

function HomeFeed({ feed, tab, onDiscover }: { feed: ReturnType<typeof usePenFeed>; tab: string; onDiscover: () => void }) {
  const session = usePen();
  const nav = useNavigation<any>();
  const write = () => (session.member ? session.ready(() => nav.navigate('PenCompose'), 'write') : session.signIn('write on Pen'));
  if (tab === 'following') {
    return <FeedList feed={feed} emptyTitle="Nothing here yet" emptyText="When writers and topics you follow share something new, it appears here." emptyAction="Discover writers" onEmptyAction={onDiscover} />;
  }
  return <FeedList feed={feed} emptyTitle="Every story begins with someone." emptyAction="Write your first piece" onEmptyAction={write} />;
}

/** Search results: writers, topics, your collections and pieces, only what you may read. */
function SearchResults({ q, onClear }: { q: string; onClear: () => void }) {
  const nav = useNavigation<any>();
  const { data, setData, error, loading, reload } = useLoad(() => PenApi.search(q), [q], { onFocus: false });
  if (loading && !data) return <SkeletonList rows={3} />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;
  if (!data.publications.length && !data.authors.length && !data.topics.length && !data.collections.length) {
    return <PenEmpty title={`Nothing found for “${data.query}”`} text="Try other words, a pen name, a handle or a topic." action="Clear search" onAction={onClear} />;
  }
  const update = (next: PenItem) => setData((d) => (d ? { ...d, publications: d.publications.map((i) => (i.id === next.id ? next : i)) } : d));
  const remove = (id: string) => setData((d) => (d ? { ...d, publications: d.publications.filter((i) => i.id !== id) } : d));
  return (
    <View>
      {data.authors.length ? (
        <View style={styles.section}>
          <PenHeading title="Writers" />
          {data.authors.map((a, i) => <PersonRow key={a.handle} name={a.displayName} handle={a.handle} last={i === data.authors.length - 1} />)}
        </View>
      ) : null}
      {data.topics.length ? (
        <View style={styles.section}>
          <PenHeading title="Topics" />
          <View style={styles.topicRow}>
            {data.topics.map((t) => (
              <Text key={t.topic} style={styles.topicLink} onPress={() => nav.navigate('PenTopic', { topic: t.topic })} accessibilityRole="link">
                #{t.topic}<Text style={styles.count}>{`  ${t.count}`}</Text>
              </Text>
            ))}
          </View>
        </View>
      ) : null}
      {data.collections.length ? (
        <View style={styles.section}>
          <PenHeading title="Your collections" />
          {data.collections.map((c) => (
            <Text key={c.id} style={styles.asideLink} onPress={() => nav.navigate('PenCollection', { id: c.id })} accessibilityRole="link">
              {c.title}<Text style={styles.count}>{`  ${c.items} ${c.items === 1 ? 'piece' : 'pieces'}`}</Text>
            </Text>
          ))}
        </View>
      ) : null}
      {data.publications.length ? (
        <View style={styles.section}>
          <PenHeading title="Pieces" style={{ marginBottom: space.md }} />
          <PenCards items={data.publications} onChange={update} onRemoved={remove} />
        </View>
      ) : null}
    </View>
  );
}

/** Members on wide screens: your Pen, and topics with recent work. */
function HomeAside() {
  const session = usePen();
  const nav = useNavigation<any>();
  const { data: topics } = useLoad(() => PenApi.topics(), []);
  const counts = session.me?.counts;
  const links: [string, string, number | undefined][] = [
    ['Your publications', 'PenMine', counts?.drafts ? counts.drafts : undefined],
    ['Saved and collections', 'PenSaved', undefined],
    ['People', 'PenPeople', counts?.connectionRequests || undefined],
    ['Invitations to co-author', 'PenInvitations', counts?.invitations || undefined],
    ['Pen settings', 'PenSettings', undefined],
  ];
  return (
    <View style={{ gap: space.lg }}>
      <View style={styles.box}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {session.profile ? <Initial name={session.profile.displayName} size={36} /> : <FeatherIcon size={22} color={pen.wine} />}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.boxTitle} numberOfLines={1}>{session.profile ? session.profile.displayName : 'Your Pen'}</Text>
            <Text style={styles.small} numberOfLines={1}>{session.profile ? `@${session.profile.handle}` : 'Choose a pen name when you first write.'}</Text>
          </View>
        </View>
        <View style={{ marginTop: 10 }}>
          {session.profile ? <Text style={styles.asideLink} onPress={() => nav.navigate('PenAuthor', { handle: session.profile!.handle })} accessibilityRole="link">Your Pen page</Text> : null}
          {links.map(([label, screen, n]) => (
            <Text key={screen} style={styles.asideLink} onPress={() => session.ready(() => nav.navigate(screen), 'use Pen')} accessibilityRole="link">
              {label}{n ? <Text style={styles.count}>{`  ${n}`}</Text> : null}
            </Text>
          ))}
          <EventsLink style={styles.asideLink} />
        </View>
      </View>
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
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingTop: 30, paddingBottom: 26 },
  heroTitle: { fontFamily: serif, fontSize: 36, lineHeight: 44, fontWeight: '600', color: pen.ink, textAlign: 'center', maxWidth: 560, marginTop: 14, marginBottom: 22 },
  heroActs: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
  heroEvents: { fontFamily: fonts.semibold, fontSize: 14, color: pen.roseInk, marginTop: 18, paddingVertical: 4 },
  composer: { backgroundColor: pen.surface, borderWidth: 1, borderColor: pen.line, borderRadius: 18, padding: 14, marginBottom: space.md },
  prompt: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 26, borderWidth: 1, borderColor: pen.line, backgroundColor: pen.bg },
  promptMark: { width: 38, height: 38, borderRadius: 19, backgroundColor: pen.roseSoft, alignItems: 'center', justifyContent: 'center' },
  promptText: { flex: 1, fontFamily: serif, fontSize: 17, color: pen.muted },
  starts: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 10 },
  start: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 40, paddingHorizontal: 10, borderRadius: 10 },
  startText: { fontFamily: fonts.medium, fontSize: 13.5, color: pen.soft },
  phoneLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginBottom: space.sm },
  phoneLink: { fontFamily: fonts.semibold, fontSize: 13.5, color: pen.roseInk, paddingVertical: 4 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, borderRadius: 23, borderWidth: 1, borderColor: pen.line, backgroundColor: pen.surface, paddingHorizontal: 16, marginTop: space.sm, marginBottom: space.md },
  searchInput: { flex: 1, minHeight: 44, fontFamily: fonts.regular, fontSize: 15, color: pen.ink },
  tabsWrap: { borderBottomWidth: 1, borderBottomColor: pen.line, marginBottom: space.lg },
  tabs: { flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  tab: { paddingHorizontal: 13, paddingVertical: 11, borderBottomWidth: 2, borderBottomColor: 'transparent', marginBottom: -1, borderTopLeftRadius: 8, borderTopRightRadius: 8 },
  tabOn: { borderBottomColor: pen.rose },
  tabText: { fontFamily: fonts.medium, fontSize: 15, color: pen.muted },
  tabTextOn: { fontFamily: fonts.semibold, color: pen.ink },
  moreGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, paddingBottom: space.md },
  moreItem: { width: '49%' as any, minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 10 },
  moreText: { fontFamily: fonts.medium, fontSize: 14.5, color: pen.soft },
  section: { marginBottom: space.lg },
  topicRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 10 },
  topicLink: { fontFamily: fonts.medium, fontSize: 14.5, color: pen.roseInk },
  box: { backgroundColor: pen.surface, borderWidth: 1, borderColor: pen.line, borderRadius: 14, padding: 16 },
  boxTitle: { fontFamily: serif, fontSize: 17, fontWeight: '700', color: pen.ink },
  small: { fontFamily: fonts.regular, fontSize: 12.5, color: pen.muted, marginTop: 2 },
  asideLink: { fontFamily: fonts.medium, fontSize: 14, color: pen.ink, paddingVertical: 6 },
  count: { fontFamily: fonts.regular, fontSize: 12.5, color: pen.muted },
});
