import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Guide, errorMessage } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useLoad } from '../../hooks/useAsync';
import { useLayout } from '../../hooks/useLayout';
import { colors, fonts, radius, space } from '../../theme';
import { Button, Card, CheckItem, ConfirmDialog, EmptyState, ErrorState, Group, InfoNote, ListRow, Loading, ToggleRow, useToast } from '../../ui';
import { SettingsPage } from './SettingsHome';
import { formatDate, formatTime, timeAgo } from '../../utils/format';

function useSetting() {
  const { updateSettings } = useAuth();
  const toast = useToast();
  return (patch: any) => updateSettings(patch).catch((e) => toast.show(errorMessage(e), 'error'));
}

/** Shown wherever Setu Guide's replies appear: what kind of answers they are. */
export const GUIDE_AI_NOTE = 'Setu Guide is an automated guide. Its replies are suggestions, not facts about you or anyone else. It never decides for you and never sends anything to anyone for you.';

/**
 * "Help improve Setu Guide" (settings ai.improveGuide, off by default; backend services/guideSamples.js).
 * The backend records the consent ai_improve in this wording's version (services/consents.js); change
 * the two together.
 */
export const IMPROVE_NOTE = "Off unless you turn it on. When Setu Guide doesn't understand a question, it is kept for 90 days so the team can read it and write better answers, without seeing who asked. Emails, payment IDs, links, numbers of 4 or more digits and @handles are removed first; anything else you typed, such as a name or an address, stays in it. Turning it off deletes them. Your chats with other members are never used, and nothing is used to train an AI model.";

const RETENTION_LABEL: Record<string, string> = { strict: 'Until deleted', '30d': '30 days', '90d': '90 days' };

const ACCESS = [
  ['accessProfile', 'Profile information', 'Your interests, values and languages.', 'person-outline', 'blue'],
  ['accessPreferences', 'Partner preferences', 'A short summary of your basic partner preferences: age range, location, education, profession and marital status.', 'heart-outline', 'amber'],
] as const;

const ALWAYS_USED = [
  'What you type, or the topic you pick',
  'When you ask about a connection: its journey stage, their name as you see it in the app, and the interests on their profile',
];
const NEVER_USED = [
  'Your chats and messages',
  "Reflect answers, yours or anyone else's",
  'Photos and verification documents',
  'Contact details',
  'Family details, religion, caste, health or income',
];

