/**
 * Shared Pen pieces: the frame of every Pen screen (the app's own frame for members, a light public
 * frame for visitors), publication cards with their actions and contextual menu, author headers and
 * feed lists. Editorial on purpose: serif type, thin rules between pieces, plain text labels.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { CommonActions, Link, useNavigation } from '@react-navigation/native';
import { Requests, errorMessage } from '../api';
import { useAuth } from '../context/AuthContext';
import { useLive } from '../context/LiveContext';
import { useLayout } from '../hooks/useLayout';
import { FeaturePaused } from '../components/Live';
import { MarketingFooter, MarketingHeader } from '../layout/AuthLayout';
import { colors, fonts, radius, space } from '../theme';
import { Button, ConfirmDialog, EmptyState, ErrorState, IconName, Screen, Sheet, SkeletonList, TextField, useToast } from '../ui';
import { formatDate, formatTime, timeAgo } from '../utils/format';
import { FeatherIcon } from './FeatherIcon';
import { PenMarkdown, serif } from './Markdown';
import { PenApi, PenAuthor, PenCollection, PenItem, PenPage, penRoute } from './api';
import { PenSessionProvider, useMember, usePen } from './session';

/** Short verse forms (same list as the server): set as verse, with an optional quote design. */
export const VERSE_KINDS = ['quote', 'poetry', 'shayari', 'ghazal'];
const OPEN_AUDIENCES = ['public', 'public_indexed', 'members'];

export const goPath = (nav: any, path: string) => {
  const r = penRoute(path);
  if (r) nav.navigate(r.name, r.params);
};

// ---------------- Frame ----------------

type FrameProps = {
  title?: string;
  subtitle?: string;
  /** Route to open when there is no history (a page opened from a link); false: no back arrow. */
  back?: string | false;
  headerRight?: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
  maxWidth?: number;
  refreshing?: boolean;
  onRefresh?: () => void;
  footer?: React.ReactNode;
  variant?: 'large' | 'center';
};

/**
 * Members get the app's own screen (inside the desktop shell, with the Pen entry highlighted);
 * visitors get the public site header and footer. Both read the same API with the same rules.
 */
export function PenFrame(props: FrameProps) {
  const member = useMember();
  const { on } = useLive();
  if (!on('pen')) return member ? <FeaturePaused feature="pen" /> : <PublicFrame title="Pen"><FeaturePaused feature="pen" inline /></PublicFrame>;
  return (
    <PenSessionProvider>
      {member ? (
        <Screen title={props.title} subtitle={props.subtitle} back={props.back === false ? undefined : props.back || 'PenHome'} headerRight={props.headerRight} aside={props.aside} maxWidth={props.maxWidth || 720}
          refreshing={props.refreshing} onRefresh={props.onRefresh} footer={props.footer} variant={props.variant || 'large'}>
          {props.children}
        </Screen>
      ) : <PublicFrame {...props} />}
    </PenSessionProvider>
  );
}

