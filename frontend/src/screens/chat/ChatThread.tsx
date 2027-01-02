import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { ApiError, Chats as Api, LIMIT_REACHED, MEMBERSHIP_REQUIRED, Message, errorMessage } from '../../api';
import { LimitComposerNote, MembershipComposerNote } from '../../components/MembershipNeeded';
import { useLoad } from '../../hooks/useAsync';
import { useLayout } from '../../hooks/useLayout';
import { useLive, useLiveRefresh } from '../../context/LiveContext';
import { colors, fonts, radius, shadow, space } from '../../theme';
import { Avatar, Button, Card, EmptyState, ErrorState, IconButton, InfoNote, ListRow, Loading, Screen, StatePill, Tag, Txt, useGoBack, useToast } from '../../ui';
import { ActionMenu, useBlock, useCloseConnection } from '../../components/People';
import { MATCHING_TEXT } from '../../content/matching';

/** The server answers 410 CHAT_CLOSED once a connection is closed: the chat has ended for both people. */
const isClosedChat = (e: unknown) => e instanceof ApiError && e.code === 'CHAT_CLOSED';
import { dayLabel, formatDate, formatTime, timeAgo } from '../../utils/format';

/** Friends and casual connections have no Setu stages: their chats say what kind of connection it is. */
const KIND_LINE: Record<string, { label: string; icon: React.ComponentProps<typeof Ionicons>['name']; title: string; text: string }> = {
  friends: { label: 'Friends', icon: 'people-outline', title: 'Connected as friends', text: 'Friendship only. Say hello when you are ready.' },
  casual: { label: 'Casual', icon: 'cafe-outline', title: "You're connected", text: 'Casual. Say hello when you are ready.' },
};
const kindLine = (kind?: string | null) => (kind && kind !== 'setu' ? KIND_LINE[kind] || null : null);

/** Fallback interval; new messages normally arrive through the realtime stream. */
const POLL_MS = 20000;