// Only settings that change what Setu Guide does are shown. "Use chat context", "Use private
// reflections", "Journey data", "Sensitive topics" and "Guide tone" were removed: Setu Guide never
// reads chats or Reflect answers, and the others had no effect. Their stored values do nothing.
export function GuideSettings({ navigation }: any) {
  const { settings } = useAuth();
  const { wide } = useLayout();
  const set = useSetting();
  if (!settings) return null;
  const g = settings.guide;
  const allowed = ACCESS.filter(([k]) => (g as any)[k]).map(([, t]) => t);
  return (
    <SettingsPage active="guide" title="Setu Guide" subtitle="Manage Setu Guide and what it may use.">
      {wide ? <Image source={require('../../../assets/illustrations/guide-robot.png')} style={{ width: 110, height: 100, alignSelf: 'flex-end', marginTop: -70, marginBottom: 8 }} resizeMode="contain" accessibilityIgnoresInvertColors /> : null}
      <Card padded={false} style={{ paddingHorizontal: 16 }}>
        <ToggleRow icon="sparkles-outline" tint="purple" title="Setu Guide" description="An automated guide for conversation ideas, everyday questions and next steps." value={g.enabled} onChange={(v) => set({ guide: { enabled: v } })} last />
      </Card>
      <Group style={{ marginTop: space.lg }}>
        <ListRow icon="lock-open-outline" tint="blue" title="What Setu Guide can access" subtitle={allowed.length ? `Allowed: ${allowed.join(', ')}` : 'Only what you type. Nothing from your profile.'} onPress={() => navigation.navigate('GuideAccess')} />
        <View style={{ paddingHorizontal: 16 }}>
          <ToggleRow icon="save-outline" tint="teal" title="Save conversation history" description="Keep your Setu Guide chats so you can read them again. When off, your chats are not saved. Counts of replies and their topics are still kept, without what you wrote, and with Help improve Setu Guide on, questions it did not understand are kept as described below." value={g.saveHistory} onChange={(v) => set({ guide: { saveHistory: v } })} last />
        </View>
        <ListRow icon="time-outline" tint="slate" title="History retention" value={RETENTION_LABEL[settings.ai.retention] || 'Until deleted'} onPress={() => navigation.navigate('SettingOption', { key: 'aiRetention' })} />
        <ListRow icon="list-outline" tint="blue" title="Setu Guide history" subtitle="View or delete your Setu Guide chats" onPress={() => navigation.navigate('GuideHistory')} />
        <ListRow icon="warning-outline" tint="purple" title="Sensitive topics" subtitle="How Setu Guide handles religion, health, money and similar topics" onPress={() => navigation.navigate('SensitiveTopics')} last />
      </Group>
      <Card padded={false} style={{ paddingHorizontal: 16, marginTop: space.lg }}>
        <ToggleRow icon="construct-outline" tint="slate" title="Help improve Setu Guide"
          description={IMPROVE_NOTE}
          value={!!settings.ai.improveGuide} onChange={(v) => set({ ai: { improveGuide: v } })} last />
      </Card>
      <InfoNote icon="sparkles" title="Suggestions, not facts" text={GUIDE_AI_NOTE} />
    </SettingsPage>
  );
}

export function GuideAccess() {
  const { settings } = useAuth();
  const set = useSetting();
  if (!settings) return null;
  const g = settings.guide;
  return (
    <SettingsPage active="guide" title="What Setu Guide can access" subtitle="Both options are off until you turn them on. Each change is recorded with the date.">
      <Card padded={false} style={{ paddingHorizontal: 16 }}>
        {ACCESS.map(([k, t, d, icon, tint], i) => <ToggleRow key={k} icon={icon as any} tint={tint as any} title={t} description={d} value={!!(g as any)[k]} onChange={(v) => set({ guide: { [k]: v } })} last={i === ACCESS.length - 1} />)}
      </Card>
      <Text style={styles.over} accessibilityRole="header">ALWAYS USED TO ANSWER YOU</Text>
      <Card>{ALWAYS_USED.map((x) => <CheckItem key={x} tone="blue" text={x} />)}</Card>
      <Text style={styles.over} accessibilityRole="header">NEVER USED</Text>
      <Card>{NEVER_USED.map((x) => <CheckItem key={x} tone="red" icon="close-circle-outline" text={x} />)}</Card>
      <InfoNote text="The details you allow are sent with your message to the service that writes Setu Guide's replies, only to answer you. Setu Guide is told to use only these details and not to guess anything about you or anyone else." style={{ marginTop: space.lg }} />
    </SettingsPage>
  );
}

