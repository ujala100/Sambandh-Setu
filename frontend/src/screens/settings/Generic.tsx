import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { errorMessage } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useLive } from '../../context/LiveContext';
import { useLayout } from '../../hooks/useLayout';
import { MarketingFooter, MarketingHeader } from '../../layout/AuthLayout';
import { colors, fonts, space, TintName } from '../../theme';
import { Button, Card, IconTile, InfoNote, ListRow, RadioRow, ResultView, Screen, SelectField, useGoBack, useToast } from '../../ui';
import { Article, ArticleSlug, getArticle } from '../../content/articles';
import { SettingsPage } from './SettingsHome';

type OptionDef = {
  title: string; subtitle: string; path: string; active: string;
  options: { value: string; label: string; description?: string; icon?: any }[];
  note?: string; result?: string; extra?: 'ageRange';
};

/**
 * Every single-choice setting screen from the designs, driven by this table. Only settings that
 * change something are listed: notification frequency (no digests are sent), language (the app is
 * in English only), appearance (no dark theme yet) and Guide tone (not used by Setu Guide) were
 * removed; their stored values are kept and do nothing.
 */
export const OPTION_SCREENS: Record<string, OptionDef> = {
  whoCanSeeProfile: {
    title: 'Who can see my profile?', subtitle: 'Choose who can view your profile in Discover.', path: 'privacy.whoCanSeeProfile', active: 'privacy', result: 'visibility',
    options: [
      { value: 'everyone', label: 'Everyone', description: 'Anyone on Sambandh' },
      { value: 'matching', label: 'People matching my preferences', description: 'Only profiles that meet your preferences' },
      { value: 'connected', label: 'Connected people only', description: 'Only people you have accepted' },
      { value: 'selected', label: 'Selected people', description: 'Only people you send interest to or connect with' },
    ],
    note: 'You can change this setting anytime from Privacy & Visibility.',
  },
  peopleWhoCanFindMe: {
    title: 'People who can find me', subtitle: 'Choose who can discover your profile.', path: 'discovery.peopleWhoCanFindMe', active: 'discovery', result: 'settings',
    options: [
      { value: 'everyone', label: 'Everyone', description: 'All members can find you in Discover.' },
      { value: 'matching', label: 'People matching my preferences', description: 'Only people who fit your partner preferences.' },
      { value: 'verified', label: 'Verified members only', description: 'Only members with a verified identity.' },
      { value: 'nobody', label: 'Nobody', description: 'You will not appear in Discover. You can still send interest.' },
    ],
  },
  ageRangeVisibility: {
    title: 'Age range visibility', subtitle: 'Choose which age groups can see you in Discover.', path: 'discovery.ageRangeVisibility', active: 'discovery', result: 'settings', extra: 'ageRange',
    options: [
      { value: 'everyone', label: 'All ages', description: 'Members of any age can see you.' },
      { value: 'preferences', label: 'Use my partner preferences', description: 'Follow the age range in your partner preferences.' },
      { value: 'custom', label: 'Custom range', description: 'Choose a specific age range.' },
    ],
  },
  distanceVisibility: {
    title: 'Distance visibility', subtitle: 'Choose how far away people can be to see you.', path: 'discovery.distanceVisibility', active: 'discovery', result: 'settings',
    options: [
      { value: 'city', label: 'My city only', description: 'Only people who list the same city.' },
      { value: 'anywhere', label: 'Anywhere', description: 'People from any location can see you.' },
    ],
    note: 'This uses the city on your profile. We never use your device location, so distances in kilometres are not available.',
  },
  profileSuggestions: {
    title: 'Profile suggestions', subtitle: 'Choose how profiles are ordered in your Discover.', path: 'discovery.profileSuggestions', active: 'discovery', result: 'settings',
    options: [
      { value: 'balanced', label: 'Balanced', description: 'A mix of shared values, interests and location.' },
      { value: 'values', label: 'Shared values first', description: 'People whose values overlap with yours.' },
      { value: 'nearby', label: 'Nearby first', description: 'People in your city first.' },
      { value: 'new', label: 'Newest members first', description: 'People who joined most recently.' },
    ],
  },
  allowMessagesFrom: {
    title: 'Allow messages from', subtitle: 'Choose who can send you interest and start a conversation.', path: 'chat.allowMessagesFrom', active: 'chat', result: 'settings',
    options: [
      { value: 'everyone', label: 'Everyone', description: 'Any member who can see your profile.' },
      { value: 'connections', label: 'My preferences', description: 'Members who can see your profile under your privacy settings.' },
      { value: 'verified', label: 'Verified members only', description: 'Only members with a verified identity.' },
      { value: 'custom', label: 'Custom preferences', description: 'Set specific criteria.' },
    ],
  },
  aiRetention: {
    title: 'AI history retention', subtitle: 'How long Setu Guide keeps your conversation history.', path: 'ai.retention', active: 'ai', result: 'settings',
    options: [
      { value: 'strict', label: 'Until I delete it', description: 'Keep your Setu Guide chats until you delete them.' },
      { value: '30d', label: '30 days', description: 'Messages older than 30 days are deleted automatically.' },
      { value: '90d', label: '90 days', description: 'Messages older than 90 days are deleted automatically.' },
    ],
    note: 'A shorter period applies as soon as you save. You can also delete any conversation yourself in AI conversation history.',
  },
};

