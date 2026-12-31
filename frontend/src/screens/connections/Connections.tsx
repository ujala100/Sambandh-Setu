import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ConnectionItem, Connections as ConnApi, DiscoverQuery, LIMIT_REACHED, MEMBERSHIP_REQUIRED, MatchingApi, MatchingMode, MatchmakingApi, People, Person, RequestItem, Requests, errorMessage } from '../../api';
import { MeetChooser } from '../../components/MeetChooser';
import { LimitNote, LimitReached, MembershipNeeded, limitPeriod } from '../../components/MembershipNeeded';
import { useLoad } from '../../hooks/useAsync';
import { useLayout } from '../../hooks/useLayout';
import { colors, fonts, radius, space } from '../../theme';
import { Avatar, Button, Card, CheckRow, ConfirmDialog, EmptyState, ErrorState, IconButton, InfoNote, Loading, Screen, Segmented, SelectField, Sheet, SkeletonList, StageDots, StatePill, TextLink, ToggleRow, Txt, UnderlineTabs, useToast } from '../../ui';
import { ActionMenu, CLOSE_CONNECTION_MESSAGE, DiscoverCard, DiscoverRow, Meta, PersonLine, SkippedNotice, SuggestionsInfo, useBlock, useBookmark, VerifiedTick } from '../../components/People';
import { Pager } from '../../components/Pager';
import { FriendsProfileDetail, ProfileDetail } from '../../components/ProfileDetail';
import { openConnection, usePersonActions } from './PersonProfile';
import { useAuth } from '../../context/AuthContext';
import { useFeature, useLive, useLiveRefresh } from '../../context/LiveContext';
import { INTENTS, OFFERED_INTENTS } from '../../content/forms';
import { searchPlaceFilter } from '../../content/location';
import { searchOccupations } from '../../content/occupations';
import { CAREER_STAGES } from '../../content/career';
import { ACTIVITIES, ACTIVITY_GROUPS, MATCHING_TEXT, MAX_ACTIVITIES, MEET_TEXT, OPEN_TO_CASUAL_TYPES, activityRefsSentence, meetChoiceOf } from '../../content/matching';
import { FeaturePaused } from '../../components/Live';
import { formatDate, nameAge, timeAgo } from '../../utils/format';

type Tab = 'discover' | 'requests' | 'active' | 'saved';

/**
 * Which Discover to show. Date when only Date is on (as before), Friends when only Friends is on, and
 * the route parameter `mode` when both are: Date unless it says friends.
 */
export function useDiscoverMode(param?: string) {
  const { user } = useAuth();
  const friendsFlag = useFeature('friends_mode');
  const dateOn = user?.profile?.dateMode !== false;
  const friendsOn = friendsFlag && !!user?.profile?.friendsMode;
  const mode: MatchingMode = friendsOn && (!dateOn || param === 'friends') ? 'friends' : 'date';
  return { mode, dateOn, friendsOn, both: dateOn && friendsOn, friendsPaused: !friendsFlag && !!user?.profile?.friendsMode };
}

export default function Connections({ route, navigation }: any) {
  const tab: Tab = ['discover', 'requests', 'active', 'saved'].includes(route.params?.tab) ? route.params.tab : 'discover';
  const setTab = (t: Tab) => navigation.setParams({ tab: t });
  const discoverMode = useDiscoverMode(route.params?.mode);
  const sub = { discover: discoverMode.mode === 'friends' ? 'Meet people for friendship only.' : 'Find people who share your values, goals and future hopes.', requests: discoverMode.friendsOn ? 'Manage your interest and friend requests.' : 'Manage your interest requests.', active: 'Continue your journey with your connections.', saved: 'Profiles you saved for later or marked not interested. Only you can see these lists.' }[tab];
  const { wide } = useLayout();
  const header = (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} accessibilityRole="header">Connections</Text>
          <Text style={styles.sub}>{sub}</Text>
        </View>
        {!wide ? <IconButton icon="notifications-outline" label="Notifications" onPress={() => navigation.navigate('Notifications')} /> : null}
      </View>
      <Segmented value={tab} onChange={setTab} options={[{ key: 'discover', label: 'Discover' }, { key: 'requests', label: 'Requests' }, { key: 'active', label: 'Active' }, { key: 'saved', label: 'Saved' }]} style={{ marginVertical: space.lg, maxWidth: wide ? 620 : undefined }} />
    </>
  );
  if (tab === 'discover') return <Discover header={header} navigation={navigation} q={route.params?.q} community={route.params?.community} modes={discoverMode} />;

  if (tab === 'requests') return <RequestsTab header={header} navigation={navigation} />;
  if (tab === 'saved') return <SavedTab header={header} navigation={navigation} list={route.params?.list} />;
  return <ActiveTab header={header} navigation={navigation} />;
}

// ---------------- Discover ----------------

type DiscoverModes = ReturnType<typeof useDiscoverMode>;

function Discover(props: { header: React.ReactNode; navigation: any; q?: string; community?: string; modes: DiscoverModes }) {
  const { on } = useLive();
  if (!on('discover')) return <Screen variant="none" tab>{props.header}<FeaturePaused feature="discover" inline /></Screen>;
  // Friends only, while Friends is paused: nothing to suggest until it is back, or Date is turned on.
  if (!props.modes.dateOn && !props.modes.friendsOn) {
    return (
      <Screen variant="none" tab>
        {props.header}
        <InfoNote tone="amber" icon="pause-circle-outline" text={MATCHING_TEXT.friendsPaused}>
          <Button title="Open Matching settings" variant="outline" size="sm" full={false} onPress={() => props.navigation.navigate('MatchingSettings')} style={{ marginTop: space.sm }} />
        </InfoNote>
      </Screen>
    );
  }
  return <DiscoverList {...props} />;
}

// A community (Settings > Personalised matchmaking) narrows Date only.
const DATE_ONLY_FILTERS = { education: '', profession: '', lookingFor: '', careerStage: '', community: '' };

