import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { errorMessage, Push as PushApi, PushState } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useLive } from '../../context/LiveContext';
import { useLoad } from '../../hooks/useAsync';
import { colors, fonts, space } from '../../theme';
import { Button, Card, Group, InfoNote, ListRow, SelectField, TextLink, ToggleRow, useToast } from '../../ui';
import { formatDate } from '../../utils/format';
import * as WebPush from '../../push/webPush';
import { SettingsPage } from './SettingsHome';

function useSet() {
  const { updateSettings } = useAuth();
  const toast = useToast();
  return (patch: any) => updateSettings(patch).catch((e) => toast.show(errorMessage(e), 'error'));
}

/** Kinds of push notification a member can choose (backend: services/notificationText.js PUSH_KINDS). */
const PUSH_KINDS: { key: string; title: string; description: string; pen?: boolean }[] = [
  { key: 'messages', title: 'Messages', description: 'Who wrote to you. Never what they wrote.' },
  { key: 'requests', title: 'Interest and friend requests', description: 'When someone is interested in you or would like to be friends, and when they accept your request' },
  { key: 'journey', title: 'Journey updates', description: 'Stages, shared reflections and invitations to start the Setu journey' },
  { key: 'family', title: 'Family access', description: 'When a family member responds to your invitation' },
  { key: 'safety', title: 'Safety & verification', description: 'Verification results, report outcomes, support replies and decisions about your account' },
  { key: 'membership', title: 'Membership', description: 'When your free access or your membership is about to end' },
  { key: 'pen', title: 'Pen', description: 'Follows, responses, Pen connection requests and co-author invitations', pen: true },
];

const UNSUPPORTED: Record<WebPush.Unsupported, string> = {
  native: 'Push notifications are available in Sambandh on the web.',
  insecure: 'Push notifications need a secure connection.',
  unsupported: 'This browser cannot show push notifications. Chrome, Edge, Firefox and Safari can.',
  ios_home_screen: 'On iPhone and iPad, add Sambandh to your Home Screen first: tap Share, then Add to Home Screen. Open Sambandh from the Home Screen and turn this on there.',
  ios_version: 'Push notifications need iOS 16.4 or later on this iPhone or iPad.',
};