/** "inperson chat page" / "Chat Interface". Polls for new messages while open. */
export function ChatThread({ route, navigation }: any) {
  const chatId = route.params?.chatId;
  const { wide } = useLayout();
  const toast = useToast();
  const goBack = useGoBack('Main');
  const { data: info, reload: reloadInfo } = useLoad(() => Api.profile(chatId), [chatId]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [needsMembership, setNeedsMembership] = useState(false);
  const [limitNote, setLimitNote] = useState<string | null>(null);
  const [kb, setKb] = useState(0);
  const { height: winH } = useWindowDimensions();
const [cardTop, setCardTop] = useState(0);
const cardRef = useRef<any>(null);
  const scroller = useRef<any>(null);
  const input = useRef<any>(null);
  const block = useBlock(() => navigation.navigate('Main', { screen: 'Chats' }));
  const close = useCloseConnection(() => navigation.navigate('Main', { screen: 'Chats' }));
  const [closed, setClosed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  // Conversation ideas: null = open by itself while the chat is empty; the member can open or hide them.
  const [ideasOpen, setIdeasOpen] = useState<boolean | null>(null);

  const fetchLatest = useCallback(async () => {
    try {
      const r = await Api.messages(chatId);
      setMessages((old) => {
        const pending = old.filter((m) => m.id.startsWith('tmp'));
        return [...r.items, ...pending];
      });
      setHasMore((h) => h || r.hasMore);
      setError(null);
      setLoaded(true);
      Api.read(chatId).catch(() => {});
    } catch (e) {
      if (isClosedChat(e)) setClosed(true);
      else setError(errorMessage(e));
    }
  }, [chatId]);

  useFocusEffect(useCallback(() => {
    fetchLatest();
    const t = setInterval(fetchLatest, POLL_MS);
    return () => clearInterval(t);
  }, [fetchLatest]));
  useLiveRefresh((s) => s.messages.latest, fetchLatest);
  useEffect(() => { setTimeout(() => scroller.current?.scrollToEnd({ animated: false }), 60); }, [messages.length]);

  // Keep the latest message visible when the keyboard opens.
  useEffect(() => {
  if (Platform.OS === 'web') return;
  const showEv = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
  const hideEv = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
  const show = Keyboard.addListener(showEv, (e) => {
    setKb(e.endCoordinates.height);
    setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 50);
  });
  const hide = Keyboard.addListener(hideEv, () => setKb(0));
  return () => { show.remove(); hide.remove(); };
}, []);

  const loadOlder = async () => {
    if (!messages.length) return;
    try {
      const r = await Api.messages(chatId, messages[0].at);
      setMessages((m) => [...r.items, ...m]);
      setHasMore(r.hasMore);
    } catch (e) { toast.show(errorMessage(e), 'error'); }
  };

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setText('');
    const tmp: Message = { id: `tmp${Date.now()}`, text: body, at: new Date().toISOString(), mine: true };
    setMessages((m) => [...m, tmp]);
    setSending(true);
    try {
      const saved = await Api.send(chatId, body);
      // Sent: any earlier note about a limit or a membership no longer applies.
      setLimitNote(null);
      setNeedsMembership(false);
      setMessages((m) =>
  m.some((x) => x.id === saved.id)
    ? m.filter((x) => x.id !== tmp.id)
    : m.map((x) => (x.id === tmp.id ? saved : x))
);
    } catch (e) {
      setMessages((m) => m.filter((x) => x.id !== tmp.id));
      if (isClosedChat(e)) { setClosed(true); return; }
      setText(body);
      // After the free first month, sending needs a membership; reading stays free.
      if (e instanceof ApiError && e.code === MEMBERSHIP_REQUIRED) { setNeedsMembership(true); return; }
      // After free access ended while payments are off: a limit on new conversations, never a charge.
      if (e instanceof ApiError && e.code === LIMIT_REACHED) { setLimitNote(errorMessage(e)); return; }
      toast.show(errorMessage(e), 'error');
    } finally { setSending(false); }
  };

  const p = info?.person;
  const paused = info?.connectionStatus === 'paused';
  const kind = kindLine(info?.kind);
  const ideas = info?.connectionStatus === 'active' ? info?.ideas || [] : [];
  const showIdeas = !paused && ideas.length > 0 && (ideasOpen ?? (loaded && !messages.length));
  useEffect(() => { if (ideasOpen) setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 60); }, [ideasOpen]);
  const pickIdea = (idea: string) => {
    setText(idea);
    setIdeasOpen(false);
    setTimeout(() => input.current?.focus(), 50);
  };
  const { on } = useLive();
  const centre = on('safety_centre') && on('member_activity');
  const menu = p ? (
    <ActionMenu actions={[
      { label: 'View profile', icon: 'person-outline', onPress: () => navigation.navigate('PersonProfile', { userId: p.id }) },
      { label: 'Chat profile', icon: 'information-circle-outline', onPress: () => navigation.navigate('ChatProfile', { chatId }) },
      { label: info?.muted ? 'Unmute notifications' : 'Mute notifications', icon: info?.muted ? 'notifications-outline' : 'notifications-off-outline', onPress: async () => {
        try { await Api.mute(chatId, !info?.muted); reloadInfo(); toast.show(info?.muted ? 'Notifications on' : 'Chat muted', 'info'); } catch (e) { toast.show(errorMessage(e), 'error'); }
      } },
      { label: 'Report', icon: 'flag-outline', onPress: () => navigation.navigate('ReportFlow', { userId: p.id, name: p.name, contentType: 'message' }) },
      ...(centre ? [{ label: 'Get support or tell us what happened', icon: 'shield-outline' as const, onPress: () => navigation.navigate('SafetyCentre', { userId: p.id, name: p.name }) }] : []),
      ...(info?.connectionId ? [{ label: 'Close connection', icon: 'close-circle-outline' as const, onPress: () => close.ask(info.connectionId, p.name) }] : []),
      { label: 'Block', icon: 'ban-outline', danger: true, onPress: () => block.ask(p.id, p.name) },
    ]} />
  ) : null;

  // Group by day.
  const groups: { day: string; items: Message[] }[] = [];
  const seen = new Set<string>();