function DiscoverList({ header, navigation, q: initialQ, community: initialCommunity, modes }: { header: React.ReactNode; navigation: any; q?: string; community?: string; modes: DiscoverModes }) {
  const { wide } = useLayout();
  const toast = useToast();
  const { user, refresh: refreshUser } = useAuth();
  const { mode, both } = modes;
  const friends = mode === 'friends';
  // Members looking for Casual see only the Casual pool.
  const casualOnly = !friends && user?.profile?.intent === 'casual';
  const [q, setQ] = useState(initialQ || '');
  const [query, setQuery] = useState<DiscoverQuery>({ q: initialQ, page: 1, sort: 'recommended', mode: friends ? 'friends' : undefined, community: friends ? undefined : initialCommunity });
  // The communities this member is active in (Personalised matchmaking): Discover can show one of them only.
  const matchmakingOn = useFeature('matchmaking');
  const mine = useLoad(() => (matchmakingOn && !friends ? MatchmakingApi.mine() : Promise.resolve(null)), [matchmakingOn, friends], { onFocus: false });
  const browseCommunities = (mine.data?.communities || []).filter((c) => c.discovery === 'browse');
  const showEveryone = () => setQuery((s) => ({ ...s, community: undefined, page: 1 }));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const { data, setData, error, errorCode, errorDetails, loading, reload, refreshing, refresh } = useLoad(() => People.discover(query), [JSON.stringify(query)]);
  const bookmark = useBookmark();
  useEffect(() => { if (initialQ !== undefined) { setQ(initialQ); setQuery((s) => ({ ...s, q: initialQ, page: 1 })); } }, [initialQ]);
  // A new community from the route ("Find people in this community") replaces the current one: the
  // documented way to adjust state when a prop changes, without an effect.
  const [routeCommunity, setRouteCommunity] = useState(initialCommunity);
  if (initialCommunity !== routeCommunity) {
    setRouteCommunity(initialCommunity);
    if (initialCommunity !== undefined && !friends) setQuery((s) => ({ ...s, community: initialCommunity || undefined, page: 1 }));
  }
  const setMode = (m: MatchingMode) => navigation.setParams({ mode: m === 'friends' ? 'friends' : undefined });
  // Right after a switch the previous mode's list is still in memory: it is never shown in the new mode.
  const stale = !!data?.mode && data.mode !== mode;
  // Wide screens open the first profile beside the list, except while opening a profile counts towards a
  // limit: then the member chooses whom to open.
  useEffect(() => { if (wide && !stale && !data?.previewCounted && data?.items.length && !data.items.find((p) => p.id === selected)) setSelected(data.items[0].id); }, [data, wide, stale]);

  // Phones: "Show more" adds the next page below. Wide screens: the pager.
  const [more, setMore] = useState<Person[]>([]);
  const [moreBusy, setMoreBusy] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const queryKey = JSON.stringify(query);
  // The query on screen now: an answer that arrives after a switch of mode, search or filters is dropped.
  const queryRef = useRef(queryKey);
  queryRef.current = queryKey;
  useEffect(() => { setMore([]); setMoreError(null); }, [queryKey, wide]);
  const shown = useMemo(() => {
    if (!data) return [];
    if (wide) return data.items;
    const seen = new Set(data.items.map((p) => p.id));
    return [...data.items, ...more.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)))];
  }, [data, more, wide]);
  const showMore = async () => {
    if (!data) return;
    const key = queryKey;
    setMoreBusy(true);
    setMoreError(null);
    try {
      // Counted from what is on screen, so a skip on an earlier page never hides anyone.
      let next = data.page + Math.floor(shown.length / (data.pageSize || 10));
      const have = new Set(shown.map((p) => p.id));
      for (let tries = 0; tries < 3 && next <= data.totalPages; tries += 1, next += 1) {
        const r = await People.discover({ ...query, page: next });
        if (queryRef.current !== key) return;
        const fresh = r.items.filter((p) => !have.has(p.id));
        if (fresh.length || r.page < next) { setMore((m) => [...m, ...fresh]); break; }
      }
    } catch (e) { if (queryRef.current === key) setMoreError(errorMessage(e)); } finally { setMoreBusy(false); }
  };
  const canShowMore = !wide && !!data && shown.length < data.total;

  // Wide screens: after choosing a page, bring the top of the list into view (web).
  const listTop = useRef<any>(null);
  const scrollOnLoad = useRef(false);
  useEffect(() => {
    if (!scrollOnLoad.current || !data) return;
    scrollOnLoad.current = false;
    if (Platform.OS === 'web') (listTop.current as any)?.scrollIntoView?.({ block: 'start' });
  }, [data?.page]);
  const goToPage = (n: number) => { scrollOnLoad.current = true; setQuery((s) => ({ ...s, page: n })); };

  // "Not interested" with Undo. Nobody is told; the list keeps the place.
  const [skipped, setSkipped] = useState<{ id: string; name: string } | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  // A new mode starts from the first page, without the Date-only filters, the preview or the Undo.
  const firstMode = useRef(true);
  useEffect(() => {
    if (firstMode.current) { firstMode.current = false; return; }
    const toFriends = mode === 'friends';
    setQuery((s) => ({ ...s, ...(toFriends ? DATE_ONLY_FILTERS : {}), mode: toFriends ? 'friends' : undefined, page: 1 }));
    setSelected(null);
    setSent({});
    setSkipped(null);
  }, [mode]);
  const dropPerson = (id: string) => {
    setData((d) => d && { ...d, items: d.items.filter((p) => p.id !== id), newProfiles: d.newProfiles.filter((p) => p.id !== id), total: Math.max(0, d.total - 1) });
    setMore((m) => m.filter((p) => p.id !== id));
  };
  const skip = async (p: Person) => {
    const before = data;
    const key = queryKey;
    dropPerson(p.id);
    try {
      await People.skip(p.id, mode);
      if (queryRef.current !== key) return;
      setSkipped({ id: p.id, name: p.name });
      reload();
    } catch (e) {
      // Put the list back only if it is still the same list; after a switch, load the new one.
      if (before && queryRef.current === key) setData(before); else reload();
      toast.show(errorMessage(e), 'error');
    }
  };
  const undoSkip = async () => {
    if (!skipped) return;
    setUndoing(true);
    try {
      await People.unskip(skipped.id);
      toast.show(`${skipped.name} can appear in your Discover again`, 'info');
      setSkipped(null);
      setMore([]);
      reload();
    } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setUndoing(false); }
  };

  const updatePerson = (id: string, patch: Partial<Person>) => {
    setData((d) => d && { ...d, items: d.items.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
    setMore((m) => m.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };
  // One tap from a card: interest in Date, a friend request in Friends. The profile offers a note.
  const interest = async (p: Person) => {
    setSent((s) => ({ ...s, [p.id]: true }));
    try {
      await Requests.send(p.id, undefined, mode);
      toast.show(friends ? `Friend request sent to ${p.name}` : `Interest sent to ${p.name}`);
    } catch (e) { setSent((s) => ({ ...s, [p.id]: false })); toast.show(errorMessage(e), 'error'); }
  };
  const view = (p: Person) => navigation.navigate('PersonProfile', { userId: p.id, name: p.name, ...(friends ? { mode: 'friends' } : {}) });
  const activeFilters = ['ageMin', 'ageMax', 'location', 'education', 'profession', 'verifiedOnly', 'lookingFor', 'careerStage', 'activities', 'freeThisWeek'].filter((k) => (query as any)[k]).length;

  const searchBar = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: space.lg }}>
      <View style={styles.search}>
        <Ionicons name="search" size={17} color={colors.faint} />
        <TextInput value={q} onChangeText={setQ} onSubmitEditing={() => setQuery((s) => ({ ...s, q: q.trim(), page: 1 }))} placeholder={friends ? 'Search by name or location...' : 'Search by name, location, profession...'} placeholderTextColor={colors.faint} style={[styles.searchInput, Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)]} accessibilityLabel="Search" returnKeyType="search" />
        {q ? <Pressable onPress={() => { setQ(''); setQuery((s) => ({ ...s, q: '', page: 1 })); }} accessibilityLabel="Clear search" hitSlop={8}><Ionicons name="close-circle" size={18} color={colors.faint} /></Pressable> : null}
      </View>
      <Pressable onPress={() => setFiltersOpen(true)} style={styles.filterBtn} accessibilityRole="button" accessibilityLabel={`Filters${activeFilters ? `, ${activeFilters} active` : ''}`}>
        <Ionicons name="options-outline" size={18} color={colors.text} />
        {wide ? <Text style={styles.filterText}>Filters</Text> : null}
        {activeFilters ? <View style={styles.filterCount}><Text style={styles.filterCountText}>{activeFilters}</Text></View> : null}
      </Pressable>
      {wide ? (
        <View style={{ width: 210 }}>
          <SelectField value={query.sort || 'recommended'} options={[{ value: 'recommended', label: 'Sort: Recommended' }, { value: 'newest', label: 'Sort: Newest' }, { value: 'active', label: 'Sort: Recently active' }]} onChange={(v) => setQuery((s) => ({ ...s, sort: v, page: 1 }))} />
        </View>
      ) : null}
    </View>
  );

  // Date and Friends: a tablist above the search bar. The line under it is announced when it changes.
  const modeSwitch = both ? (
    <View style={{ marginBottom: space.lg }}>
      <Segmented value={mode} onChange={setMode} options={[{ key: 'date', label: 'Date' }, { key: 'friends', label: 'Friends' }]} style={{ maxWidth: wide ? 320 : undefined }} />
      <Text style={[styles.sub, { marginTop: 8 }]} accessibilityLiveRegion="polite">{friends ? 'Showing Friends suggestions' : 'Showing Date suggestions'}</Text>
    </View>
  ) : friends ? <Text style={[styles.h, { marginBottom: space.md }]} accessibilityRole="header">Friends</Text> : null;

  // Shown inside a community: the choice, and why a community shows nobody yet (small, or by introduction only).
  const communityChoice = !friends && (browseCommunities.length || query.community) ? (
    <View style={{ marginBottom: space.md, maxWidth: wide ? 420 : undefined }}>
      <SelectField label="Show" value={query.community || ''} onChange={(v) => setQuery((s) => ({ ...s, community: v || undefined, page: 1 }))}
        options={[{ value: '', label: 'Everyone who fits' }, ...browseCommunities.map((c) => ({ value: c.key, label: `Only ${c.name}` })), ...(query.community && !browseCommunities.some((c) => c.key === query.community) ? [{ value: query.community, label: data?.community ? `Only ${data.community.name}` : 'Only this community' }] : [])]} />
    </View>
  ) : null;
  const communityNoticeCodes = ['COMMUNITY_SMALL', 'INTRODUCTIONS_ONLY'];
  const inCommunityNotice = data?.notice && !stale && communityNoticeCodes.includes(data.notice.code) ? (
    <InfoNote icon="people-circle-outline" text={data.notice.text} style={{ marginBottom: space.lg }}>
      <Button title="Show everyone who fits" variant="outline" size="sm" full={false} onPress={showEveryone} style={{ marginTop: space.sm }} />
    </InfoNote>
  ) : null;

  // Looking for Casual while Casual is paused.
  const casualNotice = data?.notice && !stale && !communityNoticeCodes.includes(data.notice.code) ? (
    <InfoNote tone="amber" icon="pause-circle-outline" text={data.notice.text || MATCHING_TEXT.casualPaused} style={{ marginBottom: space.lg }}>
      <Button title="Open Matching settings" variant="outline" size="sm" full={false} onPress={() => navigation.navigate('MatchingSettings')} style={{ marginTop: space.sm }} />
    </InfoNote>
  ) : null;

  const filtered = !!(query.q || activeFilters);
  const empty = query.community && !filtered
    ? { title: 'No one in this community fits your choices yet', text: 'Members appear here as they join and are verified. Your usual matching choices still apply both ways.', action: 'Show everyone who fits', onAction: showEveryone }
    : filtered
    ? { title: 'No profiles match your search', text: 'Try a different search or fewer filters.', action: 'Clear search & filters', onAction: () => { setQ(''); setQuery({ page: 1, sort: query.sort, mode: query.mode }); } }
    : friends
      ? { title: 'No one to suggest yet', text: 'Friends is new, so check again soon, or widen the ages in Settings > Matching.', action: 'Open Matching settings', onAction: () => navigation.navigate('MatchingSettings') }
      : { title: casualOnly ? 'No one in Casual fits your preferences yet' : 'No new profiles right now', text: 'Check back soon, widen who you would like to meet or your partner preferences, or look again at profiles you skipped (Saved, then Not interested).', action: 'Open Matching settings', onAction: () => navigation.navigate('MatchingSettings') };

  const notice = skipped ? (
    <View style={{ marginBottom: space.lg }}>
      <SkippedNotice name={skipped.name} onUndo={undoSkip} busy={undoing} onDismiss={() => setSkipped(null)} onOpenList={() => navigation.setParams({ tab: 'saved', list: 'skipped' })} />
    </View>
  ) : null;

  // Date asks first who the member would like to meet (members from before this choice existed).
  const meetFirst = !friends && !stale && data?.needs === 'date_genders';
  const saveMeet = async (genders: string[]) => {
    await MatchingApi.update({ date: { genders } });
    refreshUser().catch(() => {});
    toast.show('Saved');
    reload();
  };

  const list = meetFirst ? (
    <Card>
      <Txt variant="section" accessibilityRole="header">{MEET_TEXT.question}</Txt>
      <MeetChooser intro={MEET_TEXT.discover} initial={meetChoiceOf(user?.profile)} saveLabel="Show people" onSave={saveMeet} />
    </Card>
  ) : (loading && !data) || (stale && !error) ? <View accessibilityLabel="Loading profiles"><SkeletonList rows={3} /></View> : error && query.community && errorCode === 'NOT_FOUND' ? (
    <InfoNote tone="amber" icon="people-circle-outline" text="This community is not open to you at the moment. Settings, Personalised matchmaking shows why.">
      <Button title="Show everyone who fits" variant="outline" size="sm" full={false} onPress={showEveryone} style={{ marginTop: space.sm }} />
    </InfoNote>
  ) : error && (!data || stale) ? (
    errorCode === MEMBERSHIP_REQUIRED ? <MembershipNeeded title="Discovering people needs a membership" navigation={navigation} /> : errorCode === LIMIT_REACHED ? <LimitReached message={error} period={limitPeriod(errorDetails)} navigation={navigation} /> : <ErrorState message={error} onRetry={reload} />
  ) : !data?.items.length ? (
    // While Casual is paused the notice above says why the list is empty.
    data?.notice && !filtered ? null : <Card><EmptyState icon={friends ? 'people-outline' : 'compass-outline'} tint="blue" title={empty.title} text={empty.text} action={empty.action} onAction={empty.onAction} /></Card>
  ) : (
    <View style={{ gap: space.lg }} ref={listTop}>
      {/* The page asked for was refused at a limit: the page already shown stays, with the reason. */}
      {error && errorCode === LIMIT_REACHED ? <LimitNote message={error} period={limitPeriod(errorDetails)} navigation={navigation} /> : null}
      {!wide && data.newProfiles.length ? (
        <View>
          <Text style={styles.h}>Recommended for you</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingVertical: 10 }}>
            {data.items.slice(0, 8).map((p) => (
              <Pressable key={p.id} onPress={() => view(p)} style={{ alignItems: 'center', width: 64 }} accessibilityRole="button" accessibilityLabel={`${nameAge(p)}. View profile`}>
                <Avatar uri={p.photoUrl} name={p.name} size={56} online={p.online} />
                <Text style={styles.miniName} numberOfLines={1}>{p.name}</Text>
                {p.age ? <Text style={styles.miniAge}>{p.age}</Text> : null}
              </Pressable>
            ))}
          </ScrollView>
          <TextLink title="How suggestions work" icon="information-circle-outline" size={13} onPress={() => setInfoOpen(true)} style={{ alignSelf: 'flex-start' }} />
        </View>
      ) : wide ? (
        <View>
          <Text style={styles.h} accessibilityRole="header">Recommended for you</Text>
          <Text style={styles.sub}>{friends ? 'Profiles based on your Friends choices and what you have in common.' : 'Profiles based on your preferences and what you have in common.'} Page {data.page} of {data.totalPages}, {data.total} {data.total === 1 ? 'profile' : 'profiles'}.</Text>
          <TextLink title="How suggestions work" icon="information-circle-outline" size={13} onPress={() => setInfoOpen(true)} style={{ marginTop: 4, alignSelf: 'flex-start' }} />
        </View>
      ) : (
        <TextLink title="How suggestions work" icon="information-circle-outline" size={13} onPress={() => setInfoOpen(true)} style={{ alignSelf: 'flex-start' }} />
      )}
      {shown.map((p) => wide ? (
        <DiscoverRow key={p.id} p={p} mode={mode} selected={selected === p.id} sent={sent[p.id]} onSelect={() => setSelected(p.id)} onView={() => view(p)} onInterest={() => interest(p)} onBookmark={() => bookmark({ ...p, mode: p.mode || mode }, (on) => updatePerson(p.id, { bookmarked: on }))} onSkip={() => skip(p)} />
      ) : (
        <DiscoverCard key={p.id} p={p} mode={mode} sent={sent[p.id]} onView={() => view(p)} onInterest={() => interest(p)} onBookmark={() => bookmark({ ...p, mode: p.mode || mode }, (on) => updatePerson(p.id, { bookmarked: on }))} onSkip={() => skip(p)} />
      ))}
      {wide ? <Pager page={data.page} totalPages={data.totalPages} onChange={goToPage} label="Discover pages" /> : (
        <View style={{ alignItems: 'center', gap: 8 }}>
          <Text style={styles.sub} accessibilityLiveRegion="polite">Showing {shown.length} of {data.total} {data.total === 1 ? 'profile' : 'profiles'}</Text>
          {moreError ? <Text style={[styles.sub, { color: colors.danger }]} accessibilityLiveRegion="polite">{moreError}</Text> : null}
          {canShowMore ? <Button title={moreError ? 'Try again' : 'Show more profiles'} variant="outline" size="sm" full={false} loading={moreBusy} onPress={showMore} /> : null}
        </View>
      )}
      {!wide && data.newProfiles.length ? (
        <View>
          <Text style={styles.h}>New Profiles</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingVertical: 10 }}>
            {data.newProfiles.map((p) => (
              <Pressable key={p.id} onPress={() => view(p)} style={{ alignItems: 'center', width: 64 }} accessibilityRole="button" accessibilityLabel={`${nameAge(p)}. View profile`}>
                <Avatar uri={p.photoUrl} name={p.name} size={56} online={p.online} />
                <Text style={styles.miniName} numberOfLines={1}>{p.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );

  return (
    <Screen variant="none" tab refreshing={refreshing} onRefresh={refresh} maxWidth={wide ? 560 : undefined} asideWidth={440}
      aside={wide && selected && !stale ? <PreviewPanel key={selected} userId={selected} name={data?.items.find((p) => p.id === selected)?.name} mode={mode} navigation={navigation} onChanged={reload} onSkipped={(p) => setSkipped({ id: p.id, name: p.name })} />
        : wide && !stale && data?.previewCounted && data.items.length ? <Card><Txt variant="body">Choose someone to see their profile here. Each new profile you open counts towards your limit.</Txt></Card> : undefined}>
      {header}
      {modeSwitch}
      {communityChoice}
      {searchBar}
      {inCommunityNotice}
      {casualNotice}
      {notice}
      {list}
      <FiltersSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} query={query} mode={mode} casualPool={!friends && isInCasualPool(user?.profile)} onApply={(f) => { setQuery((s) => ({ ...s, ...f, page: 1 })); setFiltersOpen(false); }} />
      <SuggestionsInfo visible={infoOpen} onClose={() => setInfoOpen(false)} />
    </Screen>
  );
}

function PreviewPanel({ userId, name, mode, navigation, onChanged, onSkipped }: { userId: string; name?: string; mode: MatchingMode; navigation: any; onChanged: () => void; onSkipped: (p: Person) => void }) {
  const { data, error, errorCode, errorDetails, loading, reload } = useLoad(() => People.get(userId, mode), [userId, mode], { onFocus: false });
  const { bar, menu, dialog } = usePersonActions(data, () => { reload(); onChanged(); }, navigation, { onSkipped });
  return (
    <View>
      <Card>
        {loading && !data ? <Loading label="Loading profile" /> : error && (!data || errorCode === LIMIT_REACHED) ? (
          errorCode === MEMBERSHIP_REQUIRED ? <MembershipNeeded title="Viewing new profiles needs a membership" navigation={navigation} person={{ id: userId, name: name || 'this member' }} /> : errorCode === LIMIT_REACHED ? <LimitReached message={error} period={limitPeriod(errorDetails)} navigation={navigation} person={{ id: userId, name: name || 'this member' }} /> : <ErrorState title="This profile is not available" message={error} onRetry={reload} />
        ) : data ? (
          <>
            {data.mode === 'friends' ? <FriendsProfileDetail p={data} compact headerRight={menu} /> : <ProfileDetail p={data} compact headerRight={menu} />}
            <View style={{ marginTop: space.lg }}>{bar}</View>
          </>
        ) : null}
      </Card>
      {dialog}
    </View>
  );
}

/** In the Casual pool: looking for Casual, or open to casual with a type that allows it (services/matching.js). */
const isInCasualPool = (p?: { intent?: string; openToCasual?: boolean; dateMode?: boolean } | null) =>
  !!p && p.dateMode !== false && (p.intent === 'casual' || (!!p.openToCasual && OPEN_TO_CASUAL_TYPES.includes(p.intent || '')));

const keysOf = (v?: string) => (v ? v.split(',').filter(Boolean) : []);

function FiltersSheet({ open, onClose, query, onApply, mode, casualPool }: { open: boolean; onClose: () => void; query: DiscoverQuery; onApply: (f: Partial<DiscoverQuery>) => void; mode: MatchingMode; casualPool: boolean }) {
  const [f, setF] = useState<Partial<DiscoverQuery>>(query);
  useEffect(() => { if (open) setF(query); }, [open]);
  const ages = Array.from({ length: 43 }, (_, i) => String(18 + i));
  const activitiesOn = useFeature('activities');
  const casualOn = useFeature('casual_mode');
  const { height } = useWindowDimensions();
  const friends = mode === 'friends';
  // Casual is listed only for members in the Casual pool.
  const types = [...OFFERED_INTENTS, ...(casualOn && casualPool ? INTENTS.filter((i) => i.casual) : [])];
  const chosenTypes = keysOf(f.lookingFor);
  const chosenActivities = keysOf(f.activities);
  const chosenStages = keysOf(f.careerStage);
  const toggleKey = (k: 'lookingFor' | 'activities' | 'careerStage', key: string, max?: number) => setF((s) => {
    const cur = keysOf(s[k]);
    const next = cur.includes(key) ? cur.filter((x) => x !== key) : max && cur.length >= max ? cur : [...cur, key];
    return { ...s, [k]: next.join(',') };
  });
  return (
    <Sheet visible={open} onClose={onClose} title="Filters" maxWidth={480}>
      <ScrollView style={{ maxHeight: Math.max(280, Math.round(height * 0.62)) }} contentContainerStyle={{ paddingBottom: 4 }}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}><SelectField label="Age from" value={f.ageMin ? String(f.ageMin) : ''} options={ages} onChange={(v) => setF((s) => ({ ...s, ageMin: Number(v) }))} placeholder="Any" /></View>
        <View style={{ flex: 1 }}><SelectField label="Age to" value={f.ageMax ? String(f.ageMax) : ''} options={ages} onChange={(v) => setF((s) => ({ ...s, ageMax: Number(v) }))} placeholder="Any" /></View>
      </View>
      <SelectField label="Location" value={f.location || ''} options={[]} search={(q) => searchPlaceFilter(q)} searchPlaceholder="Type a city, state or country" onChange={(v) => setF((s) => ({ ...s, location: v }))} placeholder="Any" title="Location" />
      {/* Friends never filters on dating details. */}
      {!friends ? <SelectField label="Education" value={f.education || ''} options={['', 'B.Tech', "Bachelor", "Master", 'MBA', 'MBBS', 'PhD'].map((x) => ({ value: x, label: x || 'Any' }))} onChange={(v) => setF((s) => ({ ...s, education: v }))} placeholder="Any" /> : null}
      {!friends ? <SelectField label="Profession" value={f.profession || ''} options={[]} search={(q) => ({ options: [...(q.trim() ? [] : [{ value: '', label: 'Any' }]), ...searchOccupations(q)] })} searchPlaceholder="Search, for example founder, doctor" onChange={(v) => setF((s) => ({ ...s, profession: v }))} placeholder="Any" title="Profession" /> : null}
      <CheckRow label="Verified members only" checked={!!f.verifiedOnly} onPress={() => setF((s) => ({ ...s, verifiedOnly: !s.verifiedOnly }))} />
      {!friends ? (
        <View style={{ marginTop: space.md }}>
          <Text style={styles.filterHead} accessibilityRole="header">Looking for</Text>
          <Text style={styles.sub}>People looking for any of these.</Text>
          {types.map((t) => <CheckRow key={t.value} label={t.label} boxed={false} checked={chosenTypes.includes(t.value)} onPress={() => toggleKey('lookingFor', t.value)} />)}
        </View>
      ) : null}
      {!friends ? (
        <View style={{ marginTop: space.md }}>
          <Text style={styles.filterHead} accessibilityRole="header">Career stage</Text>
          <Text style={styles.sub}>People who chose any of these and show their profession.</Text>
          {CAREER_STAGES.map((c) => <CheckRow key={c.key} label={c.label} boxed={false} checked={chosenStages.includes(c.key)} onPress={() => toggleKey('careerStage', c.key)} />)}
        </View>
      ) : null}
      {activitiesOn ? (
        <View style={{ marginTop: space.md }}>
          <ToggleRow title="Free this week only" description="People who are free to meet this week." value={!!f.freeThisWeek} onChange={(v) => setF((s) => ({ ...s, freeThisWeek: v }))} last />
          <Text style={[styles.filterHead, { marginTop: space.md }]} accessibilityRole="header">Activities</Text>
          <Text style={styles.sub} accessibilityLiveRegion="polite">{chosenActivities.length >= MAX_ACTIVITIES ? `You have chosen ${MAX_ACTIVITIES}. Untick one to choose another.` : `People who enjoy any of these. Choose up to ${MAX_ACTIVITIES}.`}</Text>
          {ACTIVITY_GROUPS.map((g) => (
            <View key={g}>
              <Text style={styles.groupHead}>{g}</Text>
              {ACTIVITIES.filter((a) => a.group === g).map((a) => {
                const on = chosenActivities.includes(a.key);
                return <CheckRow key={a.key} label={a.label} boxed={false} checked={on} disabled={!on && chosenActivities.length >= MAX_ACTIVITIES} onPress={() => toggleKey('activities', a.key, MAX_ACTIVITIES)} />;
              })}
            </View>
          ))}
        </View>
      ) : null}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
        <View style={{ flex: 1 }}><Button title="Clear" variant="ghost" onPress={() => onApply({ ageMin: undefined, ageMax: undefined, location: '', education: '', profession: '', verifiedOnly: false, lookingFor: '', careerStage: '', activities: '', freeThisWeek: false })} /></View>
        <View style={{ flex: 1 }}><Button title="Apply" onPress={() => onApply(f)} /></View>
      </View>
    </Sheet>
  );
}