const getPath = (obj: any, path: string) => path.split('.').reduce((o, k) => o?.[k], obj);
const makePatch = (path: string, value: any) => path.split('.').reverse().reduce((acc, k) => ({ [k]: acc }), value as any);

export function SettingOption({ route, navigation }: any) {
  const key = route.params?.key as string;
  const def = OPTION_SCREENS[key];
  const { settings, updateSettings } = useAuth();
  const toast = useToast();
  const [value, setValue] = useState<string>(getPath(settings, def?.path || '') || '');
  const [ageMin, setAgeMin] = useState(String(settings?.discovery.ageMin || 21));
  const [ageMax, setAgeMax] = useState(String(settings?.discovery.ageMax || 40));
  const [busy, setBusy] = useState(false);
  const back = useGoBack('Settings');
  if (!def) return <Screen title="Settings" back="Settings"><InfoNote text="This setting does not exist." /></Screen>;
  const save = async () => {
    setBusy(true);
    try {
      let patch = makePatch(def.path, value);
      if (def.extra === 'ageRange' && value === 'custom') patch = { discovery: { ageRangeVisibility: 'custom', ageMin: Number(ageMin), ageMax: Number(ageMax) } };
      await updateSettings(patch);
      if (key === 'allowMessagesFrom' && value === 'custom') return navigation.navigate('CustomChatPrefs');
      if (def.result) navigation.navigate('Result', { kind: def.result });
      else { toast.show('Saved'); back(); }
    } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  const ages = Array.from({ length: 43 }, (_, i) => String(18 + i));
  return (
    <SettingsPage active={def.active} title={def.title} subtitle={def.subtitle} footer={<Button title={key === 'whoCanSeeProfile' ? 'Continue' : 'Save'} onPress={save} loading={busy} />}>
      {def.options.map((o) => <RadioRow key={o.value} label={o.label} description={o.description} icon={o.icon} selected={value === o.value} onPress={() => setValue(o.value)} />)}
      {def.extra === 'ageRange' && value === 'custom' ? (
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 8 }}>
          <View style={{ flex: 1 }}><SelectField label="From" value={ageMin} options={ages} onChange={setAgeMin} /></View>
          <View style={{ flex: 1 }}><SelectField label="To" value={ageMax} options={ages} onChange={setAgeMax} /></View>
        </View>
      ) : null}
      {def.note ? <InfoNote icon="information-circle" text={def.note} style={{ marginTop: space.md }} /> : null}
    </SettingsPage>
  );
}