function PublicFrame({ title, subtitle, aside, children, maxWidth = 720 }: FrameProps) {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const { wide, gutter } = useLayout();
  const names: string[] = nav.getState?.()?.routeNames || [];
  const to = (name: string) => () => { if (names.includes(name)) nav.navigate(name); };
  const actions = user ? (
    <Button title="Continue setting up" size="sm" full={false} onPress={to(names.includes('VerifyEmail') ? 'VerifyEmail' : 'Onboarding')} style={{ minWidth: 170 }} />
  ) : (
    <>
      <Button title="Log in" variant="outline" full={false} size="sm" onPress={to('Login')} style={{ minWidth: 100 }} />
      <Button title="Join Sambandh Setu" full={false} size="sm" onPress={to('SignUp')} style={{ minWidth: 170 }} />
    </>
  );
  const header = wide ? <MarketingHeader active="Pen" actions={actions} /> : (
    <View style={[styles.phoneHead, { paddingHorizontal: gutter }]} role="banner">
      <Pressable onPress={() => nav.navigate('PenHome')} accessibilityRole="link" accessibilityLabel="Pen" style={styles.phoneBrand}>
        <FeatherIcon size={22} color={colors.navy} />
        <Text style={styles.phoneBrandText}>Pen</Text>
        <Text style={styles.phoneBrandSub}>Sambandh Setu</Text>
      </Pressable>
      <View style={{ flex: 1 }} />
      {user ? <Button title="Continue" size="sm" full={false} onPress={to(names.includes('VerifyEmail') ? 'VerifyEmail' : 'Onboarding')} />
        : <Button title="Log in" variant="ghost" size="sm" full={false} onPress={to('Login')} />}
    </View>
  );
  const Wrap: any = Platform.OS === 'web' ? View : SafeAreaView;
  return (
    <Wrap style={{ flex: 1, backgroundColor: colors.bg }} {...(Platform.OS === 'web' ? {} : { edges: ['top', 'left', 'right'] })}>
      {header}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View style={[styles.publicBody, { paddingHorizontal: gutter, paddingTop: wide ? 36 : 18, maxWidth: wide && aside ? maxWidth + 340 : maxWidth }, wide && aside ? { flexDirection: 'row', gap: 40 } : null]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            {title ? <Text style={styles.publicTitle} accessibilityRole="header">{title}</Text> : null}
            {subtitle ? <Text style={styles.publicSub}>{subtitle}</Text> : null}
            {children}
          </View>
          {aside ? <View style={wide ? { width: 300, gap: 16 } : { marginTop: space.xl, gap: 16 }}>{aside}</View> : null}
        </View>
        <View style={{ height: space.xxl }} />
        <MarketingFooter />
      </ScrollView>
    </Wrap>
  );
}

// ---------------- Small parts ----------------

/** "POETRY · हिन्दी · 2 MIN READ" (and who can read it, when that is narrower than members). */
export function KindLine({ item, own }: { item: PenItem; own?: boolean }) {
  const parts = [item.kindLabel];
  if (item.language && item.language !== 'en') parts.push(item.language.toUpperCase());
  if (item.long) parts.push(`${item.readingMinutes} min read`);
  if (own || !OPEN_AUDIENCES.includes(item.audience)) parts.push(item.audienceLabel);
  return <Text style={styles.kind}>{parts.join('  ·  ')}</Text>;
}

/** When it was published (or is scheduled), and edits. */
export const dateLine = (item: PenItem) => {
  if (item.status === 'scheduled' && item.publishedAt && new Date(item.publishedAt).getTime() > Date.now()) return `Scheduled for ${formatDate(item.publishedAt)}, ${formatTime(item.publishedAt)}`;
  if (!item.publishedAt) return item.status === 'removed' ? 'Removed by our team' : 'Draft';
  const days = (Date.now() - new Date(item.publishedAt).getTime()) / 864e5;
  return `${days < 7 ? timeAgo(item.publishedAt) : formatDate(item.publishedAt)}${item.editedAt ? ' · edited' : ''}`;
};

export function Byline({ item, large }: { item: PenItem; large?: boolean }) {
  const nav = useNavigation<any>();
  if (!item.author) return <Text style={styles.meta}>{dateLine(item)}</Text>;
  const co = item.contributors.filter((c) => c.role === 'coauthor');
  return (
    <View style={[styles.byline, large && { marginTop: 14 }]}>
      <Text style={[styles.meta, large && { fontSize: 14 }]}>
        <Text style={[styles.author, large && { fontSize: 15 }]} onPress={() => nav.navigate('PenAuthor', { handle: item.author!.handle })} accessibilityRole="link">{item.author.displayName}</Text>
        {co.length ? <>{' with '}{co.map((c, i) => (
          <Text key={c.handle}><Text style={styles.author} onPress={() => nav.navigate('PenAuthor', { handle: c.handle })} accessibilityRole="link">{c.displayName}</Text>{i < co.length - 1 ? ', ' : ''}</Text>
        ))}</> : null}
        {`  ·  @${item.author.handle}  ·  ${dateLine(item)}`}
      </Text>
    </View>
  );
}

export function Topics({ topics }: { topics: string[] }) {
  const nav = useNavigation<any>();
  if (!topics.length) return null;
  return (
    <View style={styles.topics}>
      {topics.map((t) => (
        <Text key={t} style={styles.topic} onPress={() => nav.navigate('PenTopic', { topic: t })} accessibilityRole="link" accessibilityLabel={`Topic ${t}`}>#{t}</Text>
      ))}
    </View>
  );
}

/** The text: whole for short pieces and on the publication page, a summary with "Continue reading" otherwise. */
export function PenBody({ item, page, onOpen }: { item: PenItem; page?: boolean; onOpen?: () => void }) {
  const verse = VERSE_KINDS.includes(item.kind);
  if (item.body === null) {
    return (
      <View>
        <Text style={[styles.summary, item.rtl && styles.rtl]}>{item.summary}</Text>
        {onOpen ? <Text style={styles.more} onPress={onOpen} accessibilityRole="link">Continue reading</Text> : null}
      </View>
    );
  }
  if (verse && item.template && item.template !== 'plain') return <QuoteDesign item={item} large={page} />;
  return <PenMarkdown text={item.body} tone={verse ? 'verse' : 'reading'} rtl={item.rtl} size={page ? undefined : verse ? 17 : 16} />;
}

/** Quote designs: type and rules only, no pictures. */
export function QuoteDesign({ item, large }: { item: Pick<PenItem, 'body' | 'template' | 'rtl' | 'kind' | 'sourceCredit'>; large?: boolean }) {
  const ink = item.template === 'ink';
  const box = item.template === 'framed' ? styles.framed : ink ? styles.ink : styles.serifQuote;
  return (
    <View style={box}>
      {item.template === 'serif' ? <Text style={styles.quoteMark}>“</Text> : null}
      <PenMarkdown text={item.body || ''} tone="verse" rtl={item.rtl} center size={large ? 22 : 19} color={ink ? '#F8F5E9' : colors.navy} inverse={ink} />
      {item.kind === 'quote' && item.sourceCredit ? <Text style={[styles.credit, ink && { color: '#E6DCC8' }]}>— {item.sourceCredit}</Text> : null}
    </View>
  );
}

/** A list of pieces on one sheet of paper, separated by thin rules. */
export function PenSheet({ children, style }: { children: React.ReactNode; style?: any }) {
  return <View style={[styles.sheet, style]}>{children}</View>;
}

// ---------------- Sharing ----------------

const siteUrl = (path: string) => {
  const origin = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://sambandh.online';
  return `${origin}${path}`;
};

export function useShare() {
  const toast = useToast();
  return async (path: string, title: string, restricted: boolean) => {
    const url = siteUrl(path);
    const note = restricted ? ' Only people who can already read it can open it.' : '';
    try {
      if (Platform.OS === 'web') {
        const n: any = (globalThis as any).navigator;
        if (n?.share) { await n.share({ title, url }); return; }
        if (n?.clipboard?.writeText) { await n.clipboard.writeText(url); toast.show(`Link copied.${note}`); return; }
        toast.show(url, 'info');
        return;
      }
      await Share.share({ message: url, url, title });
    } catch { /* the share sheet was closed */ }
  };
}

// ---------------- Card and actions ----------------

export type CardContext = 'feed' | 'author' | 'page' | 'saved' | 'own';

export function PenCard({ item, onChange, onRemoved, onAuthorGone, context = 'feed', extra }: {
  item: PenItem; onChange: (next: PenItem) => void; onRemoved?: () => void; onAuthorGone?: (handle: string) => void; context?: CardContext; extra?: React.ReactNode;
}) {
  const nav = useNavigation<any>();
  const open = () => goPath(nav, item.path);
  return (
    <View style={styles.card}>
      {item.repostedBy ? (
        <Text style={styles.repost}>
          <Ionicons name="repeat" size={13} color={colors.muted} />{'  Reposted by '}
          <Text style={styles.author} onPress={() => nav.navigate('PenAuthor', { handle: item.repostedBy!.handle })} accessibilityRole="link">{item.repostedBy.displayName}</Text>
          {item.repostedBy.note ? `: “${item.repostedBy.note}”` : ''}
        </Text>
      ) : null}
      <KindLine item={item} own={context === 'own'} />
      {item.title ? (
        <Link href={item.path} action={CommonActions.navigate('PenPublication', { slug: item.path.split('/').pop() })} style={[styles.cardTitle, item.rtl && styles.rtl]}>{item.title}</Link>
      ) : null}
      <View style={{ marginTop: item.title ? 6 : 8 }}>
        <PenBody item={item} onOpen={open} />
      </View>
      {context === 'author' || context === 'own' ? <Text style={[styles.meta, { marginTop: 8 }]}>{dateLine(item)}</Text> : <Byline item={item} />}
      {item.why?.length ? <Text style={styles.why}>{item.why.join('  ·  ')}</Text> : null}
      <Topics topics={item.topics} />
      <PenActions item={item} onChange={onChange} onRemoved={onRemoved} onAuthorGone={onAuthorGone} context={context} />
      {extra}
    </View>
  );
}

function Action({ icon, label, count, active, onPress, showLabel }: { icon: IconName; label: string; count?: number | null; active?: boolean; onPress: () => void; showLabel: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={count ? `${label}, ${count}` : label} accessibilityState={{ selected: !!active }} hitSlop={6}
      style={({ hovered, pressed }: any) => [styles.action, (hovered || pressed) && { backgroundColor: colors.bgTint }]}>
      <Ionicons name={icon} size={18} color={active ? colors.primaryText : colors.textSoft} />
      {showLabel ? <Text style={[styles.actionText, active && { color: colors.primaryText }]}>{label}</Text> : null}
      {count ? <Text style={[styles.actionText, active && { color: colors.primaryText }]}>{count}</Text> : null}
    </Pressable>
  );
}

export function PenActions({ item, onChange, onRemoved, onAuthorGone, onRespond, context = 'feed' }: {
  item: PenItem; onChange: (next: PenItem) => void; onRemoved?: () => void; onAuthorGone?: (handle: string) => void; onRespond?: () => void; context?: CardContext;
}) {
  const pen = usePen();
  const nav = useNavigation<any>();
  const toast = useToast();
  const share = useShare();
  const { wide } = useLayout();
  const [menu, setMenu] = useState(false);
  const v = item.viewer;

  const toggle = async (key: 'appreciated' | 'saved') => {
    if (!v) return pen.signIn(key === 'appreciated' ? 'appreciate writing' : 'save writing');
    const on = !v[key];
    const counts = key === 'appreciated' && item.counts ? { ...item.counts, appreciations: Math.max(0, item.counts.appreciations + (on ? 1 : -1)) } : item.counts;
    onChange({ ...item, viewer: { ...v, [key]: on }, counts });
    try {
      await (key === 'appreciated' ? PenApi.appreciate(item.id, on) : PenApi.save(item.id, on));
      if (key === 'saved' && on) toast.show('Saved. Only you can see what you save.');
    } catch (e) {
      onChange(item);
      if (!pen.handle(e)) toast.show(errorMessage(e), 'error');
    }
  };
  const respond = () => {
    if (!v) return pen.signIn('respond');
    if (onRespond) return onRespond();
    nav.navigate('PenPublication', { slug: item.path.split('/').pop(), respond: 1 });
  };

  return (
    <View style={styles.actions}>
      {v?.isAuthor ? (
        <Action icon="heart-outline" label="Appreciations" count={item.counts?.appreciations} onPress={() => toast.show('Pen shows you a count of appreciations, never names.', 'info')} showLabel={wide} />
      ) : (
        <Action icon={v?.appreciated ? 'heart' : 'heart-outline'} label={v?.appreciated ? 'Appreciated' : 'Appreciate'} count={item.counts?.appreciations} active={v?.appreciated} onPress={() => toggle('appreciated')} showLabel={wide} />
      )}
      <Action icon="chatbubble-outline" label="Respond" count={item.counts?.responses} onPress={respond} showLabel={wide} />
      <Action icon={v?.saved ? 'bookmark' : 'bookmark-outline'} label={v?.saved ? 'Saved' : 'Save'} active={v?.saved} onPress={() => toggle('saved')} showLabel={wide} />
      <Action icon="share-outline" label="Share" onPress={() => share(item.path, item.title || item.kindLabel, !['public', 'public_indexed'].includes(item.audience))} showLabel={wide} />
      <View style={{ flex: 1 }} />
      <Pressable onPress={() => setMenu(true)} accessibilityRole="button" accessibilityLabel="More options" hitSlop={8}
        style={({ hovered, pressed }: any) => [styles.action, (hovered || pressed) && { backgroundColor: colors.bgTint }]}>
        <Ionicons name="ellipsis-horizontal" size={18} color={colors.textSoft} />
      </Pressable>
      <PenMenu visible={menu} item={item} context={context} onClose={() => setMenu(false)} onChange={onChange} onRemoved={onRemoved} onAuthorGone={onAuthorGone} />
    </View>
  );
}

type MenuRow = { key: string; label: string; icon?: IconName; feather?: boolean; danger?: boolean; note?: string | null; onPress?: () => void };

/**
 * The contextual options of a publication. The author's relation (follow, Pen connection) and the
 * opt-in dating link are loaded when the menu opens. "View profile" and "Express interest privately"
 * appear only when the writer connected Pen with dating and the reader may already see that profile.
 */
export function PenMenu({ visible, item, context, onClose, onChange, onRemoved, onAuthorGone }: {
  visible: boolean; item: PenItem; context: CardContext; onClose: () => void; onChange: (next: PenItem) => void; onRemoved?: () => void; onAuthorGone?: (handle: string) => void;
}) {
  const pen = usePen();
  const nav = useNavigation<any>();
  const toast = useToast();
  const [author, setAuthor] = useState<PenAuthor | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirm, setConfirm] = useState<null | 'block' | 'interest' | 'delete' | 'unpublish'>(null);
  const [busy, setBusy] = useState(false);
  const [collect, setCollect] = useState(false);
  const own = !!item.viewer?.isAuthor;
  const handle = item.author?.handle || '';
  const name = item.author?.displayName || 'this writer';
  const slug = item.path.split('/').pop();

  useEffect(() => {
    if (!visible || own || !handle || !pen.member) return;
    let live = true;
    setLoading(true);
    PenApi.author(handle).then((a) => { if (live) setAuthor(a); }).catch(() => {}).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [visible, own, handle, pen.member]);

  const go = (screen: string, params?: any) => { onClose(); nav.navigate(screen, params); };
  const act = async (fn: () => Promise<any>, done?: string, after?: () => void) => {
    setBusy(true);
    try { await fn(); if (done) toast.show(done); after?.(); onClose(); } catch (e) { if (!pen.handle(e)) toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  const rel = author?.relation;
  const setRel = (patch: Partial<NonNullable<PenAuthor['relation']>>) => setAuthor((a) => (a && a.relation ? { ...a, relation: { ...a.relation, ...patch } } : a));

  const rows: MenuRow[] = [];
  if (handle && context !== 'author') rows.push({ key: 'pen', label: own ? 'View your Pen' : `View ${name}'s Pen`, feather: true, onPress: () => go('PenAuthor', { handle }) });
  if (!pen.member) {
    rows.push({ key: 'signin', label: 'Sign in for more options', icon: 'log-in-outline', onPress: () => { onClose(); pen.signIn('use Pen'); } });
  } else if (own) {
    if (item.status !== 'removed') rows.push({ key: 'edit', label: 'Edit', icon: 'create-outline', onPress: () => go('PenCompose', { id: item.id }) });
    rows.push({ key: 'mine', label: 'Your publications', icon: 'albums-outline', onPress: () => go('PenMine') });
    if (item.status === 'published' || item.status === 'scheduled') rows.push({ key: 'unpublish', label: 'Unpublish (back to drafts)', icon: 'eye-off-outline', onPress: () => setConfirm('unpublish') });
    rows.push({ key: 'delete', label: 'Delete', icon: 'trash-outline', danger: true, onPress: () => setConfirm('delete') });
  } else {
    if (author?.dating) rows.push({ key: 'profile', label: 'View profile', icon: 'person-outline', onPress: () => go('PersonProfile', { userId: author.dating!.profileId }) });
    if (item.viewer) {
      rows.push({
        key: 'appreciate', label: item.viewer.appreciated ? 'Remove appreciation' : 'Appreciate', icon: item.viewer.appreciated ? 'heart' : 'heart-outline',
        onPress: () => act(() => PenApi.appreciate(item.id, !item.viewer!.appreciated), undefined, () => onChange({
          ...item, viewer: { ...item.viewer!, appreciated: !item.viewer!.appreciated },
          counts: item.counts ? { ...item.counts, appreciations: Math.max(0, item.counts.appreciations + (item.viewer!.appreciated ? -1 : 1)) } : item.counts,
        })),
      });
      if (context !== 'page') rows.push({ key: 'respond', label: 'Respond', icon: 'chatbubble-outline', onPress: () => go('PenPublication', { slug, respond: 1 }) });
    }
    if (loading && !author) rows.push({ key: 'loading', label: 'Loading more options…', note: null });
    if (rel && !rel.self) {
      rows.push(rel.following
        ? { key: 'unfollow', label: `Unfollow ${name}`, icon: 'person-remove-outline', onPress: () => act(() => PenApi.follow(handle, false), `You no longer follow ${name}`, () => setRel({ following: false })) }
        : { key: 'follow', label: `Follow ${name}`, icon: 'person-add-outline', note: 'Following is one way. It never opens chat or makes a match.', onPress: () => act(() => PenApi.follow(handle, true), `You follow ${name} on Pen`, () => setRel({ following: true })) });
      const c = rel.connection || 'none';
      if (c === 'none') rows.push({ key: 'connect', label: 'Request a Pen connection', icon: 'git-network-outline', note: 'Connected members can share work with each other. It does not open chat.', onPress: () => act(() => PenApi.connect(handle), 'Connection request sent', () => setRel({ connection: 'requested' })) });
      if (c === 'requested') rows.push({ key: 'withdraw', label: 'Withdraw connection request', icon: 'close-circle-outline', onPress: () => act(() => PenApi.disconnect(handle), 'Request withdrawn', () => setRel({ connection: 'none' })) });
      if (c === 'received' && rel.connectionId) rows.push({ key: 'accept', label: 'Accept their connection request', icon: 'checkmark-circle-outline', onPress: () => act(() => PenApi.answerConnection(rel.connectionId!, true), `You and ${name} are connected on Pen`, () => setRel({ connection: 'connected' })) });
      if (c === 'connected') rows.push({ key: 'end', label: 'End Pen connection', icon: 'git-network-outline', onPress: () => act(() => PenApi.disconnect(handle), 'Pen connection ended', () => setRel({ connection: 'none' })) });
    }
    if (author?.dating) {
      if (author.dating.canSendInterest) rows.push({ key: 'interest', label: 'Express interest privately', icon: 'heart-circle-outline', note: 'Sent as an interest request in Connections. Nothing is shown on Pen.', onPress: () => setConfirm('interest') });
      else if (author.dating.interestNote) rows.push({ key: 'interest-note', label: 'Express interest privately', icon: 'heart-circle-outline', note: author.dating.interestNote });
    }
    if (item.viewer?.canRepost) {
      rows.push(item.viewer.reposted
        ? { key: 'unrepost', label: 'Undo repost', icon: 'repeat', onPress: () => act(() => PenApi.repost(item.id, false), 'Repost removed', () => onChange({ ...item, viewer: { ...item.viewer!, reposted: false } })) }
        : { key: 'repost', label: 'Repost to your followers', icon: 'repeat', onPress: () => act(() => PenApi.repost(item.id, true), 'Reposted to your followers', () => onChange({ ...item, viewer: { ...item.viewer!, reposted: true } })) });
    }
    if (item.viewer) rows.push({ key: 'collect', label: 'Add to a collection', icon: 'folder-open-outline', onPress: () => setCollect(true) });
    if (context === 'feed' && item.viewer) rows.push({ key: 'hide', label: 'Hide from my feeds', icon: 'eye-off-outline', note: 'A direct link still opens it.', onPress: () => act(() => PenApi.hide(item.id, true), 'Hidden from your feeds', onRemoved) });
    if (rel && !rel.self) {
      rows.push(rel.muted
        ? { key: 'unmute', label: `Unmute ${name}`, icon: 'volume-high-outline', onPress: () => act(() => PenApi.mute(handle, false), `${name} is unmuted`, () => setRel({ muted: false })) }
        : { key: 'mute', label: `Mute ${name}`, icon: 'volume-mute-outline', note: 'Their work leaves your feeds. They are not told.', onPress: () => act(() => PenApi.mute(handle, true), `${name} is muted`, () => { setRel({ muted: true }); if (context === 'feed') onAuthorGone?.(handle); }) });
    }
    if (item.viewer) rows.push({ key: 'report', label: 'Report this publication', icon: 'flag-outline', onPress: () => go('ReportFlow', { contentType: 'pen_publication', contentRef: item.id, penName: name }) });
    if (handle && item.viewer) rows.push({ key: 'block', label: `Block ${name}`, icon: 'ban-outline', danger: true, onPress: () => setConfirm('block') });
  }

  const doConfirm = async () => {
    if (confirm === 'interest' && author?.dating) {
      await act(() => Requests.send(author.dating!.profileId), 'Interest sent privately. They will see it in Connections.', () => setAuthor((a) => (a && a.dating ? { ...a, dating: { ...a.dating, canSendInterest: false, interestNote: 'You have already sent interest.' } } : a)));
    } else if (confirm === 'block') {
      await act(() => PenApi.block(handle), `${name} is blocked`, () => onAuthorGone ? onAuthorGone(handle) : onRemoved?.());
    } else if (confirm === 'unpublish') {
      await act(() => PenApi.unpublish(item.id), 'Moved back to your drafts', () => (onRemoved ? onRemoved() : onChange({ ...item, status: 'draft', publishedAt: null })));
    } else if (confirm === 'delete') {
      await act(() => PenApi.remove(item.id), 'Deleted', onRemoved);
    }
    setConfirm(null);
  };

  const CONFIRM = {
    interest: { title: 'Express interest privately?', message: `${name} will receive an interest request in Connections, the same as one sent from Discover. Nothing about it is shown on Pen.`, label: 'Send interest', destructive: false },
    block: { title: `Block ${name}?`, message: 'Neither of you will see the other anywhere on Sambandh Setu, on Pen or in dating. Follows and Pen connections between you end. They are not told.', label: 'Block', destructive: true },
    unpublish: { title: 'Unpublish?', message: 'It leaves every feed, page and profile at once and goes back to your drafts. Appreciations and responses are kept.', label: 'Unpublish', destructive: false },
    delete: { title: 'Delete this publication?', message: 'The text, its revisions, responses and appreciations are deleted. This cannot be undone.', label: 'Delete', destructive: true },
  } as const;

  return (
    <>
      <Sheet visible={visible && !confirm && !collect} onClose={onClose} title={item.title || item.kindLabel} maxWidth={480}>
        <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ paddingBottom: space.md }}>
          {rows.map((r) => (
            <Pressable key={r.key} onPress={busy ? undefined : r.onPress} disabled={!r.onPress} accessibilityRole="button" accessibilityLabel={r.note ? `${r.label}. ${r.note}` : r.label}
              style={({ hovered, pressed }: any) => [styles.menuRow, (hovered || pressed) && r.onPress && { backgroundColor: colors.bgTint }]}>
              <View style={styles.menuIcon}>
                {r.feather ? <FeatherIcon size={19} color={colors.navy} /> : r.icon ? <Ionicons name={r.icon} size={19} color={r.danger ? colors.dangerStrong : r.onPress ? colors.navy : colors.faint} /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.menuText, r.danger && { color: colors.dangerStrong }, !r.onPress && { color: colors.muted }]}>{r.label}</Text>
                {r.note ? <Text style={styles.menuNote}>{r.note}</Text> : null}
              </View>
            </Pressable>
          ))}
        </ScrollView>
      </Sheet>
      {confirm ? (
        <ConfirmDialog visible title={CONFIRM[confirm].title} message={CONFIRM[confirm].message} confirmLabel={CONFIRM[confirm].label} destructive={CONFIRM[confirm].destructive}
          icon={confirm === 'interest' ? 'heart-outline' : confirm === 'block' ? 'ban-outline' : confirm === 'delete' ? 'trash-outline' : 'eye-off-outline'}
          busy={busy} onCancel={() => setConfirm(null)} onConfirm={doConfirm} />
      ) : null}
      <CollectSheet visible={collect} publicationId={item.id} onClose={() => { setCollect(false); onClose(); }} />
    </>
  );
}

