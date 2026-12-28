import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Connections, Guide, GuideReply, GuideTurn, errorMessage } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useLayout } from '../../hooks/useLayout';
import { colors, fonts, radius, shadow } from '../../theme';
import { Card, ConfirmDialog, InfoNote, ListRow, Screen, Sheet, useToast } from '../../ui';
import { formatTime } from '../../utils/format';
import { GUIDE_AI_NOTE } from '../settings/GuideSettings';

/** How many earlier turns go with each message, so follow-ups such as "why?" can be answered. */
const HISTORY_TURNS = 12;

type Msg = { id: string; role: 'user' | 'guide'; text: string; at: string; reply?: GuideReply; welcome?: boolean; retry?: { message?: string; intent?: string }; intent?: string; variant?: number };
/** What the member said about a reply: a rating, then (after "Not helpful") the note box, and done. */
type Rated = 'helpful' | 'unhelpful' | 'noted';
const CHIPS = [
  { label: 'Conversation ideas', intent: 'conversation_ideas', icon: 'chatbubble-ellipses-outline' },
  { label: 'Help me understand', intent: 'help_me_understand', icon: 'book-outline' },
  { label: 'Tips for next steps', intent: 'next_steps', icon: 'sparkles-outline' },
  { label: 'Privacy & safety', intent: 'privacy_safety', icon: 'shield-checkmark-outline' },
] as const;

/** Text put in the message box by the + menu: the member pastes the message after the colon and sends it. */
const REPLY_PREFIX = 'Help me reply to this message: ';
const SCAM_PREFIX = 'Check this message for scam signs: ';
/** Replies whose list items are worth copying (questions to ask, openings to adapt). */
const COPYABLE = new Set(['conversation_ideas', 'reply_help']);