export function GuideHistory({ navigation }: any) {
  const { data, error, loading, reload, setData } = useLoad(() => Guide.conversations());
  const toast = useToast();
  const [del, setDel] = useState<string | null>(null);
  const [clear, setClear] = useState(false);
  const remove = async () => { if (!del) return; await Guide.deleteConversation(del); setData((d) => d && { items: d.items.filter((x) => x.id !== del) }); setDel(null); toast.show('Conversation deleted', 'info'); };
  const clearAll = async () => { await Guide.clearAll(); setData({ items: [] }); setClear(false); toast.show('History cleared', 'info'); };
  return (
    <SettingsPage active="guide" title="Setu Guide history" subtitle="View or delete your Setu Guide chats." headerRight={data?.items.length ? <Button title="Clear all" variant="dangerOutline" size="sm" full={false} onPress={() => setClear(true)} /> : undefined}>
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data?.items.length ? (
        <Card><EmptyState icon="chatbubbles-outline" tint="purple" title="No conversations yet" text="Your Setu Guide chats will appear here while 'Save conversation history' is on." action="Chat with Setu Guide" onAction={() => navigation.navigate('GuideChat')} /></Card>
      ) : (
        <Card padded={false}>
          {data.items.map((c, i) => (
            <ListRow key={c.id} icon="chatbubble-ellipses-outline" tint="purple" title={c.title} subtitle={`${timeAgo(c.updatedAt)} · ${c.messageCount} messages`} onPress={() => navigation.navigate('GuideConversation', { id: c.id })} last={i === data.items.length - 1}
              right={<Button title="Delete" variant="text" size="sm" full={false} onPress={() => setDel(c.id)} />} />
          ))}
        </Card>
      )}
      {!clear && data?.items.length && false ? null : null}
      <ConfirmDialog visible={!!del} destructive icon="trash-outline" title="Delete conversation?" message="This conversation will be permanently deleted." confirmLabel="Delete" onCancel={() => setDel(null)} onConfirm={remove} />
      <ConfirmDialog visible={clear} destructive icon="trash-outline" title="Clear all conversation history?" message="All your Setu Guide conversations will be permanently deleted. This cannot be undone." confirmLabel="Clear all" onCancel={() => setClear(false)} onConfirm={clearAll} />
    </SettingsPage>
  );
}

export function GuideConversation({ route, navigation }: any) {
  const id = route.params?.id;
  const { data, error, loading, reload } = useLoad(() => Guide.conversation(id), [id]);
  const [del, setDel] = useState(false);
  return (
    <SettingsPage active="guide" title={data?.title || 'Conversation'} subtitle={data ? `${formatDate(data.createdAt)}` : undefined}
      footer={data ? <Button title="Delete conversation" variant="dangerOutline" onPress={() => setDel(true)} /> : undefined}>
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : data ? (
        <View style={{ gap: 12 }}>
          {data.messages.map((m) => (
            <View key={m.id} style={[styles.bubble, m.role === 'user' ? styles.user : styles.guide]}>
              {m.role === 'guide' ? <Text style={styles.label}>{m.label || 'Automated suggestion'}</Text> : null}
              <Text style={[styles.text, m.role === 'user' && { color: '#fff' }]}>{m.text}</Text>
              {m.questions?.length ? <View style={{ marginTop: 8, gap: 4 }}>{m.questions.map((q) => <Text key={q} style={styles.text}>• {q}</Text>)}</View> : null}
              <Text style={[styles.time, m.role === 'user' && { color: '#DCE7FB' }]}>{formatTime(m.at)}</Text>
            </View>
          ))}
          <InfoNote icon="sparkles" text={data.notice || GUIDE_AI_NOTE} />
        </View>
      ) : null}
      <ConfirmDialog visible={del} destructive icon="trash-outline" title="Delete conversation?" message="This conversation will be permanently deleted." confirmLabel="Delete" onCancel={() => setDel(false)} onConfirm={async () => { await Guide.deleteConversation(id); setDel(false); navigation.navigate('GuideHistory'); }} />
    </SettingsPage>
  );
}