/** Add a publication to one of your private collections (or a new one). */
function CollectSheet({ visible, publicationId, onClose }: { visible: boolean; publicationId: string; onClose: () => void }) {
  const toast = useToast();
  const pen = usePen();
  const [items, setItems] = useState<PenCollection[] | null>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setItems(null);
    PenApi.collections().then((r) => setItems(r.items)).catch((e) => { toast.show(errorMessage(e), 'error'); setItems([]); });
  }, [visible]);
  const add = async (c: { id: string; title: string }) => {
    setBusy(true);
    try { await PenApi.collect(c.id, publicationId, true); toast.show(`Added to ${c.title}`); onClose(); } catch (e) { if (!pen.handle(e)) toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  const create = async () => {
    const t = title.trim();
    if (!t) return;
    setBusy(true);
    try { const c = await PenApi.createCollection(t); setTitle(''); await add({ id: c.id, title: t }); } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Add to a collection" maxWidth={460}>
      <Text style={styles.sheetNote}>Collections are private to you.</Text>
      <ScrollView style={{ maxHeight: 300 }}>
        {items === null ? <SkeletonList rows={2} /> : items.map((c) => (
          <Pressable key={c.id} onPress={() => add(c)} disabled={busy} accessibilityRole="button" style={({ hovered }: any) => [styles.menuRow, hovered && { backgroundColor: colors.bgTint }]}>
            <View style={styles.menuIcon}><Ionicons name="folder-outline" size={19} color={colors.navy} /></View>
            <View style={{ flex: 1 }}><Text style={styles.menuText}>{c.title}</Text><Text style={styles.menuNote}>{c.items} {c.items === 1 ? 'piece' : 'pieces'}</Text></View>
          </Pressable>
        ))}
      </ScrollView>
      <TextField label="New collection" value={title} onChangeText={(t) => setTitle(t.slice(0, 80))} placeholder="For example: Poems for winter" containerStyle={{ marginTop: space.md, marginBottom: space.sm }} />
      <Button title="Create and add" variant="secondary" onPress={create} disabled={!title.trim()} loading={busy} />
    </Sheet>
  );
}

// ---------------- Feeds ----------------

/** A paged list of publications with in-place updates (appreciate, save) and removals (hide, mute, block). */
export function usePenFeed(load: (cursor?: string) => Promise<PenPage>, deps: any[]) {
  const [items, setItems] = useState<PenItem[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  const first = useCallback(async (mode: 'initial' | 'refresh' = 'initial') => {
    const id = ++seq.current;
    if (mode === 'refresh') setRefreshing(true);
    else setItems(null);
    setError(null);
    try {
      const page = await loadRef.current();
      if (id !== seq.current) return;
      setItems(page.items);
      setCursor(page.nextCursor);
    } catch (e) {
      if (id === seq.current) setError(errorMessage(e));
    } finally {
      if (id === seq.current) setRefreshing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { first(); }, [first]);

  const loadMore = async () => {
    if (!cursor || more) return;
    const id = seq.current;
    setMore(true);
    try {
      const page = await loadRef.current(cursor);
      if (id !== seq.current) return;
      setItems((s) => {
        const seen = new Set((s || []).map((i) => i.id));
        return [...(s || []), ...page.items.filter((i) => !seen.has(i.id))];
      });
      setCursor(page.nextCursor);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setMore(false);
    }
  };
  const update = (next: PenItem) => setItems((s) => s && s.map((i) => (i.id === next.id ? { ...next, why: i.why, repostedBy: i.repostedBy } : i)));
  const remove = (id: string) => setItems((s) => s && s.filter((i) => i.id !== id));
  const removeAuthor = (handle: string) => setItems((s) => s && s.filter((i) => i.author?.handle !== handle && i.repostedBy?.handle !== handle));
  return { items, setItems, cursor, error, more, refreshing, loadMore, update, remove, removeAuthor, reload: () => first(), refresh: () => first('refresh') };
}

export function FeedList({ feed, context = 'feed', emptyTitle, emptyText, emptyAction, onEmptyAction }: {
  feed: ReturnType<typeof usePenFeed>; context?: CardContext; emptyTitle: string; emptyText?: string; emptyAction?: string; onEmptyAction?: () => void;
}) {
  if (feed.items === null) return feed.error ? <ErrorState message={feed.error} onRetry={feed.reload} /> : <SkeletonList rows={3} />;
  if (!feed.items.length) return <EmptyState icon="book-outline" tint="green" title={emptyTitle} text={emptyText} action={emptyAction} onAction={onEmptyAction} />;
  return (
    <View>
      <PenSheet>
        {feed.items.map((i) => (
          <PenCard key={`${i.id}${i.repostedBy ? `-r-${i.repostedBy.handle}` : ''}`} item={i} context={context} onChange={feed.update} onRemoved={() => feed.remove(i.id)} onAuthorGone={feed.removeAuthor} />
        ))}
      </PenSheet>
      {feed.cursor ? <Button title="Show more" variant="ghost" onPress={feed.loadMore} loading={feed.more} style={{ marginTop: space.lg }} /> : null}
      {feed.error ? <Text style={[styles.meta, { textAlign: 'center', marginTop: space.md }]}>{feed.error}</Text> : null}
    </View>
  );
}

// ---------------- People ----------------

/** Pen name, handle and bio, with follow, connection and (when the writer chose it) dating options. */
export function AuthorHeader({ author, onChange, onBlocked }: { author: PenAuthor; onChange: (a: PenAuthor) => void; onBlocked?: () => void }) {
  const pen = usePen();
  const nav = useNavigation<any>();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | 'block' | 'interest' | 'end'>(null);
  const [more, setMore] = useState(false);
  const rel = author.relation;
  const name = author.displayName;
  const set = (patch: Partial<NonNullable<PenAuthor['relation']>>, counts?: Partial<NonNullable<PenAuthor['counts']>>) =>
    onChange({ ...author, relation: rel ? { ...rel, ...patch } : rel, counts: author.counts && counts ? { ...author.counts, ...counts } : author.counts });
  const run = async (key: string, fn: () => Promise<any>, done: string, after: () => void) => {
    setBusy(key);
    try { await fn(); toast.show(done); after(); } catch (e) { if (!pen.handle(e)) toast.show(errorMessage(e), 'error'); } finally { setBusy(null); }
  };
  const follow = () => {
    if (!pen.member) return pen.signIn(`follow ${name}`);
    pen.ready(() => {
      const on = !rel?.following;
      run('follow', () => PenApi.follow(author.handle, on), on ? `You follow ${name} on Pen` : `You no longer follow ${name}`,
        () => set({ following: on }, author.counts ? { followers: Math.max(0, author.counts.followers + (on ? 1 : -1)) } : undefined));
    }, `follow ${name}`);
  };
  const connect = () => {
    if (!pen.member) return pen.signIn('connect on Pen');
    const c = rel?.connection || 'none';
    if (c === 'connected') return setConfirm('end');
    pen.ready(() => {
      if (c === 'none') run('connect', () => PenApi.connect(author.handle), 'Connection request sent', () => set({ connection: 'requested' }));
      else if (c === 'requested') run('connect', () => PenApi.disconnect(author.handle), 'Request withdrawn', () => set({ connection: 'none' }));
      else if (c === 'received' && rel?.connectionId) run('connect', () => PenApi.answerConnection(rel.connectionId!, true), `You and ${name} are connected on Pen`, () => set({ connection: 'connected' }));
    }, 'connect on Pen');
  };
  const connLabel = { none: 'Request connection', requested: 'Requested', received: 'Accept connection', connected: 'Connected' }[rel?.connection || 'none'];

  return (
    <View style={styles.authorHead}>
      <Text style={styles.authorName} accessibilityRole="header">{name}</Text>
      <Text style={styles.authorHandle}>@{author.handle}</Text>
      {author.bio ? <Text style={styles.authorBio}>{author.bio}</Text> : null}
      {author.counts ? (
        <Text style={styles.meta}>
          {author.counts.publications} {author.counts.publications === 1 ? 'publication' : 'publications'}  ·  {author.counts.followers} {author.counts.followers === 1 ? 'follower' : 'followers'}  ·  {author.counts.following} following
        </Text>
      ) : null}
      {rel?.followsYou ? <Text style={[styles.meta, { marginTop: 4 }]}>Follows you</Text> : null}
      <View style={styles.authorActions}>
        {rel?.self ? (
          <>
            <Button title="Write" size="sm" full={false} onPress={() => nav.navigate('PenCompose')} />
            <Button title="Pen settings" variant="ghost" size="sm" full={false} onPress={() => nav.navigate('PenSettings')} />
          </>
        ) : (
          <>
            <Button title={rel?.following ? 'Following' : 'Follow'} variant={rel?.following ? 'ghost' : 'primary'} size="sm" full={false} onPress={follow} loading={busy === 'follow'} />
            <Button title={connLabel} variant="ghost" size="sm" full={false} onPress={connect} loading={busy === 'connect'} />
            {author.dating ? <Button title="View profile" variant="ghost" size="sm" full={false} icon="person-outline" onPress={() => nav.navigate('PersonProfile', { userId: author.dating!.profileId })} /> : null}
            {pen.member ? (
              <Pressable onPress={() => setMore(true)} accessibilityRole="button" accessibilityLabel="More options" style={({ hovered }: any) => [styles.action, hovered && { backgroundColor: colors.bgTint }]}>
                <Ionicons name="ellipsis-horizontal" size={18} color={colors.textSoft} />
              </Pressable>
            ) : null}
          </>
        )}
      </View>
      {!rel?.self && author.dating ? (
        author.dating.canSendInterest
          ? <Text style={styles.datingNote}><Text style={styles.link} onPress={() => setConfirm('interest')} accessibilityRole="button">Express interest privately</Text>  ·  sent as an interest request in Connections; nothing is shown on Pen.</Text>
          : author.dating.interestNote ? <Text style={styles.datingNote}>{author.dating.interestNote}</Text> : null
      ) : null}
      <Sheet visible={more} onClose={() => setMore(false)} title={name} maxWidth={440}>
        {[
          rel?.muted
            ? { label: `Unmute ${name}`, icon: 'volume-high-outline' as IconName, on: () => run('mute', () => PenApi.mute(author.handle, false), `${name} is unmuted`, () => set({ muted: false })) }
            : { label: `Mute ${name}`, icon: 'volume-mute-outline' as IconName, on: () => run('mute', () => PenApi.mute(author.handle, true), `${name} is muted`, () => set({ muted: true })) },
          rel?.inCircle
            ? { label: 'Remove from your close circle', icon: 'remove-circle-outline' as IconName, on: () => run('circle', () => PenApi.setCircle(author.handle, false), 'Removed from your close circle', () => set({ inCircle: false })) }
            : { label: 'Add to your close circle', icon: 'add-circle-outline' as IconName, on: () => run('circle', () => PenApi.setCircle(author.handle, true), 'Added to your close circle. They are not told.', () => set({ inCircle: true })) },
          { label: `Block ${name}`, icon: 'ban-outline' as IconName, danger: true, on: () => setConfirm('block') },
        ].map((r) => (
          <Pressable key={r.label} onPress={() => { setMore(false); r.on(); }} accessibilityRole="button" style={({ hovered }: any) => [styles.menuRow, hovered && { backgroundColor: colors.bgTint }]}>
            <View style={styles.menuIcon}><Ionicons name={r.icon} size={19} color={(r as any).danger ? colors.dangerStrong : colors.navy} /></View>
            <Text style={[styles.menuText, (r as any).danger && { color: colors.dangerStrong }]}>{r.label}</Text>
          </Pressable>
        ))}
      </Sheet>
      <ConfirmDialog visible={confirm === 'block'} title={`Block ${name}?`} message="Neither of you will see the other anywhere on Sambandh Setu, on Pen or in dating. Follows and Pen connections between you end. They are not told."
        confirmLabel="Block" destructive icon="ban-outline" busy={busy === 'block'} onCancel={() => setConfirm(null)}
        onConfirm={() => run('block', () => PenApi.block(author.handle), `${name} is blocked`, () => { setConfirm(null); onBlocked?.(); })} />
      <ConfirmDialog visible={confirm === 'end'} title="End your Pen connection?" message={`Work you shared with your mutual connections stops reaching ${name}, and theirs stops reaching you. They are not told.`}
        confirmLabel="End connection" icon="git-network-outline" busy={busy === 'connect'} onCancel={() => setConfirm(null)}
        onConfirm={() => run('connect', () => PenApi.disconnect(author.handle), 'Pen connection ended', () => { setConfirm(null); set({ connection: 'none' }); })} />
      <ConfirmDialog visible={confirm === 'interest'} title="Express interest privately?" message={`${name} will receive an interest request in Connections, the same as one sent from Discover. Nothing about it is shown on Pen.`}
        confirmLabel="Send interest" icon="heart-outline" busy={busy === 'interest'} onCancel={() => setConfirm(null)}
        onConfirm={() => run('interest', () => Requests.send(author.dating!.profileId), 'Interest sent privately. They will see it in Connections.', () => {
          setConfirm(null);
          onChange({ ...author, dating: author.dating ? { ...author.dating, canSendInterest: false, interestNote: 'You have sent interest. They will see it in Connections.' } : null });
        })} />
    </View>
  );
}

/** A person in a Pen list: pen name and handle, opening their Pen. */
export function PersonRow({ name, handle, sub, right, last }: { name: string; handle: string; sub?: string; right?: React.ReactNode; last?: boolean }) {
  const nav = useNavigation<any>();
  return (
    <View style={[styles.personRow, !last && styles.rule]}>
      <Pressable onPress={() => nav.navigate('PenAuthor', { handle })} accessibilityRole="link" accessibilityLabel={`${name}, @${handle}`} style={{ flex: 1 }}>
        <Text style={styles.personName}>{name}</Text>
        <Text style={styles.meta}>@{handle}{sub ? `  ·  ${sub}` : ''}</Text>
      </Pressable>
      {right ? <View style={{ flexDirection: 'row', gap: 8 }}>{right}</View> : null}
    </View>
  );
}

/** Section heading inside Pen pages: small capitals and a rule. */
export function PenHeading({ title, right, style }: { title: string; right?: React.ReactNode; style?: any }) {
  return (
    <View style={[styles.heading, style]}>
      <Text style={styles.headingText} accessibilityRole="header">{title}</Text>
      {right}
    </View>
  );
}

/** Plain text links separated by dots: an editorial filter or link row. */
export function TextChoices<T extends string>({ options, value, onChange, label }: { options: { key: T; label: string }[]; value?: T; onChange: (k: T) => void; label?: string }) {
  return (
    <View style={styles.choices} accessibilityRole="tablist" accessibilityLabel={label}>
      {options.map((o, i) => {
        const on = o.key === value;
        return (
          <React.Fragment key={o.key}>
            {i > 0 ? <Text style={styles.dot}>·</Text> : null}
            <Pressable onPress={() => onChange(o.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} hitSlop={6}>
              {({ hovered }: any) => <Text style={[styles.choice, on && styles.choiceOn, hovered && !on && { color: colors.primaryText }]}>{o.label}</Text>}
            </Pressable>
          </React.Fragment>
        );
      })}
    </View>
  );
}

export const penStyles = StyleSheet.create({
  pageTitle: { fontFamily: serif, fontSize: 32, lineHeight: 40, fontWeight: '700', color: colors.navy, marginTop: 6 },
  pageTitleSmall: { fontFamily: serif, fontSize: 26, lineHeight: 33, fontWeight: '700', color: colors.navy, marginTop: 6 },
  lead: { fontFamily: serif, fontSize: 17, lineHeight: 27, color: colors.textSoft },
  meta: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.textSoft },
  label: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', color: colors.muted },
  rule: { borderBottomWidth: 1, borderBottomColor: colors.border },
  link: { fontFamily: fonts.semibold, color: colors.primaryText },
});

const styles = StyleSheet.create({
  phoneHead: { height: 58, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  phoneBrand: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  phoneBrandText: { fontFamily: serif, fontSize: 21, fontWeight: '700', color: colors.navy },
  phoneBrandSub: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted, marginLeft: 2, marginTop: 4 },
  publicBody: { width: '100%' as any, alignSelf: 'center' },
  publicTitle: { fontFamily: serif, fontSize: 34, lineHeight: 42, fontWeight: '700', color: colors.navy },
  publicSub: { fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 22, color: colors.muted, marginTop: 6, marginBottom: space.lg },
  kind: { fontFamily: fonts.semibold, fontSize: 10.5, letterSpacing: 1.1, textTransform: 'uppercase', color: colors.muted },
  meta: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  byline: { marginTop: 10 },
  author: { fontFamily: fonts.semibold, color: colors.navy },
  topics: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 8 },
  topic: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.primaryText },
  summary: { fontFamily: serif, fontSize: 16, lineHeight: 26, color: colors.text },
  more: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primaryText, marginTop: 6 },
  rtl: { writingDirection: 'rtl', textAlign: 'right' },
  framed: { borderWidth: 1, borderColor: colors.navy, padding: 6, marginVertical: 6 },
  ink: { backgroundColor: colors.navy, borderRadius: radius.sm, paddingVertical: 28, paddingHorizontal: 22, marginVertical: 6 },
  serifQuote: { paddingVertical: 10, paddingHorizontal: 12, marginVertical: 4 },
  quoteMark: { fontFamily: serif, fontSize: 56, lineHeight: 56, color: colors.primaryLine, textAlign: 'center', marginBottom: -12 },
  credit: { fontFamily: serif, fontStyle: 'italic', fontSize: 15, color: colors.muted, textAlign: 'center', marginTop: 4 },
  sheet: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: 22 },
  card: { paddingVertical: 22, borderBottomWidth: 1, borderBottomColor: colors.border },
  cardTitle: { fontFamily: serif, fontSize: 22, lineHeight: 29, fontWeight: '700', color: colors.navy, marginTop: 6 },
  repost: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted, marginBottom: 8 },
  why: { fontFamily: fonts.regular, fontStyle: 'italic', fontSize: 12.5, color: colors.muted, marginTop: 6 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 12, marginLeft: -8 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, minWidth: 36, paddingHorizontal: 8, borderRadius: radius.sm, justifyContent: 'center' },
  actionText: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSoft },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingHorizontal: 8, paddingVertical: 8, borderRadius: radius.sm },
  menuIcon: { width: 24, alignItems: 'center' },
  menuText: { fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  menuNote: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17, color: colors.muted, marginTop: 2 },
  sheetNote: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted, marginBottom: space.sm },
  authorHead: { paddingBottom: space.lg, marginBottom: space.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
  authorName: { fontFamily: serif, fontSize: 30, lineHeight: 38, fontWeight: '700', color: colors.navy },
  authorHandle: { fontFamily: fonts.medium, fontSize: 14, color: colors.muted, marginTop: 2 },
  authorBio: { fontFamily: serif, fontSize: 16.5, lineHeight: 26, color: colors.textSoft, marginTop: 10, marginBottom: 6 },
  authorActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 14 },
  datingNote: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted, marginTop: 10 },
  link: { fontFamily: fonts.semibold, color: colors.primaryText },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  personName: { fontFamily: fonts.semibold, fontSize: 15, color: colors.navy },
  rule: { borderBottomWidth: 1, borderBottomColor: colors.border },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: colors.navy, paddingBottom: 6, marginBottom: 4, marginTop: space.lg },
  headingText: { fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.navy },
  choices: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginVertical: space.md },
  choice: { fontFamily: fonts.medium, fontSize: 13.5, color: colors.muted, paddingVertical: 4 },
  choiceOn: { color: colors.navy, fontFamily: fonts.semibold, textDecorationLine: 'underline' },
  dot: { color: colors.faint, fontSize: 13 },
});