const RESULTS: Record<string, { title: string; message: string; tone?: any; icon?: any; primary: [string, string, any?]; secondary?: [string, string, any?] }> = {
  notifications: { title: 'Notification preferences updated', message: 'Your notification frequency has been saved.', primary: ['Done', 'NotificationSettings'] },
  visibility: { title: 'Profile visibility updated', message: 'Your profile will now be shown according to your new setting.', primary: ['Done', 'PrivacyVisibility'] },
  settings: { title: 'Settings updated', message: 'Your changes have been saved.', primary: ['Done', 'Settings'] },
  guide: { title: 'Settings Updated', message: 'Your Setu Guide settings have been saved.', primary: ['Done', 'GuideSettings'] },
  sensitive: { title: 'Sensitive Topic Guidance Enabled', message: 'Setu Guide can now provide guidance on sensitive topics when you ask.', primary: ['Done', 'SensitiveTopics'] },
  report: { title: 'Report Submitted', message: "Thank you for helping keep Sambandh safe. Your report is in our team's review queue, where the most serious reports come first. We'll tell you in your notifications when it is closed.", tone: 'blue', icon: 'shield-checkmark', primary: ['Done', 'Main'], secondary: ['Back to Report & Safety', 'ReportSafety'] },
  support: { title: 'Message sent', message: "We've received your message. Replies from our team appear in your notifications in the app.", primary: ['Done', 'Help'] },
  problem: { title: 'Report Submitted', message: 'Thanks for letting us know. If our team replies, the reply will appear in your notifications.', primary: ['Done', 'Help'] },
  unblocked: { title: 'User Unblocked', message: 'This user has been unblocked successfully.', primary: ['Done', 'Settings'], secondary: ['Back to Blocked Users', 'BlockedUsers'] },
  familyAdded: { title: 'Invitation Sent', message: "We've created a family access invitation.", tone: 'blue', icon: 'paper-plane', primary: ['Done', 'FamilyAccess'], secondary: ['Add Another Member', 'FamilyAdd'] },
  familyRemoved: { title: 'Family Member Removed', message: 'This family member no longer has access to your profile.', primary: ['Done', 'PrivacyVisibility'], secondary: ['Back to Family Access', 'FamilyAccess'] },
  emailUpdated: { title: 'Email Address Updated', message: 'Your email address has been changed successfully.', primary: ['Back to Account', 'Account'] },
  phoneUpdated: { title: 'Phone Number Updated', message: 'Your phone number has been saved.', primary: ['Back to Account', 'Account'] },
  passwordUpdated: { title: 'Password updated', message: 'Your password was changed. You have been signed out on other devices.', primary: ['Done', 'PasswordSecurity'] },
  dataRequested: { title: 'Your data file is ready', message: Platform.OS === 'web' ? 'Your data file has been downloaded to this device.' : 'Your data file was prepared for you to save or share. You can download it again at any time.', primary: ['Done', 'ManageAccount'] },
  verificationSubmitted: { title: 'Verification in progress', message: "Your documents are waiting for review by our team. You'll get a notification when there is a decision, and the document photos are deleted once it is made. You can keep using the app meanwhile.", tone: 'amber', icon: 'time', primary: ['Done', 'Verification'] },
};

export function Result({ route, navigation }: any) {
  const r = RESULTS[route.params?.kind] || RESULTS.settings;
  const go = ([, screen, params]: [string, string, any?]) => navigation.navigate(screen, params);
  return (
    <Screen variant="none" title={r.title} maxWidth={560} centerContent>
      <ResultView title={r.title} message={route.params?.message || r.message} tone={r.tone || 'green'} icon={r.icon}
        primary={{ label: r.primary[0], onPress: () => go(r.primary) }} secondary={r.secondary ? { label: r.secondary[0], onPress: () => go(r.secondary!) } : undefined} />
    </Screen>
  );
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "22 December 2026" from YYYY-MM-DD, read as a calendar date (no time zone shift). */
const longDate = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return `${d} ${MONTH_NAMES[m - 1]} ${y}`;
};
/** Section headings render as <h2> on the web (the page title is the <h1>). */
const H2: any = Platform.OS === 'web' ? { 'aria-level': 2 } : {};

/** Pages offered when a help or policy address doesn't exist. */
const NOT_FOUND_LINKS: ArticleSlug[] = ['about', 'support', 'safety', 'community-guidelines', 'privacy-policy', 'terms'];

function Bullet({ text, tone }: { text: string; tone?: 'green' | 'red' }) {
  return (
    <View style={styles.bullet} role="listitem">
      <View style={[styles.dot, tone === 'red' && { backgroundColor: colors.danger }]} />
      <Text style={styles.bulletText}>{text}</Text>
    </View>
  );
}