/** How Setu Guide handles sensitive topics. There is no switch: the rules below always apply. */
export function SensitiveTopics({ navigation }: any) {
  return (
    <SettingsPage active="guide" title="Sensitive topics" subtitle="Religion, caste, health, money, sexuality and family expectations.">
      <Card>
        <CheckItem tone="blue" text="You can ask about these topics. Setu Guide offers general conversation ideas and questions you could ask each other." />
        <CheckItem tone="blue" text="It is never given anyone's religion, caste, health, sexuality or income, and it is told to use only the details shared with it, without guessing." />
        <CheckItem tone="blue" text="It never says whether someone is right for you, predicts how a relationship will go, or decides for you." />
        <CheckItem tone="blue" text="If you mention distress or abuse, it shows helplines first: 112 for emergencies, Tele-MANAS on 14416 and the Women Helpline on 181." />
      </Card>
      <Card padded={false} style={{ marginTop: space.lg }}>
        <ListRow icon="shield-outline" tint="purple" title="What are sensitive topics?" subtitle="Examples and how we handle them" onPress={() => navigation.navigate('Info', { slug: 'sensitive-what' })} />
        <ListRow icon="heart-outline" tint="pink" title="How it works" subtitle="How Setu Guide provides guidance on sensitive topics" onPress={() => navigation.navigate('Info', { slug: 'sensitive-how' })} />
        <ListRow icon="shield-half-outline" tint="amber" title="Safety & support" subtitle="Important information and support resources" onPress={() => navigation.navigate('SafetyResources')} last />
      </Card>
      <InfoNote icon="sparkles" text={GUIDE_AI_NOTE} style={{ marginTop: space.lg }} />
    </SettingsPage>
  );
}

// "Personalised suggestions" and "Help improve Sambandh" were removed: neither changed anything
// (what Setu Guide may use is set in What Setu Guide can access, and no feedback signals are collected).
export function AIPrivacy({ navigation }: any) {
  const { settings } = useAuth();
  if (!settings) return null;
  return (
    <SettingsPage active="ai" title="AI & Privacy" subtitle="What Setu Guide may use and how long your history is kept.">
      <Card padded={false}>
        <ListRow icon="lock-open-outline" tint="blue" title="What Setu Guide can access" subtitle="Choose which profile details it may use" onPress={() => navigation.navigate('GuideAccess')} last />
      </Card>
      <InfoNote icon="sparkles" title="Suggestions, not facts" text={GUIDE_AI_NOTE} style={{ marginTop: space.lg }} />
      <Group label="Learn more" style={{ marginTop: space.lg }}>
        <ListRow icon="shield-checkmark-outline" tint="blue" title="Data Usage & Privacy" subtitle="How Setu Guide uses information" onPress={() => navigation.navigate('Info', { slug: 'ai-data-usage' })} />
        <ListRow icon="git-network-outline" tint="purple" title="How Your Data Is Used" onPress={() => navigation.navigate('Info', { slug: 'ai-how-used' })} />
        <ListRow icon="eye-off-outline" tint="red" title="What Data Is Not Used" onPress={() => navigation.navigate('Info', { slug: 'ai-not-used' })} />
        <ListRow icon="lock-closed-outline" tint="green" title="Data Storage & Security" onPress={() => navigation.navigate('Info', { slug: 'ai-storage' })} />
        <ListRow icon="heart-outline" tint="pink" title="Our Commitment" onPress={() => navigation.navigate('Info', { slug: 'ai-commitment' })} />
        <ListRow icon="options-outline" tint="amber" title="Your Controls" onPress={() => navigation.navigate('Info', { slug: 'ai-controls' })} last />
      </Group>
      <Card padded={false}>
        <ListRow icon="time-outline" tint="slate" title="History retention" subtitle="Older Setu Guide messages are deleted automatically" value={RETENTION_LABEL[settings.ai.retention] || 'Until deleted'} onPress={() => navigation.navigate('SettingOption', { key: 'aiRetention' })} />
        <ListRow icon="sparkles-outline" tint="purple" title="Setu Guide settings" onPress={() => navigation.navigate('GuideSettings')} last />
      </Card>
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  over: { fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 0.8, color: colors.muted, marginTop: space.xl, marginBottom: 8 },
  bubble: { maxWidth: '88%' as any, borderRadius: 14, padding: 12 },
  user: { alignSelf: 'flex-end', backgroundColor: colors.primary },
  guide: { alignSelf: 'flex-start', backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border },
  text: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.text },
  time: { fontFamily: fonts.regular, fontSize: 11, color: colors.faint, marginTop: 4, alignSelf: 'flex-end' },
  label: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 0.3, color: colors.muted, marginBottom: 4 },
});

export { radius };