for (const m of messages) {
  if (seen.has(m.id)) continue;
  seen.add(m.id);
    const d = dayLabel(m.at);
    if (!groups.length || groups[groups.length - 1].day !== d) groups.push({ day: d, items: [] });
    groups[groups.length - 1].items.push(m);
  }

  const body = (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: wide ? '#fff' : colors.bg }}>
      <View style={styles.head}>
        {!wide ? <IconButton icon="arrow-back" label="Back" onPress={goBack} /> : null}
        <Pressable onPress={() => navigation.navigate('ChatProfile', { chatId })} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }} accessibilityRole="button" accessibilityLabel="Open chat profile">
          <Avatar uri={p?.photoUrl} name={p?.name} size={40} online={p?.online} />
          <View>
            <Text style={styles.name}>{p?.name || ''}</Text>
            <Text style={styles.status}>{p?.online ? 'Online' : info?.lastActive ? `Active ${timeAgo(info.lastActive)}` : kind ? kind.label : info?.stageTitle ? `Setu: ${info.stageTitle}` : ''}</Text>
          </View>
        </Pressable>
        {menu}
      </View>
      {info && kind ? (
        <View style={styles.connected}>
          <Ionicons name={kind.icon} size={22} color={colors.primary} />
          <View style={{ flex: 1 }}><Text style={styles.connT}>{paused ? 'This connection is paused' : kind.title}</Text><Text style={styles.connS}>{paused ? 'Resume the connection to send messages.' : kind.text}</Text></View>
          <Button title="Your connection" variant="outline" size="sm" full={false} onPress={() => navigation.navigate('Journey', { connectionId: info.connectionId })} />
        </View>
      ) : info ? (
        <View style={styles.connected}>
          <Ionicons name="infinite" size={22} color={colors.primary} />
          <View style={{ flex: 1 }}><Text style={styles.connT}>{paused ? 'This connection is paused' : "You're connected"}</Text><Text style={styles.connS}>{paused ? 'Resume the connection to send messages.' : 'Continue your Setu journey together.'}</Text></View>
          <Button title="View Journey" variant="outline" size="sm" arrow full={false} onPress={() => navigation.navigate('Journey', { connectionId: info.connectionId })} />
        </View>
      ) : null}
      <ScrollView ref={scroller} style={{ flex: 1, minHeight: 0 }} contentContainerStyle={{ padding: 16, gap: 8 }} keyboardShouldPersistTaps="handled">
        {/* Casual chats always start with the same short note. It is fixed text: nothing is scanned for it. */}
        {info?.kind === 'casual' ? <InfoNote tone="amber" icon="shield-outline" text={MATCHING_TEXT.casualChatNote} /> : null}
        {hasMore ? <Pressable onPress={loadOlder} style={{ alignSelf: 'center', padding: 8 }} accessibilityRole="button"><Text style={styles.link}>Load earlier messages</Text></Pressable> : null}
        {error && !messages.length ? <ErrorState message={error} onRetry={fetchLatest} /> : null}
        {!messages.length && !error ? <Text style={[styles.connS, { textAlign: 'center', marginTop: 24 }]}>Say hello to {p?.name || 'your connection'}. Take your time; there is no rush.</Text> : null}
        {groups.map((g) => (
          <View key={g.day} style={{ gap: 8 }}>
            <View style={styles.day}><Text style={styles.dayText}>{g.day}</Text></View>
            {g.items.map((m) => (
              <View key={m.id} style={{ gap: 6 }}>
                <View style={[styles.msgRow, m.mine && { justifyContent: 'flex-end' }]}>
                  {!m.mine ? <Avatar uri={p?.photoUrl} name={p?.name} size={28} /> : null}
                  <View style={[styles.bubble, m.mine ? styles.mine : styles.theirs]}>
                    <Text style={[styles.msg, m.mine && { color: '#fff' }]}>{m.text}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end', marginTop: 4 }}>
                      <Text style={[styles.time, m.mine && { color: '#DCE7FB' }]}>{formatTime(m.at)}</Text>
                      {m.mine ? <Ionicons name={m.id.startsWith('tmp') ? 'time-outline' : m.read ? 'checkmark-done' : 'checkmark'} size={13} color="#DCE7FB" /> : null}
                    </View>
                  </View>
                </View>
                {/* Safety tip from a plain rule on this message (services/safety.js). The message itself is delivered as usual. */}
                {!m.mine && m.safetyNotice ? (
                  <View style={styles.safety} accessibilityRole="alert" accessibilityLabel={`Safety tip: ${m.safetyNotice.title}. ${m.safetyNotice.text}`}>
                    <Ionicons name="shield-outline" size={18} color={colors.warning} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.safetyTitle}>{m.safetyNotice.title}</Text>
                      <Text style={styles.safetyText}>{m.safetyNotice.text}</Text>
                      {p ? <Pressable onPress={() => navigation.navigate('ReportFlow', { userId: p.id, name: p.name, contentType: 'message', contentRef: m.id })} accessibilityRole="button" style={{ alignSelf: 'flex-start', paddingVertical: 4 }}>
                        <Text style={styles.link}>Report this message</Text>
                      </Pressable> : null}
                    </View>
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        ))}
        {showIdeas ? (
          <View style={styles.ideas}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[styles.connT, { flex: 1 }]} accessibilityRole="header">Conversation ideas</Text>
              <IconButton icon="close" label="Hide conversation ideas" size={32} color={colors.muted} onPress={() => setIdeasOpen(false)} />
            </View>
            <Text style={[styles.connS, { marginBottom: 4 }]}>Optional. Choose one to put it in the message box, change it if you like, and send it yourself. Nothing is sent for you.</Text>
            {ideas.map((idea) => (
              <Pressable key={idea} onPress={() => pickIdea(idea)} accessibilityRole="button" accessibilityLabel={`Put this in the message box: ${idea}`}
                style={({ hovered }: any) => [styles.idea, hovered && { borderColor: colors.primaryLine }]}>
                <Text style={styles.ideaText}>{idea}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>
      {needsMembership ? <MembershipComposerNote navigation={navigation} /> : null}
      {limitNote ? <LimitComposerNote message={limitNote} navigation={navigation} /> : null}
      <View style={styles.composer}>
        {ideas.length > 0 && !paused ? (
          <IconButton icon={showIdeas ? 'bulb' : 'bulb-outline'} label={showIdeas ? 'Hide conversation ideas' : 'Show conversation ideas'} size={40} color={colors.primary} onPress={() => setIdeasOpen(!showIdeas)} />
        ) : null}
        <View style={styles.inputWrap}>
          <TextInput ref={input} value={text} onChangeText={setText} placeholder={paused ? 'This connection is paused' : 'Type a message...'} placeholderTextColor={colors.faint} editable={!paused}
            style={[styles.input, Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)]} onSubmitEditing={send} accessibilityLabel="Message" maxLength={2000} returnKeyType="send" blurOnSubmit={false} />
        </View>
        <Pressable onPress={send} disabled={!text.trim() || paused} style={[styles.send, (!text.trim() || paused) && { opacity: 0.5 }]} accessibilityRole="button" accessibilityLabel="Send message"><Ionicons name="send" size={18} color="#fff" /></Pressable>
      </View>
      {block.dialog}
      {close.dialog}
    </View>
  );

  if (closed) {
    return (
      <Screen title="Chat" back="Main" variant="center" maxWidth={720}>
        <Card>
          <EmptyState icon="close-circle-outline" title="This chat has ended" text="The connection was closed, so neither of you can read or send messages here any more." action="Back to chats" onAction={() => navigation.navigate('Main', { screen: 'Chats' })} />
        </Card>
      </Screen>
    );
  }

if (wide) {
  const webHeight = Math.max(360, winH - (cardTop || 200) - 16);
  return (
    <Screen title="Chat" variant="none" scroll={false} maxWidth={900} aside={info ? <ChatSide info={info} navigation={navigation} /> : undefined}>
      <View
        ref={cardRef}
        onLayout={() => {
          if (Platform.OS === 'web') {
            const top = cardRef.current?.getBoundingClientRect?.().top;
            if (typeof top === 'number' && Math.abs(top - cardTop) > 1) setCardTop(top);
          }
        }}
        style={[
          styles.wideCard,
          Platform.OS === 'web' && ({ flexGrow: 0, flexShrink: 0, flexBasis: 'auto', height: webHeight, maxHeight: webHeight } as any),
        ]}
      >
        {body}
      </View>
    </Screen>
  );
}
 return (
  <SafeAreaView
    style={{ flex: 1, backgroundColor: '#fff' }}
    edges={kb ? ['top', 'left', 'right'] : ['top', 'left', 'right', 'bottom']}
  >
    <View style={{ flex: 1, paddingBottom: kb }}>{body}</View>
  </SafeAreaView>
);
}

function ChatSide({ info, navigation }: { info: any; navigation: any }) {
  const kind = kindLine(info.kind);
  return (
    <>
      <Card>
        <Text style={styles.h}>Connection overview</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginVertical: 6 }}><View style={styles.greenDot} /><Text style={[styles.connS, { color: colors.success }]}>{info.connectionStatus === 'active' ? 'Connected' : 'Paused'}</Text></View>
        {kind
          ? <ListRow icon={kind.icon} title="Your connection" value={kind.label} onPress={() => navigation.navigate('Journey', { connectionId: info.connectionId })} />
          : <ListRow icon="infinite" title="Setu Journey" value={info.stageTitle} onPress={() => navigation.navigate('Journey', { connectionId: info.connectionId })} />}
        <ListRow icon="calendar-outline" title="Connected on" value={formatDate(info.connectedOn)} last />
      </Card>
      {info.sharedInterests.length ? (
        <Card>
          <Text style={styles.h}>Shared interests</Text>
          <Text style={[styles.connS, { marginBottom: 8 }]}>Common interests help you find better conversations.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{info.sharedInterests.map((t: string) => <Tag key={t} label={t} />)}</View>
        </Card>
      ) : null}
    </>
  );
}

/** "chat profile page" / "Chat Profile Details". */
export function ChatProfile({ route, navigation }: any) {
  const chatId = route.params?.chatId;
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => Api.profile(chatId), [chatId]);
  const block = useBlock(() => navigation.navigate('Main', { screen: 'Chats' }));
  const close = useCloseConnection(() => navigation.navigate('Main', { screen: 'Chats' }));
  const kind = kindLine(data?.kind);
  const toggleMute = async () => {
    if (!data) return;
    try {
      await Api.mute(chatId, !data.muted);
      toast.show(data.muted ? 'Notifications on' : 'Chat muted', 'info');
      reload();
    } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  const actions: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void }[] = data ? [
    { icon: data.muted ? 'notifications' : 'notifications-off-outline', label: data.muted ? 'Unmute' : 'Mute Notifications', onPress: toggleMute },
    { icon: 'flag-outline', label: 'Report', onPress: () => navigation.navigate('ReportFlow', { userId: data.person.id, name: data.person.name, contentType: 'message' }) },
  ] : [];
  return (
    <Screen title="Chat profile" back="Main" variant="center" maxWidth={720}>
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : data ? (
        <View style={{ gap: space.lg }}>
          <Card style={{ alignItems: 'center' }}>
            <Avatar uri={data.person.photoUrl} name={data.person.name} size={96} online={data.person.online} />
            <Txt variant="title" style={{ marginTop: 10 }}>{data.person.name}{data.person.age ? `, ${data.person.age}` : ''}</Txt>
            {/* Friends never see the dating profile, so no profession. */}
            <Txt variant="caption">{[data.kind === 'friends' ? '' : data.person.profession, data.person.location?.split(',')[0]].filter(Boolean).join(' · ')}</Txt>
            <Pressable onPress={() => navigation.navigate('Journey', { connectionId: data.connectionId })} style={styles.connBox} accessibilityRole="button" accessibilityLabel={kind ? `Your connection, ${kind.label}` : `Setu Journey, ${data.stageTitle}`}>
              <Ionicons name={kind ? kind.icon : 'infinite'} size={24} color={colors.primary} />
              <View style={{ flex: 1 }}><Text style={styles.connT}>{data.connectionStatus === 'active' ? 'Connected' : 'Paused'}</Text><Text style={styles.connS}>{kind ? kind.label : `Setu Journey · ${data.stageTitle}`}</Text></View>
              <Ionicons name="chevron-forward" size={18} color={colors.primary} />
            </Pressable>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: space.md, alignSelf: 'stretch' }}>
              {actions.map(({ icon, label, onPress }) => (
                <Pressable key={label} onPress={onPress} style={styles.action} accessibilityRole="button" accessibilityLabel={label}><Ionicons name={icon} size={20} color={colors.primary} /><Text style={styles.actionText}>{label}</Text></Pressable>
              ))}
            </View>
          </Card>
          <Card padded={false}>
            <ListRow icon="person-outline" title="View Profile" onPress={() => navigation.navigate('PersonProfile', { userId: data.person.id })} />
            {kind
              ? <ListRow icon={kind.icon} title="Your connection" value={kind.label} onPress={() => navigation.navigate('Journey', { connectionId: data.connectionId })} />
              : <ListRow icon="infinite" title="Setu Journey" value={data.stageTitle} onPress={() => navigation.navigate('Journey', { connectionId: data.connectionId })} />}
            <ListRow icon="heart-outline" title="Shared Interests" value={data.sharedInterests.slice(0, 3).join(', ') || 'None yet'} />
            <ListRow icon="settings-outline" title="Chat Settings" onPress={() => navigation.navigate('ChatSettings')} />
            <ListRow icon="close-circle-outline" title="Close connection" onPress={() => close.ask(data.connectionId, data.person.name)} />
            <ListRow icon="ban-outline" title="Block" danger onPress={() => block.ask(data.person.id, data.person.name)} last />
          </Card>
          <InfoNote icon="lock-closed" text="Chats are private between the two of you. Setu Guide never reads them." />
        </View>
      ) : null}
      {block.dialog}
      {close.dialog}
    </Screen>
  );
}