// ---------------- Requests ----------------

function RequestsTab({ header, navigation }: { header: React.ReactNode; navigation: any }) {
  const { wide } = useLayout();
  const toast = useToast();
  const [sub, setSub] = useState<'received' | 'sent'>('received');
  const [selected, setSelected] = useState<string | null>(null);
  const { data, setData, error, loading, reload, refreshing, refresh } = useLoad(() => Requests.list());
  useLiveRefresh((s) => s.requests.pending, reload);
  const block = useBlock(reload);
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (r: RequestItem, kind: 'accept' | 'decline' | 'withdraw') => {
    setBusy(r.id + kind);
    const friendRequest = r.mode === 'friends';
    try {
      if (kind === 'accept') {
        const res = await Requests.accept(r.id);
        toast.show(friendRequest ? 'You are now connected as friends.' : `You and ${r.person.name} are now connected`);
        openConnection(navigation, res);
      } else if (kind === 'decline') { await Requests.decline(r.id); toast.show('Request declined', 'info'); }
      else { await Requests.withdraw(r.id); toast.show(friendRequest ? 'Friend request withdrawn' : 'Interest withdrawn', 'info'); }
      setData((d) => d && { received: d.received.filter((x) => x.id !== r.id), sent: d.sent.filter((x) => x.id !== r.id) });
    } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(null); }
  };

  const items = data ? data[sub] : [];
  const sel = items.find((r) => r.id === selected) || (wide ? items[0] : undefined);
  const hasFriends = items.some((r) => r.mode === 'friends');
  const profile = (r: RequestItem) => navigation.navigate('PersonProfile', { userId: r.person.id, ...(r.mode === 'friends' ? { mode: 'friends' } : {}) });

  return (
    <Screen variant="none" tab refreshing={refreshing} onRefresh={refresh} maxWidth={wide ? 720 : undefined} asideWidth={380}
      aside={wide && sel ? <RequestDetail r={sel} sub={sub} navigation={navigation} onAct={act} busy={busy} /> : undefined}>
      {header}
      {loading && !data ? <SkeletonList rows={4} /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : data ? (
        <>
          <UnderlineTabs value={sub} onChange={setSub} options={[{ key: 'received', label: `Received (${data.received.length})` }, { key: 'sent', label: `Sent (${data.sent.length})` }]} style={{ marginBottom: space.lg }} />
          <Text style={styles.h}>{sub === 'received' ? 'Received Requests' : 'Sent Requests'}</Text>
          <Text style={[styles.sub, { marginBottom: space.md }]}>{sub === 'received' ? (hasFriends ? 'People who sent you interest or a friend request.' : 'People who are interested in you.') : (hasFriends ? 'People you sent interest or a friend request to.' : 'People you have shown interest in.')}</Text>
          {!items.length ? (
            <Card><EmptyState icon={sub === 'received' ? 'heart-outline' : 'paper-plane-outline'} tint="pink" title={sub === 'received' ? 'No requests yet' : 'No pending requests'} text={sub === 'received' ? 'When someone expresses interest in you, it will appear here.' : 'Interest you send appears here until the other person responds.'} action="Explore Discover" onAction={() => navigation.setParams({ tab: 'discover' })} /></Card>
          ) : (
            <View style={{ gap: 12 }}>
              {items.map((r) => (
                <Pressable key={r.id} onPress={() => (wide ? setSelected(r.id) : profile(r))} accessibilityRole="button" accessibilityLabel={requestLabel(r, sub)}
                  style={[styles.reqCard, wide && sel?.id === r.id && { borderColor: colors.primary }]}>
                  <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                    <Avatar uri={r.person.photoUrl} name={r.person.name} size={56} online={r.person.online} />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Text style={styles.name}>{nameAge(r.person)}</Text>{r.person.verified ? <VerifiedTick size={15} /> : null}</View>
                      {wide ? (r.mode === 'friends' ? <Text style={styles.kindLine}>Friend request</Text> : null)
                        // On phones the state and the time are a line here, so the details below get the full width.
                        : <Text style={styles.kindLine} numberOfLines={2}>{`${stateLine(r, sub)} · ${timeAgo(r.createdAt)}`}</Text>}
                      <Meta icon="location-outline" text={r.person.location} />
                      {r.mode !== 'friends' ? <Meta icon="briefcase-outline" text={r.person.profession} /> : null}
                      <Meta icon="bicycle-outline" text={suggestedLine(r)} />
                    </View>
                    {wide ? (
                      <View style={{ alignItems: 'flex-end', gap: 6 }}>
                        <RequestState r={r} sub={sub} />
                        <Text style={styles.time}>{timeAgo(r.createdAt)}</Text>
                      </View>
                    ) : null}
                    <ActionMenu actions={[
                      { label: 'View profile', icon: 'person-outline', onPress: () => profile(r) },
                      { label: 'Report', icon: 'flag-outline', onPress: () => navigation.navigate('ReportFlow', { userId: r.person.id, name: r.person.name }) },
                      { label: 'Block', icon: 'ban-outline', danger: true, onPress: () => block.ask(r.person.id, r.person.name) },
                    ]} />
                  </View>
                  {r.message ? <Text style={styles.msg}>“{r.message}”</Text> : null}
                  {!wide ? (
                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                      {sub === 'received' ? (
                        <>
                          <View style={{ flex: 1 }}><Button title="Decline" variant="ghost" size="sm" onPress={() => act(r, 'decline')} loading={busy === r.id + 'decline'} /></View>
                          <View style={{ flex: 1 }}><Button title="Accept" size="sm" onPress={() => act(r, 'accept')} loading={busy === r.id + 'accept'} /></View>
                        </>
                      ) : <Button title="Withdraw" variant="outline" size="sm" full={false} onPress={() => act(r, 'withdraw')} loading={busy === r.id + 'withdraw'} style={{ marginLeft: 'auto' }} accessibilityLabel={r.mode === 'friends' ? `Withdraw your friend request to ${r.person.name}` : `Withdraw your interest in ${r.person.name}`} />}
                    </View>
                  ) : null}
                </Pressable>
              ))}
            </View>
          )}
        </>
      ) : null}
      {block.dialog}
    </Screen>
  );
}