/** Push notifications: this device, the kinds to send, names on or off, and the devices that get them. */
function PushSettings({ state, setState, here, setHere, reload }: {
  state: PushState; setState: (s: PushState) => void; here: string | null; setHere: (e: string | null) => void; reload: () => void;
}) {
  const { settings } = useAuth();
  const set = useSet();
  const toast = useToast();
  const penOn = useLive().on('pen');
  const sup = WebPush.support();
  const [perm, setPerm] = useState(WebPush.permission());
  const [busy, setBusy] = useState<string | null>(null);
  // The worker is registered before the tap, so that turning push on can ask the browser at once.
  useEffect(() => { if (sup.ok) WebPush.prepare().catch(() => {}); }, [sup.ok]);
  if (!settings) return null;
  const n = settings.notifications;
  const on = !!state.current && !!here;
  const blocked = perm === 'denied' && !on;

  const toggle = (v: boolean) => {
    if (busy || !state.publicKey) return;
    setBusy('device');
    // Straight from the tap: Safari only asks for permission from the tap itself.
    const job = v
      ? WebPush.enable(state.publicKey).then(async (st) => {
        setState(st);
        setHere(await WebPush.currentEndpoint());
        toast.show('Push notifications are on for this device');
      })
      : WebPush.disable().then((st) => {
        setHere(null);
        if (st) setState(st); else reload();
        toast.show('Push notifications are off for this device');
      });
    job.catch((e) => toast.show(errorMessage(e), 'error')).finally(() => { setBusy(null); setPerm(WebPush.permission()); });
  };

  const sendTest = async () => {
    if (!here) return;
    setBusy('test');
    try {
      await PushApi.test(here);
      toast.show('Sent. It should appear in a few seconds.');
    } catch (e) {
      toast.show(errorMessage(e), 'error');
      reload();
    } finally {
      setBusy(null);
    }
  };

  const remove = async (id: string, current: boolean) => {
    setBusy(id);
    try {
      setState(await PushApi.removeDevice(id, here));
      if (current) { await WebPush.forgetHere(); setHere(null); }
      toast.show('That device will not get push notifications any more');
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const description = !sup.ok ? UNSUPPORTED[sup.reason]
    : blocked ? 'Notifications are blocked for Sambandh in this browser. Allow them in the browser\'s site settings, then turn this on.'
      : on ? 'Sambandh can notify you here, also when it is closed.'
        : 'Get notifications here, also when Sambandh is closed. Your browser asks you first.';

  return (
    <>
      <Group label="Push notifications">
        <View style={{ paddingHorizontal: 16 }}>
          <ToggleRow icon="phone-portrait-outline" tint="blue" title="On this device" description={description} value={on} disabled={!sup.ok || blocked || !!busy} onChange={toggle} last={!on} />
          {on ? <TextLink title={busy === 'test' ? 'Sending…' : 'Send a test notification'} size={13} style={{ marginBottom: space.sm }} onPress={busy ? undefined : sendTest} /> : null}
        </View>
      </Group>
      {state.devices.length ? (
        <>
          <Group label="Send push notifications about">
            <View style={{ paddingHorizontal: 16 }}>
              {PUSH_KINDS.filter((k) => !k.pen || penOn).map((k) => (
                <ToggleRow key={k.key} title={k.title} description={k.description} value={n.pushKinds?.[k.key] !== false} onChange={(v) => set({ notifications: { pushKinds: { [k.key]: v } } })} />
              ))}
              <ToggleRow title="Show names and details" description={'Off: a notification only says what kind of update it is, such as "You have a new message."'} value={n.pushPreview !== false} onChange={(v) => set({ notifications: { pushPreview: v } })} last />
            </View>
          </Group>
          <Group label="Devices with push notifications">
            <Card>
              {state.devices.map((d, i) => (
                <View key={d.id} style={[styles.device, i === 0 && { borderTopWidth: 0, paddingTop: 0 }]}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.deviceName}>{d.label}</Text>
                    <Text style={styles.deviceMeta}>{`Turned on ${formatDate(d.createdAt)}${d.current ? '. This device' : ''}`}</Text>
                  </View>
                  <Button title="Remove" variant="secondary" size="sm" onPress={() => remove(d.id, d.current)} loading={busy === d.id} accessibilityLabel={`Remove ${d.label}`} />
                </View>
              ))}
            </Card>
          </Group>
        </>
      ) : null}
    </>
  );
}

export function NotificationSettings({ navigation }: any) {
  const { settings } = useAuth();
  const set = useSet();
  const penOn = useLive().on('pen');
  // Push settings stay hidden when this cannot be loaded.
  const push = useLoad(async () => {
    const endpoint = await WebPush.currentEndpoint().catch(() => null);
    const state = await PushApi.state(endpoint);
    return { state, here: state.current ? endpoint : null };
  });
  const setPushState = (state: PushState) => push.setData((d) => ({ here: d?.here ?? null, state }));
  const setHere = (here: string | null) => push.setData((d) => (d ? { ...d, here } : d));
  if (!settings) return null;
  const n = settings.notifications;
  const pushOn = !!push.data?.state.available;
  return (
    <SettingsPage active="notifications" title="Notifications" subtitle="Choose what we notify you about, and where.">
      {/* Email and digest settings are not shown: Sambandh does not send email or digest notifications about activity. */}
      {pushOn && push.data ? <PushSettings state={push.data.state} setState={setPushState} here={push.data.here} setHere={setHere} reload={push.reload} /> : null}
      <Group label="In the app">
        <View style={{ paddingHorizontal: 16 }}>
          <ToggleRow icon="notifications-outline" tint="amber" title="In-app notifications" description="Shown in the bell on Home, as they happen." value={n.inApp} onChange={(v) => set({ notifications: { inApp: v } })} />
          <ToggleRow title="Interest requests" description="When someone is interested in you or accepts your interest" value={n.requests} onChange={(v) => set({ notifications: { requests: v } })} />
          <ToggleRow title="Messages" description="New chat messages" value={n.messages} onChange={(v) => set({ notifications: { messages: v } })} />
          <ToggleRow title="Journey updates" description="Stage completions and shared reflections" value={n.journey} onChange={(v) => set({ notifications: { journey: v } })} />
          <ToggleRow title="Family access" description="When a family member responds to your invitation" value={n.family} onChange={(v) => set({ notifications: { family: v } })} />
          <ToggleRow title="Safety & verification" description="Verification results and safety notices" value={n.safety} onChange={(v) => set({ notifications: { safety: v } })} last={!penOn} />
          {penOn ? <ToggleRow title="Pen" description="Follows, responses, Pen connection requests, co-author invitations and a count of appreciations" value={n.pen !== false} onChange={(v) => set({ notifications: { pen: v } })} last /> : null}
        </View>
      </Group>
      <InfoNote text={pushOn
        ? 'Push notifications never include what someone wrote to you, and you choose them for each device. We do not send emails or digests about activity. Decisions about your own account, such as a warning, always appear in the app.'
        : 'Notifications appear in the app. We do not send emails or digests about activity. Decisions about your own account, such as a warning, are always shown.'} />
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  device: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: space.md },
  deviceName: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  deviceMeta: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted, marginTop: 2 },
});