export default function GuideChat({ route, navigation }: any) {
  const { settings } = useAuth();
  const { wide } = useLayout();
  const toast = useToast();
  const [connectionId, setConnectionId] = useState<string | null>(route.params?.connectionId || null);
  const [partner, setPartner] = useState<string>('');
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(route.params?.conversationId || null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [menu, setMenu] = useState(false);
  // Temporary chat: nothing saved to history and nothing kept to improve Setu Guide, whatever the settings say.
  const [temporary, setTemporary] = useState(false);
  const [rated, setRated] = useState<Record<string, Rated>>({});
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const scroller = useRef<any>(null);
  const input = useRef<any>(null);
  const started = useRef(false);
  // One request at a time; the same message sent twice within two seconds counts once. `seq` lets
  // Stop drop a reply that is still on its way.
  const inFlight = useRef(false);
  const lastSent = useRef<{ key: string; at: number } | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    (async () => {
      let name = '';
      try {
        if (connectionId) name = (await Connections.get(connectionId)).person.name;
        else {
          const list = await Connections.list();
          // Only a Setu journey connection gives the Guide its context (friends and casual are not used).
          const c = list.active.find((x) => (x.kind || 'setu') === 'setu');
          if (c) { setConnectionId(c.id); name = c.person.name; }
        }
      } catch { /* general guidance */ }
      setPartner(name);
      setMessages([{ id: 'welcome', role: 'guide', welcome: true, at: new Date().toISOString(), text: `Hi! I'm Setu Guide, the guide built into Sambandh. Ask me how to start a conversation, what to do when someone goes quiet, what a term means, or about your journey stages${name ? ` with ${name}` : ''}. My replies are suggestions, not facts, and every decision is yours.` }]);
      if (route.params?.intent && !started.current) { started.current = true; send(undefined, route.params.intent); }
    })();
  }, []);

  useEffect(() => { setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 50); }, [messages.length]);

  /** The turns before this one, as the server reads them: text, and the topic of each Guide reply. */
  const historyOf = (list: Msg[]): GuideTurn[] => list.filter((m) => !m.welcome && !m.id.startsWith('e')).slice(-HISTORY_TURNS)
    .map((m): GuideTurn => (m.role === 'user' ? { role: 'user', text: m.text.slice(0, 500) } : { role: 'guide', text: m.text.slice(0, 500), topic: m.reply?.topic, part: m.reply?.part, theme: m.reply?.theme, lang: m.reply?.lang }));

  const send = async (message?: string, intent?: string) => {
    const body = (message ?? text).trim();
    if (!body && !intent) return;
    // A prefix from the + menu with nothing pasted after it: ask for the message instead of sending.
    if (!intent && (body === REPLY_PREFIX.trim() || body === SCAM_PREFIX.trim())) { input.current?.focus(); toast.show('Paste the message after the colon', 'info'); return; }
    const key = `${intent || ''}|${body.toLowerCase()}`;
    if (inFlight.current || (lastSent.current && lastSent.current.key === key && Date.now() - lastSent.current.at < 2000)) return;
    inFlight.current = true;
    lastSent.current = { key, at: Date.now() };
    const mine = ++seq.current;
    const label = body || CHIPS.find((c) => c.intent === intent)?.label || '';
    const history = historyOf(messages);
    if (!message) setText('');
    setMessages((m) => [...m, { id: `u${Date.now()}`, role: 'user', text: label, at: new Date().toISOString(), intent: body ? undefined : intent }]);
    setBusy(true);
    try {
      const r = await Guide.chat({ message: body || undefined, intent: body ? undefined : intent, connectionId, conversationId, history, temporary });
      if (mine !== seq.current) return;
      if (r.conversationId) setConversationId(r.conversationId);
      setMessages((m) => [...m, { id: `g${Date.now()}`, role: 'guide', text: r.reply, at: new Date().toISOString(), reply: r }]);
    } catch (e) {
      if (mine !== seq.current) return;
      setMessages((m) => [...m, { id: `e${Date.now()}`, role: 'guide', text: errorMessage(e, 'Setu Guide could not answer right now. Please try again.'), at: new Date().toISOString(), retry: { message: body || undefined, intent: body ? undefined : intent } }]);
    } finally {
      if (mine === seq.current) { inFlight.current = false; setBusy(false); }
    }
  };

  /** Counts a rating of one reply (no name, no words); "Not helpful" then offers the optional note. */
  const rate = async (m: Msg, verdict: 'helpful' | 'unhelpful') => {
    setRated((r) => ({ ...r, [m.id]: verdict }));
    if (verdict === 'unhelpful') { setNoteFor(m.id); setNote(''); }
    try { await Guide.feedback({ verdict, topic: m.reply?.topic, engine: m.reply?.engine, lang: m.reply?.lang, temporary }); } catch { /* a lost count is not worth interrupting the chat */ }
  };

  /** Sends the note of what would have helped, if one was written. */
  const sendNote = async (m: Msg) => {
    const body = note.trim();
    setNoteFor(null);
    setRated((r) => ({ ...r, [m.id]: 'noted' }));
    if (!body) return;
    try {
      const r = await Guide.feedback({ verdict: 'unhelpful', topic: m.reply?.topic, engine: m.reply?.engine, lang: m.reply?.lang, note: body, temporary });
      toast.show(r.noteKept ? 'Sent to the Setu Guide team. Thank you.' : 'Thank you. Nothing was left to keep after removing contact details.', 'success');
    } catch (e) { toast.show(errorMessage(e, 'The note could not be sent.'), 'error'); }
    setNote('');
  };

  /**
   * "Try another answer": the same question again, with the turns before it, asking for another wording.
   * The new reply takes the old one's place; when no other wording is written, the old one stays.
   */
  const another = async (m: Msg) => {
    const i = messages.findIndex((x) => x.id === m.id);
    const asked = i > 0 && messages[i - 1].role === 'user' ? messages[i - 1] : null;
    if (!asked || inFlight.current) return;
    const variant = Math.min(9, (m.variant || 0) + 1);
    inFlight.current = true;
    const mine = ++seq.current;
    setBusy(true);
    Guide.feedback({ verdict: 'retry', topic: m.reply?.topic, engine: m.reply?.engine, lang: m.reply?.lang, temporary }).catch(() => {});
    try {
      const r = await Guide.chat({ message: asked.intent ? undefined : asked.text, intent: asked.intent, connectionId, conversationId, history: historyOf(messages.slice(0, i - 1)), variant, temporary });
      if (mine !== seq.current) return;
      if (r.reply === m.text) { toast.show('This is the only wording written for this answer so far.', 'info'); setMessages((list) => list.map((x) => (x.id === m.id ? { ...x, variant } : x))); return; }
      setMessages((list) => list.map((x) => (x.id === m.id ? { id: `g${Date.now()}`, role: 'guide', text: r.reply, at: new Date().toISOString(), reply: r, variant } : x)));
    } catch (e) {
      if (mine === seq.current) toast.show(errorMessage(e, 'Setu Guide could not answer right now. Please try again.'), 'error');
    } finally {
      if (mine === seq.current) { inFlight.current = false; setBusy(false); }
    }
  };

  /** Deletes the saved copy of this conversation and starts a new one. */
  const deleteThis = async () => {
    setConfirmDelete(false);
    if (!conversationId) return;
    try { await Guide.deleteConversation(conversationId); restart(); toast.show('Conversation deleted', 'success'); } catch (e) { toast.show(errorMessage(e, 'The conversation could not be deleted.'), 'error'); }
  };

  /** Stop waiting for the reply on its way (it is dropped when it arrives). */
  const stop = () => {
    seq.current += 1;
    inFlight.current = false;
    setBusy(false);
    setMessages((m) => [...m, { id: `e${Date.now()}`, role: 'guide', text: 'Stopped. Ask again whenever you like.', at: new Date().toISOString() }]);
  };

  /** Start over in a new conversation (the earlier one stays in Conversation history if you keep history). */
  const restart = () => {
    seq.current += 1;
    inFlight.current = false;
    lastSent.current = null;
    setBusy(false);
    setConversationId(null);
    setExpanded({});
    setRated({});
    setNoteFor(null);
    setMessages((m) => m.filter((x) => x.welcome).slice(0, 1));
  };

  /** Put the start of a request in the message box, for the member to paste a message after it. */
  const prefill = (prefix: string) => {
    setText(prefix);
    setTimeout(() => input.current?.focus(), 80);
  };

  /** The + menu: every row does something now; opening it never sends anything. */
  const MENU: { icon: any; title: string; subtitle: string; run: () => void }[] = [
    { icon: 'chatbubble-ellipses-outline', title: 'Conversation ideas', subtitle: 'Questions to get to know each other better.', run: () => send(undefined, 'conversation_ideas') },
    { icon: 'return-down-forward-outline', title: 'Suggest a reply', subtitle: 'Paste a message you received and get ways to answer it.', run: () => prefill(REPLY_PREFIX) },
    { icon: 'shield-checkmark-outline', title: 'Check a message for scam signs', subtitle: 'Paste a message and see the warning signs in it.', run: () => prefill(SCAM_PREFIX) },
    { icon: 'cafe-outline', title: 'Plan a first meeting', subtitle: 'Where to meet, staying safe and what to talk about.', run: () => send('Ideas for a first meeting') },
    { icon: 'gift-outline', title: 'Gift ideas', subtitle: 'Thoughtful gestures that show you listened.', run: () => send('Thoughtful gift ideas') },
    { icon: 'book-outline', title: 'Help me understand', subtitle: 'What your current journey stage is about.', run: () => send(undefined, 'help_me_understand') },
    { icon: 'sparkles-outline', title: 'Tips for next steps', subtitle: 'Gentle next steps for where you are now.', run: () => send(undefined, 'next_steps') },
    { icon: 'lock-closed-outline', title: 'Privacy & safety', subtitle: 'How your information is protected.', run: () => send(undefined, 'privacy_safety') },
    { icon: 'add-circle-outline', title: 'Start a new conversation', subtitle: 'Clear this chat and begin again.', run: () => { restart(); toast.show('New conversation', 'info'); } },
    temporary
      ? { icon: 'eye-outline', title: 'End temporary chat', subtitle: 'Start a new conversation that follows your history settings again.', run: () => { setTemporary(false); restart(); toast.show('Temporary chat ended', 'info'); } }
      : { icon: 'eye-off-outline', title: 'Start a temporary chat', subtitle: 'A new conversation that is not saved, and nothing from it is kept to improve Setu Guide.', run: () => { setTemporary(true); restart(); toast.show('Temporary chat: nothing is saved', 'info'); } },
    ...(conversationId ? [{ icon: 'trash-outline', title: 'Delete this conversation', subtitle: 'Remove its saved copy and start again.', run: () => setConfirmDelete(true) }] : []),
    { icon: 'time-outline', title: 'Conversation history', subtitle: 'Your earlier conversations, if you keep history.', run: () => navigation.navigate('GuideHistory') },
    { icon: 'settings-outline', title: 'What Setu Guide keeps', subtitle: 'History, what it can read, and helping improve it.', run: () => navigation.navigate('GuideSettings') },
  ];
  const pick = (run: () => void) => { setMenu(false); setTimeout(run, 50); };

  const copy = async (q: string) => { await Clipboard.setStringAsync(q); toast.show('Question copied', 'info'); };
  // Suggested next messages show under the latest reply only.
  const lastGuideId = [...messages].reverse().find((m) => m.role === 'guide')?.id;

  const disabled = settings && !settings.guide.enabled;
  const aside = (
    <>
      <Card padded={false}>
        <View style={{ padding: 16, paddingBottom: 6, flexDirection: 'row', alignItems: 'center', gap: 8 }}><Ionicons name="location-outline" size={16} color={colors.primary} /><Text style={styles.h}>Helpful shortcuts</Text></View>
        <ListRow icon="chatbubbles-outline" title="Explore conversation starters" subtitle="Get topic ideas tailored to your stage of the journey." onPress={() => send(undefined, 'conversation_ideas')} />
        <ListRow icon="document-text-outline" title="Reflect on your journey" subtitle="Understand your preferences and track your progress." onPress={() => (connectionId ? navigation.navigate('Journey', { connectionId }) : navigation.navigate('Main', { screen: 'Guide' }))} />
        <ListRow icon="shield-checkmark-outline" title="Manage privacy & safety" subtitle="Learn about safety tips and control your experience." onPress={() => navigation.navigate('GuideSettings')} last />
      </Card>
      <InfoNote icon="sparkles" title="Suggestions, not facts" text={GUIDE_AI_NOTE} />
    </>
  );

  const composer = (
    <View style={styles.composer}>
      <Pressable onPress={() => setMenu(true)} disabled={!!disabled} style={[styles.plus, disabled && { opacity: 0.5 }]} accessibilityRole="button" accessibilityLabel="More ways Setu Guide can help" accessibilityHint="Opens a menu. Nothing is sent until you choose."><Ionicons name="add" size={22} color="#fff" /></Pressable>
      <View style={styles.inputWrap}>
        <TextInput ref={input} value={text} onChangeText={setText} placeholder="Type a message..." placeholderTextColor={colors.faint} style={[styles.input, Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)]} onSubmitEditing={() => send()} editable={!busy && !disabled} accessibilityLabel="Message Setu Guide" maxLength={500} returnKeyType="send" />
        <Pressable onPress={() => send()} disabled={!text.trim() || busy} accessibilityRole="button" accessibilityLabel="Send" hitSlop={8}><Ionicons name="send" size={20} color={text.trim() ? colors.primary : colors.faint} /></Pressable>
      </View>
    </View>
  );

  return (
    <Screen title="Chat with Setu Guide" subtitle={partner ? `Guidance for your journey with ${partner}` : 'Get personalised guidance, conversation ideas and helpful insights.'} variant="center" back="Main" fill scroll={false} padded={false} aside={wide ? aside : undefined} maxWidth={860}
      headerRight={<Pressable onPress={() => navigation.navigate('GuideHistory')} accessibilityRole="button" accessibilityLabel="Conversation history" style={{ padding: 10 }}><Ionicons name="time-outline" size={22} color={colors.text} /></Pressable>}>
      <View
  style={[
    { flex: 1, minHeight: 0, width: '100%' },
    wide && styles.wideCard,
  ]}
>
        {wide ? <View style={styles.wideHead}><Text style={styles.title}>Chat with Setu Guide</Text><View style={styles.onlinePill}><View style={styles.dot} /><Text style={styles.onlineText}>Online</Text></View></View> : null}
        {disabled ? <InfoNote tone="amber" icon="power" title="Setu Guide is turned off" text="Turn it on in Settings > Setu Guide to chat." style={{ margin: 16 }} /> : null}
        {temporary ? <Text style={styles.temporary} accessibilityLiveRegion="polite">Temporary chat. Nothing here is saved to your history or kept to improve Setu Guide; it is gone when you leave.</Text> : null}
        <ScrollView
  ref={scroller}
  style={{ flex: 1, minHeight: 0 }}
  contentContainerStyle={{ padding: 16, gap: 14, flexGrow: 1 }}
  keyboardShouldPersistTaps="handled"
  showsVerticalScrollIndicator={false}
>
          {messages.map((m) => m.role === 'user' ? (
            <View key={m.id} style={styles.userBubble}><Text style={styles.userText}>{m.text}</Text><Text style={styles.userTime}>{formatTime(m.at)}</Text></View>
          ) : (
            <View key={m.id} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
              <View style={styles.bot}><Ionicons name="happy-outline" size={16} color={colors.primary} /></View>
              <View style={{ flex: 1, gap: 10 }}>
                <View style={styles.guideBubble}>
                  {m.reply ? <Text style={styles.aiLabel} accessibilityLabel={`${m.reply.label || 'Automated suggestion'} from Setu Guide`}>{m.reply.label || 'Automated suggestion'}</Text> : null}
                  <Text style={styles.guideText}>{m.text}</Text><Text style={styles.time}>{formatTime(m.at)}</Text>
                </View>
                {m.welcome ? (
                  <View style={styles.helpCard}>
                    <Text style={styles.h}>How can I help you today?</Text>
                    <View style={styles.chips}>{CHIPS.map((c) => (
                      <Pressable key={c.intent} onPress={() => send(undefined, c.intent)} style={({ hovered }: any) => [styles.chip, hovered && { borderColor: colors.primaryLine }]} accessibilityRole="button" disabled={busy || !!disabled}>
                        <Ionicons name={c.icon} size={15} color={colors.primary} /><Text style={styles.chipText}>{c.label}</Text>
                      </Pressable>
                    ))}</View>
                  </View>
                ) : null}
                {m.reply?.questions?.length ? (
                  <View style={styles.helpCard}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}><Ionicons name="book-outline" size={16} color={colors.primary} /><Text style={styles.h}>{m.reply.title || 'Questions you can explore'}</Text></View>
                    {(expanded[m.id] ? m.reply.questions : m.reply.questions.slice(0, 5)).map((q) => (
                      <View key={q} style={styles.qRow}>
                        <Text style={styles.bullet}>•</Text><Text style={[styles.guideText, { flex: 1 }]}>{q}</Text>
                        {COPYABLE.has(m.reply?.intent || '') ? <Pressable onPress={() => copy(q)} accessibilityRole="button" accessibilityLabel="Copy" hitSlop={8}><Ionicons name="copy-outline" size={16} color={colors.faint} /></Pressable> : null}
                      </View>
                    ))}
                    {m.reply.intent === 'conversation_ideas' ? (
                      <Pressable onPress={() => send('More conversation ideas')} style={{ alignSelf: 'center', marginTop: 6 }} accessibilityRole="button" disabled={busy || !!disabled}><Text style={styles.link}>Show more questions</Text></Pressable>
                    ) : null}
                  </View>
                ) : null}
                {m.retry && m.id === lastGuideId ? (
                  <Pressable onPress={() => send(m.retry!.message, m.retry!.intent)} disabled={busy} accessibilityRole="button" style={{ alignSelf: 'flex-start' }}><Text style={styles.link}>Try again</Text></Pressable>
                ) : null}
                {m.reply && m.id === lastGuideId && !busy ? (
                  <View style={styles.rateRow}>
                    {rated[m.id] ? (
                      <Text style={styles.rateDone}>{rated[m.id] === 'helpful' ? 'Thanks for telling us.' : 'Thanks. This helps the team see where Setu Guide falls short.'}</Text>
                    ) : (
                      <>
                        <Pressable onPress={() => rate(m, 'helpful')} accessibilityRole="button" accessibilityLabel="This reply was helpful" hitSlop={6}><Text style={styles.rate}>Helpful</Text></Pressable>
                        <Pressable onPress={() => rate(m, 'unhelpful')} accessibilityRole="button" accessibilityLabel="This reply was not helpful" hitSlop={6}><Text style={styles.rate}>Not helpful</Text></Pressable>
                      </>
                    )}
                    <Pressable onPress={() => another(m)} disabled={busy || !!disabled} accessibilityRole="button" accessibilityLabel="Try another answer to the same message" hitSlop={6}><Text style={styles.rate}>Try another answer</Text></Pressable>
                  </View>
                ) : null}
                {noteFor === m.id ? (
                  <View style={styles.noteBox}>
                    {temporary ? (
                      <Text style={styles.small}>In a temporary chat nothing you write is kept, so there is no note to send.</Text>
                    ) : (
                      <>
                        <Text style={styles.noteLabel}>What would have helped? (optional)</Text>
                        <TextInput value={note} onChangeText={setNote} multiline maxLength={300} placeholder="For example, what you meant, or what you hoped to hear" placeholderTextColor={colors.faint} style={[styles.noteInput, Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)]} accessibilityLabel="What would have helped" />
                        <Text style={styles.small}>Sent to the Setu Guide team without your name. Emails, links and numbers are removed; the note is kept for 90 days.</Text>
                      </>
                    )}
                    <View style={{ flexDirection: 'row', gap: 18, marginTop: 8 }}>
                      {!temporary ? <Pressable onPress={() => sendNote(m)} disabled={!note.trim()} accessibilityRole="button" accessibilityLabel="Send the note to the Setu Guide team"><Text style={[styles.link, !note.trim() && { color: colors.faint }]}>Send</Text></Pressable> : null}
                      <Pressable onPress={() => { setNoteFor(null); setNote(''); }} accessibilityRole="button" accessibilityLabel="Close without sending"><Text style={styles.link}>{temporary ? 'Close' : 'Not now'}</Text></Pressable>
                    </View>
                  </View>
                ) : null}
                {m.reply?.suggestions?.length && m.id === lastGuideId ? (
                  <View style={styles.next} accessibilityLabel="You could ask next">
                    <Text style={styles.nextLabel}>You could ask</Text>
                    {m.reply.suggestions.slice(0, 3).map((s) => (
                      <Pressable key={s} onPress={() => send(s)} disabled={busy || !!disabled} accessibilityRole="button" accessibilityLabel={`Ask: ${s}`} style={({ hovered }: any) => [styles.nextRow, hovered && { backgroundColor: colors.bgTint }]}>
                        <Text style={styles.nextText}>{s}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>
            </View>
          ))}
          {busy ? (
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }} accessibilityLiveRegion="polite">
              <View style={styles.bot}><Ionicons name="happy-outline" size={16} color={colors.primary} /></View>
              <View style={styles.guideBubble}><Text style={styles.time}>Setu Guide is thinking…</Text></View>
              <Pressable onPress={stop} accessibilityRole="button" accessibilityLabel="Stop waiting for the reply" hitSlop={8}><Text style={styles.link}>Stop</Text></Pressable>
            </View>
          ) : null}
        </ScrollView>
        {!wide ? <Text style={styles.aiNote}>Automated suggestions, not facts. Setu Guide never decides or sends anything for you.</Text> : null}
        {composer}
      </View>
      <ConfirmDialog visible={confirmDelete} destructive icon="trash-outline" title="Delete this conversation?" message="Its saved copy will be permanently deleted, and a new conversation starts." confirmLabel="Delete" onCancel={() => setConfirmDelete(false)} onConfirm={deleteThis} />
      <Sheet visible={menu} onClose={() => setMenu(false)} title="How can Setu Guide help?" focusTitle>
        <ScrollView style={{ maxHeight: 520 }} keyboardShouldPersistTaps="handled">
          {MENU.map((a, i) => <ListRow key={a.title} icon={a.icon} title={a.title} subtitle={a.subtitle} onPress={() => pick(a.run)} last={i === MENU.length - 1} />)}
        </ScrollView>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wideCard: {
  flex: 1,
  minHeight: 0,
  width: '100%',
  backgroundColor: '#fff',
  borderRadius: radius.lg,
  borderWidth: 1,
  borderColor: colors.border,
  overflow: 'hidden',
},
  wideHead: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { fontFamily: fonts.bold, fontSize: 19, color: colors.text },
  onlinePill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.successSoft, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.mint },
  onlineText: { fontFamily: fonts.semibold, fontSize: 11, color: colors.success },
  h: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  bot: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  guideBubble: { alignSelf: 'flex-start', maxWidth: '92%' as any, backgroundColor: '#fff', borderRadius: 14, borderTopLeftRadius: 4, borderWidth: 1, borderColor: colors.border, padding: 12, ...shadow.card },
  guideText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.text },
  aiLabel: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 0.3, color: colors.muted, marginBottom: 4 },
  aiNote: { fontFamily: fonts.regular, fontSize: 11.5, color: colors.muted, textAlign: 'center', paddingHorizontal: 16, paddingTop: 6 },
  time: { fontFamily: fonts.regular, fontSize: 11, color: colors.faint, marginTop: 4, alignSelf: 'flex-end' },
  userBubble: { alignSelf: 'flex-end', maxWidth: '82%' as any, backgroundColor: colors.primary, borderRadius: 14, borderTopRightRadius: 4, padding: 12 },
  userText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: '#fff' },
  userTime: { fontFamily: fonts.regular, fontSize: 11, color: '#DCE7FB', marginTop: 4, alignSelf: 'flex-end' },
  helpCard: { backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: 10, minHeight: 38, backgroundColor: colors.bgTint, flexGrow: 1, flexBasis: '45%' as any },
  chipText: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.text },
  qRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 6 },
  bullet: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary, lineHeight: 21 },
  link: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primary },
  next: { alignSelf: 'flex-start', maxWidth: '92%' as any, gap: 2 },
  nextLabel: { fontFamily: fonts.medium, fontSize: 11.5, color: colors.muted, marginBottom: 2 },
  nextRow: { paddingVertical: 6, paddingHorizontal: 2, borderRadius: radius.sm },
  nextText: { fontFamily: fonts.medium, fontSize: 13.5, color: colors.primary, textDecorationLine: 'underline' },
  rateRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 18, paddingLeft: 2 },
  rate: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.muted, textDecorationLine: 'underline', paddingVertical: 4 },
  rateDone: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted, paddingVertical: 4 },
  noteBox: { alignSelf: 'stretch', maxWidth: 520, borderLeftWidth: 2, borderLeftColor: colors.border, paddingLeft: 12, paddingVertical: 4, gap: 6 },
  noteLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  noteInput: { fontFamily: fonts.regular, fontSize: 14, color: colors.text, minHeight: 64, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, padding: 10, textAlignVertical: 'top', backgroundColor: '#fff' },
  small: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: colors.muted },
  temporary: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.textSoft, backgroundColor: colors.bgTint, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  composer: {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 10,
  paddingHorizontal: 12,
  paddingTop: 10,
  paddingBottom: Platform.OS === 'ios' ? 12 : 10,
  borderTopWidth: 1,
  borderTopColor: colors.border,
  backgroundColor: '#fff',
  flexShrink: 0,
},
  plus: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  inputWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.bgTint, borderRadius: 24, paddingHorizontal: 14, minHeight: 44 },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 14.5, color: colors.text, paddingVertical: 10 },
});