/** The state of a request in words. */
const stateLine = (r: RequestItem, sub: 'received' | 'sent') => (r.mode === 'friends'
  ? (sub === 'received' ? 'Friend request' : 'Friend request. Waiting for response')
  : (sub === 'received' ? 'Interested in you' : 'Waiting for response'));

/** "Friend request" and the suggested activity, read out with the person. */
const requestLabel = (r: RequestItem, sub: 'received' | 'sent') => [nameAge(r.person), stateLine(r, sub), suggestedLine(r)].filter(Boolean).join('. ');

/** "Suggested: a walk". */
const suggestedLine = (r: RequestItem) => (r.activity ? `Suggested: ${activityRefsSentence([r.activity])}` : '');

/** The state of a request. A received friend request already says "Friend request", so it has no pill. */
function RequestState({ r, sub }: { r: RequestItem; sub: 'received' | 'sent' }) {
  if (r.mode === 'friends' && sub === 'received') return null;
  return <StatePill state={sub === 'received' ? 'interest_received' : 'waiting'} />;
}

function RequestDetail({ r, sub, navigation, onAct, busy }: { r: RequestItem; sub: 'received' | 'sent'; navigation: any; onAct: (r: RequestItem, k: any) => void; busy: string | null }) {
  const p = r.person;
  const friendRequest = r.mode === 'friends';
  return (
    <Card>
      <Txt variant="section">Request details</Txt>
      <Txt variant="caption" style={{ marginBottom: space.md }}>View profile and respond to this request.</Txt>
      <View style={{ alignItems: 'center', marginBottom: space.md }}><Avatar uri={p.photoUrl} name={p.name} size={120} rounded /></View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Text style={styles.name}>{nameAge(p)}</Text>{p.verified ? <VerifiedTick /> : null}{p.online ? <StatePill state="online" /> : null}</View>
      {friendRequest ? <Text style={styles.kindLine}>Friend request</Text> : null}
      <Meta icon="location-outline" text={p.location} />
      {!friendRequest ? <Meta icon="briefcase-outline" text={p.profession} /> : null}
      <Meta icon="bicycle-outline" text={suggestedLine(r)} lines={2} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}><RequestState r={r} sub={sub} /><Text style={styles.time}>{timeAgo(r.createdAt)}</Text></View>
      {p.bio ? <View style={styles.quoteBox}><Text style={styles.msg}>“{p.bio}”</Text></View> : null}
      {p.interests.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>{p.interests.slice(0, 5).map((t) => <StatePill key={t} state="x" label={t} />)}</View> : null}
      <Button title="View full profile" variant="text" size="sm" onPress={() => navigation.navigate('PersonProfile', { userId: p.id, ...(friendRequest ? { mode: 'friends' } : {}) })} style={{ marginTop: 8 }} />
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
        {sub === 'received' ? (
          <>
            <View style={{ flex: 1 }}><Button title="Decline" variant="ghost" size="sm" onPress={() => onAct(r, 'decline')} loading={busy === r.id + 'decline'} /></View>
            <View style={{ flex: 1 }}><Button title="Accept" size="sm" onPress={() => onAct(r, 'accept')} loading={busy === r.id + 'accept'} /></View>
          </>
        ) : <View style={{ flex: 1 }}><Button title="Withdraw" variant="outline" size="sm" onPress={() => onAct(r, 'withdraw')} loading={busy === r.id + 'withdraw'} /></View>}
      </View>
    </Card>
  );
}