function ArticleLinks({ slugs, onOpen }: { slugs: string[]; onOpen: (slug: string) => void }) {
  const items = slugs.map((slug) => ({ slug, article: getArticle(slug) })).filter((x): x is { slug: string; article: Article } => !!x.article);
  if (!items.length) return null;
  return (
    <Card padded={false}>
      {items.map(({ slug, article }, i) => (
        <ListRow key={slug} icon={(article.icon || 'document-text-outline') as any} tint={(article.tint as TintName) || 'slate'} title={article.title} subtitle={article.subtitle}
          onPress={() => onOpen(slug)} last={i === items.length - 1} />
      ))}
    </Card>
  );
}

/**
 * Static help / policy page (content/articles.ts). Works signed in or out; on the public website it
 * has the site header and footer. An unknown slug shows "Page not found", never another article.
 */
export function Info({ route, navigation }: any) {
  const slug = route.params?.slug as string | undefined;
  const a = getArticle(slug);
  const { user } = useAuth();
  const { wide } = useLayout();
  const live = useLive();
  // A section about a feature that is switched off (Casual ships off) is left out until it is on.
  const sections = a ? a.sections.filter((s) => !s.onlyWith || live.on(s.onlyWith)) : [];
  const title = a ? a.title : 'Page not found';
  useEffect(() => { navigation.setOptions({ title: `${title} · Sambandh` }); }, [navigation, title]);

  const open = (next: string) => navigation.push('Info', { slug: next });
  const home = user ? 'Settings' : 'Landing';
  const content = a ? (
    <>
      {a.icon ? <IconTile name={a.icon as any} tint={(a.tint as TintName) || 'blue'} size={52} style={{ marginBottom: space.md }} /> : null}
      {a.updated ? <Text style={styles.updated}>Last updated {longDate(a.updated)}</Text> : null}
      <Card>
        {sections.map((s, i) => (
          <View key={i} style={{ marginBottom: i < sections.length - 1 ? space.lg : 0 }}>
            {s.heading ? <Text style={styles.h} accessibilityRole="header" {...H2}>{s.heading}</Text> : null}
            {s.body ? <Text style={styles.body}>{s.body}</Text> : null}
            {s.bullets?.length ? <View role="list">{s.bullets.map((b) => <Bullet key={b} text={b} tone={s.tone} />)}</View> : null}
          </View>
        ))}
      </Card>
      {a.note ? <InfoNote text={a.note} style={{ marginTop: space.lg }} /> : null}
      {a.related?.length ? (
        <View style={{ marginTop: space.xl }}>
          <Text style={styles.h} accessibilityRole="header" {...H2}>Related pages</Text>
          <ArticleLinks slugs={a.related} onOpen={open} />
        </View>
      ) : null}
    </>
  ) : (
    <>
      <Card>
        <Text style={styles.body}>We couldn't find this page. The link may be out of date or mistyped.</Text>
        <Button title={user ? 'Back to Settings' : 'Go to the home page'} full={false} onPress={() => navigation.navigate(home)} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
      </Card>
      <Text style={[styles.h, { marginTop: space.xl }]} accessibilityRole="header" {...H2}>Help and policies</Text>
      <ArticleLinks slugs={NOT_FOUND_LINKS} onOpen={open} />
    </>
  );

  if (user) return <SettingsPage title={title} subtitle={a?.subtitle} back={home} maxWidth={760}>{content}</SettingsPage>;
  if (!wide) return <Screen title={title} subtitle={a?.subtitle} back={home} maxWidth={760}>{content}</Screen>;
  // Public website: the same header and footer as the home page.
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <MarketingHeader active="" />
      <Screen title={title} subtitle={a?.subtitle} back={home} maxWidth={760} footer={<MarketingFooter />}>{content}</Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: fonts.semibold, fontSize: 15.5, color: colors.text, marginBottom: 8 },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 22, color: colors.textSoft, marginBottom: 8 },
  updated: { fontFamily: fonts.medium, fontSize: 13, color: colors.muted, marginBottom: space.md },
  bullet: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 8 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primaryText, marginTop: 8 },
  bulletText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: 22, color: colors.textSoft },
});

export { Ionicons };