const ALLOW: Record<string, string> = { everyone: 'Everyone', connections: 'My preferences', verified: 'Verified members', custom: 'Custom' };

export function ChatSettings({ navigation }: any) {
  const { settings } = useAuth();
  const set = useSet();
  if (!settings) return null;
  const c = settings.chat;
  return (
    <SettingsPage active="chat" title="Chat" subtitle="Message settings and chat behaviour.">
      <Card padded={false}>
        <ListRow icon="people-outline" tint="blue" title="Allow messages from" subtitle="Who can send you interest and start a conversation" value={ALLOW[c.allowMessagesFrom]} onPress={() => navigation.navigate('SettingOption', { key: 'allowMessagesFrom' })} />
        <View style={{ paddingHorizontal: 16 }}>
          <ToggleRow icon="checkmark-done-outline" tint="green" title="Read receipts" description="Show when you've read messages. Shown only when both people have this on." value={c.readReceipts} onChange={(v) => set({ chat: { readReceipts: v } })} last />
        </View>
      </Card>
      <InfoNote icon="lock-closed" text="Chats are only possible between connected members. Block or report anyone from the chat menu." style={{ marginTop: space.lg }} />
    </SettingsPage>
  );
}

export function CustomChatPrefs({ navigation }: any) {
  const { settings, updateSettings } = useAuth();
  const toast = useToast();
  const [c, setC] = useState<Record<string, any>>({ ...(settings?.chat.custom || {}) });
  const save = async () => {
    try { await updateSettings({ chat: { allowMessagesFrom: 'custom', custom: c } }); navigation.navigate('Result', { kind: 'settings' }); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  return (
    <SettingsPage active="chat" title="Custom preferences" subtitle="Set specific criteria for who can message you." footer={<Button title="Save" onPress={save} />}>
      <SelectField label="Gender" icon="person-outline" value={c.gender} options={[{ value: 'my_preference', label: 'Matches my preference' }, { value: 'women', label: 'Women' }, { value: 'men', label: 'Men' }, { value: 'anyone', label: 'Anyone' }]} onChange={(v) => setC((s) => ({ ...s, gender: v }))} />
      <SelectField label="Age range" icon="calendar-outline" value={c.ageRange} options={[{ value: '18-30', label: '18 - 30 years' }, { value: '25-35', label: '25 - 35 years' }, { value: '30-40', label: '30 - 40 years' }, { value: 'any', label: 'Any' }]} onChange={(v) => setC((s) => ({ ...s, ageRange: v }))} />
      <SelectField label="Location" icon="location-outline" value={c.location} options={[{ value: '50', label: 'Within 50 km' }, { value: '100', label: 'Within 100 km' }, { value: '200', label: 'Within 200 km' }, { value: 'any', label: 'Anywhere' }]} onChange={(v) => setC((s) => ({ ...s, location: v }))} />
      <SelectField label="Education" icon="school-outline" value={c.education} options={[{ value: 'graduate', label: 'Graduate or above' }, { value: 'postgraduate', label: 'Postgraduate or above' }, { value: 'any', label: 'Any' }]} onChange={(v) => setC((s) => ({ ...s, education: v }))} />
      <SelectField label="Profession" icon="briefcase-outline" value={c.profession} options={[{ value: 'any', label: 'Any' }, { value: 'working', label: 'Working professional' }, { value: 'business', label: 'Business / self-employed' }]} onChange={(v) => setC((s) => ({ ...s, profession: v }))} />
      <Card padded={false} style={{ paddingHorizontal: 16 }}>
        <ToggleRow icon="shield-checkmark-outline" tint="blue" title="Verified members only" value={!!c.verifiedOnly} onChange={(v) => setC((s) => ({ ...s, verifiedOnly: v }))} />
        <ToggleRow icon="heart" tint="red" title="Only people I've interacted with" value={!!c.interactedOnly} onChange={(v) => setC((s) => ({ ...s, interactedOnly: v }))} last />
      </Card>
      <InfoNote text="You can set one or more criteria. Verified-only and interacted-only are applied to new interest requests." style={{ marginTop: space.lg }} />
    </SettingsPage>
  );
}

export function DiscoverySettings({ navigation }: any) {
  const { settings } = useAuth();
  const set = useSet();
  if (!settings) return null;
  const d = settings.discovery;
  const find: Record<string, string> = { everyone: 'Everyone', matching: 'Matching preferences', verified: 'Verified members', nobody: 'Nobody' };
  const age: Record<string, string> = { everyone: 'All ages', preferences: 'My preferences', custom: `${d.ageMin}-${d.ageMax}` };
  // Only "My city" and "Anywhere" work today (distance in km would need locations we do not collect); older choices behave as Anywhere.
  const dist: Record<string, string> = { city: 'My city', '50': 'Anywhere', '100': 'Anywhere', '200': 'Anywhere', anywhere: 'Anywhere' };
  const sugg: Record<string, string> = { balanced: 'Balanced', values: 'Shared values', nearby: 'Nearby', new: 'Newest' };
  return (
    <SettingsPage active="discovery" title="Discovery Settings" subtitle="Manage how you appear and who you can discover.">
      <Card padded={false}>
        <View style={{ paddingHorizontal: 16 }}>
          <ToggleRow icon="eye-outline" tint="blue" title="Show my profile in Discover" description="Turn off to stop appearing in Discover." value={settings.privacy.showInDiscover} onChange={(v) => set({ privacy: { showInDiscover: v } })} />
          <ToggleRow icon="pause-circle-outline" tint="amber" title="Hide profile temporarily" description={d.hideProfile ? (d.hideUntil ? `Hidden until ${new Date(d.hideUntil).toLocaleDateString()}` : 'Hidden until you turn this off') : 'Take a break without deleting anything.'} value={d.hideProfile} onChange={(v) => set({ discovery: { hideProfile: v } })} last />
        </View>
        {d.hideProfile ? (
          <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
            <SelectField label="Hide for" value={d.hideDuration} options={[{ value: '24h', label: '24 hours' }, { value: '3d', label: '3 days' }, { value: '7d', label: '7 days' }, { value: 'until_turned_off', label: 'Until I turn it off' }]} onChange={(v) => set({ discovery: { hideDuration: v, hideProfile: true } })} />
          </View>
        ) : null}
      </Card>
      <Card padded={false} style={{ marginTop: space.lg }}>
        <ListRow icon="people-outline" tint="purple" title="People who can find me" value={find[d.peopleWhoCanFindMe]} onPress={() => navigation.navigate('SettingOption', { key: 'peopleWhoCanFindMe' })} />
        <ListRow icon="calendar-outline" tint="blue" title="Age range visibility" value={age[d.ageRangeVisibility]} onPress={() => navigation.navigate('SettingOption', { key: 'ageRangeVisibility' })} />
        <ListRow icon="navigate-outline" tint="green" title="Distance visibility" value={dist[d.distanceVisibility]} onPress={() => navigation.navigate('SettingOption', { key: 'distanceVisibility' })} />
        <ListRow icon="sparkles-outline" tint="amber" title="Profile suggestions" value={sugg[d.profileSuggestions]} onPress={() => navigation.navigate('SettingOption', { key: 'profileSuggestions' })} last />
      </Card>
    </SettingsPage>
  );
}