// ---------------- Active ----------------

const STAGE_COLOR: Record<string, string> = { connect: colors.primary, understand: colors.primary, reflect: colors.warning, discuss: colors.primaryHover, agree: colors.primary, family: colors.mint, reflect_again: colors.warning, decision: colors.navy };

function ActiveTab({ header, navigation }: { header: React.ReactNode; navigation: any }) {
  const { wide } = useLayout();
  const toast = useToast();
  const { data, error, loading, reload, refreshing, refresh } = useLoad(() => ConnApi.list());
  const [showClosed, setShowClosed] = useState(false);
  const [confirm, setConfirm] = useState<{ c: ConnectionItem; kind: 'pause' | 'close' } | null>(null);
  const block = useBlock(reload);
  const act = async (c: ConnectionItem, kind: 'pause' | 'resume' | 'close') => {
    try {
      if (kind === 'pause') await ConnApi.pause(c.id);
      else if (kind === 'resume') await ConnApi.resume(c.id);
      else await ConnApi.close(c.id);
      toast.show(kind === 'pause' ? 'Connection paused' : kind === 'resume' ? 'Connection resumed' : 'Connection closed respectfully', 'info');
      setConfirm(null);
      reload();
    } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  // Friends and casual connections have no stages: their main button is Message.
  const kindOf = (c: ConnectionItem) => c.kind || 'setu';
  const profile = (c: ConnectionItem) => navigation.navigate('PersonProfile', { userId: c.person.id, ...(kindOf(c) === 'friends' ? { mode: 'friends' } : {}) });
  const chat = (c: ConnectionItem) => c.chatId && navigation.navigate('ChatThread', { chatId: c.chatId });
  const menu = (c: ConnectionItem) => (
    <ActionMenu actions={[
      ...(c.chatId ? [{ label: 'Open chat', icon: 'chatbubble-ellipses-outline' as const, onPress: () => chat(c) }] : []),
      { label: 'View profile', icon: 'person-outline', onPress: () => profile(c) },
      ...(kindOf(c) !== 'setu' ? [{ label: 'Your connection', icon: 'trail-sign-outline' as const, onPress: () => navigation.navigate('Journey', { connectionId: c.id }) }] : []),
      ...(c.status === 'active' ? [{ label: 'Pause connection', icon: 'pause-circle-outline' as const, onPress: () => setConfirm({ c, kind: 'pause' }) }] : []),
      ...(c.status !== 'closed' ? [{ label: 'Close respectfully', icon: 'close-circle-outline' as const, onPress: () => setConfirm({ c, kind: 'close' }) }] : []),
      { label: 'Block', icon: 'ban-outline', danger: true, onPress: () => block.ask(c.person.id, c.person.name) },
    ]} />
  );
  const rail = wide ? (
    <>
      <Card>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><Ionicons name="trail-sign-outline" size={18} color={colors.primary} /><Txt variant="section">Your Journey</Txt></View>
        <Txt variant="caption" style={{ marginBottom: 12 }}>Build meaningful connections at your own pace.</Txt>
        {[['Connect', 'You have connected with someone'], ['Understand', 'Get to know each other better'], ['Reflect', 'Share values, background and expectations'], ['Discuss', "When you're both ready to take the next step"]].map(([t, d], i) => (
          <View key={t} style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
            <Ionicons name={i === 0 ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={i === 0 ? colors.primary : colors.borderStrong} />
            <View style={{ flex: 1 }}><Text style={styles.railT}>{t}</Text><Text style={styles.time}>{d}</Text></View>
          </View>
        ))}
      </Card>
      <Card tone="tint"><View style={{ flexDirection: 'row', gap: 10 }}><Ionicons name="heart-outline" size={18} color={colors.dangerStrong} /><Text style={[styles.sub, { flex: 1, marginTop: 0 }]}>Take your time. Meaningful connections grow at your pace.</Text></View></Card>
    </>
  ) : undefined;

  return (
    <Screen variant="none" tab refreshing={refreshing} onRefresh={refresh} aside={rail} maxWidth={wide ? 820 : undefined}>
      {header}
      {loading && !data ? <SkeletonList rows={3} /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : data ? (
        <>
          <Text style={styles.h}>Active Connections</Text>
          <Text style={[styles.sub, { marginBottom: space.md }]}>People you are connected with and exploring.</Text>
          {!data.active.length ? <Card><EmptyState icon="people-outline" tint="blue" title="No active connections" text="When you accept a request, or someone accepts yours, your connection appears here." action="Explore Discover" onAction={() => navigation.setParams({ tab: 'discover' })} /></Card> : (
            <View style={{ gap: 12 }}>
              {data.active.map((c) => kindOf(c) !== 'setu' ? (
                <PersonLine key={c.id} p={c.person} subtitle={kindOf(c) === 'friends' ? undefined : c.person.profession} onPress={() => profile(c)}
                  extra={!wide ? (
                    <View style={{ marginTop: 6, gap: 6 }}>
                      <Text style={styles.kindLine}>{kindOf(c) === 'casual' ? 'Casual' : 'Friends'}</Text>
                      {c.chatId ? <Button title="Message" variant="outline" size="sm" icon="chatbubble-ellipses-outline" onPress={() => chat(c)} accessibilityLabel={`Message ${c.person.name}`} /> : null}
                    </View>
                  ) : <Text style={[styles.kindLine, { marginTop: 4 }]}>{kindOf(c) === 'casual' ? 'Casual' : 'Friends'}</Text>}
                  right={wide ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                      {c.chatId ? <Button title="Message" variant="outline" size="sm" icon="chatbubble-ellipses-outline" full={false} onPress={() => chat(c)} accessibilityLabel={`Message ${c.person.name}`} /> : null}
                      {menu(c)}
                    </View>
                  ) : menu(c)} />
              ) : (
                <PersonLine key={c.id} p={c.person} subtitle={c.person.profession} onPress={() => profile(c)}
                  extra={!wide ? <View style={{ marginTop: 6, gap: 6 }}><Text style={[styles.stage, { color: STAGE_COLOR[c.stage] }]}>Setu: {c.stageTitle}</Text><StageDots index={c.stageIndex} color={STAGE_COLOR[c.stage]} /><Button title="Continue Journey" variant="outline" size="sm" arrow onPress={() => navigation.navigate('Journey', { connectionId: c.id })} /></View> : undefined}
                  right={wide ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                      <View style={{ alignItems: 'center', gap: 6 }}><StatePill state="x" label={`Setu: ${c.stageTitle}`} /><StageDots index={c.stageIndex} color={STAGE_COLOR[c.stage]} /></View>
                      <Button title="Continue Journey" variant="outline" size="sm" arrow full={false} onPress={() => navigation.navigate('Journey', { connectionId: c.id })} />
                      {menu(c)}
                    </View>
                  ) : menu(c)} />
              ))}
            </View>
          )}
          <Text style={[styles.h, { marginTop: space.xl }]}>Paused Connections</Text>
          <Text style={[styles.sub, { marginBottom: space.md }]}>People you or they have paused for now.</Text>
          {!data.paused.length ? <Text style={styles.sub}>No paused connections.</Text> : (
            <View style={{ gap: 12 }}>
              {data.paused.map((c) => (
                <PersonLine key={c.id} p={c.person} onPress={() => profile(c)}
                  extra={<Text style={styles.time}>{kindOf(c) === 'friends' ? 'Friends. ' : kindOf(c) === 'casual' ? 'Casual. ' : ''}{c.pausedByMe ? 'Paused by you' : 'Paused by them'} on {formatDate(c.pausedAt)}</Text>}
                  right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>{c.pausedByMe ? <Button title="Resume" variant="outline" size="sm" full={false} onPress={() => act(c, 'resume')} /> : null}{menu(c)}</View>} />
              ))}
            </View>
          )}
          <Pressable onPress={() => setShowClosed((s) => !s)} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.xl, minHeight: 44 }} accessibilityRole="button" aria-expanded={showClosed}>
            <View style={{ flex: 1 }}><Text style={styles.h}>Completed / Closed</Text><Text style={styles.sub}>Connections that you or they closed. Their chats have ended for both of you.</Text></View>
            <Text style={styles.link}>{showClosed ? 'Hide' : `View (${data.closed.length})`}</Text>
          </Pressable>
          {showClosed ? (
            <View style={{ gap: 12, marginTop: space.md }}>
              {!data.closed.length ? <Text style={styles.sub}>No closed connections.</Text> : null}
              {data.closed.map((c) => <PersonLine key={c.id} p={c.person} onPress={() => profile(c)} extra={<Text style={styles.time}>Closed on {formatDate(c.closedAt)}</Text>} right={<StatePill state="closed" />} />)}
            </View>
          ) : null}
        </>
      ) : null}
      <ConfirmDialog visible={!!confirm} title={confirm?.kind === 'pause' ? `Pause your connection with ${confirm?.c.person.name}?` : `Close your connection with ${confirm?.c.person.name}?`}
        message={confirm?.kind === 'pause' ? 'You can resume at any time. They will see that the connection is paused, not why.' : CLOSE_CONNECTION_MESSAGE}
        confirmLabel={confirm?.kind === 'pause' ? 'Pause' : 'Close connection'} destructive={confirm?.kind === 'close'} icon={confirm?.kind === 'pause' ? 'pause' : 'close'} tint={confirm?.kind === 'pause' ? 'amber' : undefined}
        onCancel={() => setConfirm(null)} onConfirm={() => confirm && act(confirm.c, confirm.kind)} />
      {block.dialog}
    </Screen>
  );
}