const styles = StyleSheet.create({
  wideCard: { minHeight: 360, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', backgroundColor: '#fff' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: '#fff' },
  name: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text },
  status: { fontFamily: fonts.regular, fontSize: 12, color: colors.success },
  connected: { flexDirection: 'row', alignItems: 'center', gap: 10, margin: 12, padding: 12, backgroundColor: '#fff', borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, ...shadow.card },
  connT: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  connS: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted },
  link: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primary },
  day: { alignSelf: 'center', backgroundColor: colors.bgTint, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 3, marginVertical: 6 },
  dayText: { fontFamily: fonts.medium, fontSize: 11.5, color: colors.muted },
  msgRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  bubble: { maxWidth: '76%' as any, borderRadius: 16, paddingHorizontal: 13, paddingVertical: 9 },
  mine: { backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  theirs: { backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, borderBottomLeftRadius: 4 },
  msg: { fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 21, color: colors.text },
  time: { fontFamily: fonts.regular, fontSize: 10.5, color: colors.faint },
  safety: { flexDirection: 'row', gap: 10, marginLeft: 36, maxWidth: 520, padding: 12, borderRadius: radius.card, borderWidth: 1, borderColor: '#EED9B4', backgroundColor: colors.warningSoft },
  safetyTitle: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.text },
  safetyText: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.textSoft, marginTop: 2 },
  composer: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: '#fff' },
  inputWrap: { flex: 1, backgroundColor: colors.bgTint, borderRadius: 24, paddingHorizontal: 16, minHeight: 44, justifyContent: 'center' },
  input: { fontFamily: fonts.regular, fontSize: 14.5, color: colors.text, paddingVertical: 10 },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  ideas: { marginTop: 8, padding: 12, gap: 8, backgroundColor: '#fff', borderRadius: radius.card, borderWidth: 1, borderColor: colors.border },
  idea: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bgTint },
  ideaText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.text },
  h: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  greenDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.mint },
  connBox: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'stretch', marginTop: space.lg, padding: 14, borderRadius: radius.card, borderWidth: 1, borderColor: colors.primaryLine, backgroundColor: colors.primarySoft },
  action: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: 12, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border },
  actionText: { fontFamily: fonts.medium, fontSize: 11.5, color: colors.text, textAlign: 'center' },
});