// ---------------- Saved and Not interested ----------------

type SavedList = 'saved' | 'skipped';

/** The member's own private lists: profiles saved for later, and profiles marked Not interested (with "Show again"). */
function SavedTab({ header, navigation, list: listParam }: { header: React.ReactNode; navigation: any; list?: string }) {
  const { wide } = useLayout();
  const toast = useToast();
  const list: SavedList = listParam === 'skipped' ? 'skipped' : 'saved';
  const [pages, setPages] = useState<Record<SavedList, number>>({ saved: 1, skipped: 1 });
  const page = pages[list];
  const { data, setData, error, loading, reload, refreshing, refresh } = useLoad(() => (list === 'saved' ? People.bookmarks(page) : People.skips(page)), [list, page]);
  const [busy, setBusy] = useState<string | null>(null);
  const saved = list === 'saved';

  const remove = async (p: Person) => {
    setBusy(p.id);
    try {
      if (saved) { await People.bookmark(p.id, false, p.mode); toast.show(`${p.name} removed from Saved`, 'info'); }
      else { await People.unskip(p.id); toast.show(`${p.name} can appear in your Discover again`, 'info'); }
      setData((d) => d && { ...d, items: d.items.filter((x) => x.id !== p.id), total: Math.max(0, d.total - 1) });
      reload();
    } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(null); }
  };

  return (
    <Screen variant="none" tab refreshing={refreshing} onRefresh={refresh} maxWidth={wide ? 720 : undefined}>
      {header}
      <UnderlineTabs value={list} onChange={(l) => navigation.setParams({ list: l })} options={[{ key: 'saved', label: 'Saved' }, { key: 'skipped', label: 'Not interested' }]} style={{ marginBottom: space.lg }} />
      <Text style={styles.h} accessibilityRole="header">{saved ? 'Saved for later' : 'Not interested'}</Text>
      <Text style={[styles.sub, { marginBottom: space.md }]}>{saved
        ? 'Profiles you saved to look at again. Only you can see this list, and nobody is told when you save them.'
        : 'Profiles you marked Not interested. They stay out of your Discover until you show them again. Only you can see this list, and nobody is told.'}</Text>
      {loading && !data ? <View accessibilityLabel={saved ? 'Loading saved profiles' : 'Loading skipped profiles'}><SkeletonList rows={4} /></View> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data?.items.length ? (
        <Card>
          <EmptyState icon={saved ? 'bookmark-outline' : 'eye-off-outline'} tint="blue" title={saved ? 'Nothing saved yet' : 'No skipped profiles'}
            text={saved ? 'Use the bookmark on a profile to save it for later.' : 'When you mark a profile Not interested, it appears here so you can change your mind.'}
            action="Explore Discover" onAction={() => navigation.setParams({ tab: 'discover' })} />
        </Card>
      ) : (
        <View style={{ gap: 12 }}>
          {data.items.map((p) => (
            <PersonLine key={p.id} p={p} subtitle={p.mode === 'friends' ? undefined : p.profession} onPress={() => navigation.navigate('PersonProfile', { userId: p.id, name: p.name, ...(p.mode === 'friends' ? { mode: 'friends' } : {}) })}
              extra={<Text style={styles.time}>{p.mode === 'friends' ? 'Friends. ' : ''}{saved ? `Saved on ${formatDate(p.savedAt)}` : `Marked not interested on ${formatDate(p.skippedAt)}`}</Text>}
              right={<Button title={saved ? 'Remove' : 'Show again'} variant="outline" size="sm" full={false} loading={busy === p.id} onPress={() => remove(p)}
                accessibilityLabel={saved ? `Remove ${p.name} from Saved` : `Show ${p.name} in Discover again`} />} />
          ))}
          <Pager page={data.page} totalPages={data.totalPages} onChange={(n) => setPages((s) => ({ ...s, [list]: n }))} label={saved ? 'Saved pages' : 'Not interested pages'} />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.bold, fontSize: 28, color: colors.text },
  sub: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted, marginTop: 2 },
  h: { fontFamily: fonts.semibold, fontSize: 16.5, color: colors.text },
  // At least 200 wide: in a narrow column the sort menu moves to the next line instead.
  search: { flexGrow: 1, flexShrink: 1, flexBasis: 200, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, paddingHorizontal: 12, height: 46 },
  // minWidth 0: a web text field does not shrink below its own default width otherwise, and pushes the clear button out of the box.
  searchInput: { flex: 1, minWidth: 0, fontFamily: fonts.regular, fontSize: 14, color: colors.text, height: 44 },
  filterBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, paddingHorizontal: 14, height: 46 },
  filterText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  filterCount: { backgroundColor: colors.primary, borderRadius: 9, minWidth: 18, height: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  filterCountText: { fontFamily: fonts.bold, fontSize: 11, color: '#fff' },
  miniName: { fontFamily: fonts.medium, fontSize: 12, color: colors.text, marginTop: 4 },
  miniAge: { fontFamily: fonts.regular, fontSize: 11, color: colors.muted },
  reqCard: { backgroundColor: '#fff', borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 14 },
  name: { fontFamily: fonts.semibold, fontSize: 15.5, color: colors.text },
  time: { fontFamily: fonts.regular, fontSize: 12, color: colors.faint },
  msg: { fontFamily: fonts.regular, fontStyle: 'italic', fontSize: 13, color: colors.textSoft, marginTop: 10 },
  quoteBox: { backgroundColor: colors.bgTint, borderRadius: radius.card, padding: 12, marginTop: 12 },
  stage: { fontFamily: fonts.semibold, fontSize: 12.5 },
  railT: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.text },
  link: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.primary },
  // "Friends", "Casual", "Friend request": plain words, not pills.
  kindLine: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.textSoft, marginTop: 3 },
  filterHead: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  groupHead: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 0.4, color: colors.muted, marginTop: space.md, marginBottom: 2 },
});
