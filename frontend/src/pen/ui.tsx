/**
 * Shared Pen pieces: the frame of every Pen screen (the app's own frame for members, a light public
 * frame for visitors), publication cards with their four actions and contextual menu, author headers
 * and feed lists. Short personal pieces are set as designed cards (PenDesign); longer work as a text
 * card with its title and opening lines. Warm white, ink and a restrained rose (pen/theme.ts).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ariaPressed } from '../ui/a11y';
import { Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { CommonActions, Link, useNavigation } from '@react-navigation/native';
import { Requests, errorMessage } from '../api';
import { useAuth } from '../context/AuthContext';
import { useLive } from '../context/LiveContext';
import { useLayout } from '../hooks/useLayout';
import { FeaturePaused } from '../components/Live';
import { MarketingFooter, MarketingHeader } from '../layout/AuthLayout';
import { colors, fonts, radius, space } from '../theme';
import { Button, ConfirmDialog, ErrorState, IconName, LogoMark, Screen, Sheet, SkeletonList, TextField, useToast } from '../ui';
import { formatDate, formatTime, timeAgo } from '../utils/format';
import { FeatherIcon } from './FeatherIcon';
import { PenMarkdown, serif } from './Markdown';
import { PenApi, PenAuthor, PenCollection, PenItem, PenPage, penRoute } from './api';
import { PenSessionProvider, useMember, usePen } from './session';
import { designOf, pen, plainLength } from './theme';

export { CARD_KINDS } from './theme';

/** Short verse forms (same list as the server): line breaks are kept as written. */
export const VERSE_KINDS = ['quote', 'poetry', 'shayari', 'ghazal'];
const OPEN_AUDIENCES = ['public', 'public_indexed', 'members'];
/** "For you" reasons that say nothing beyond the date are left out of cards. */
const GENERIC_WHY = ['Recent on Pen', 'From the last month on Pen'];

export const goPath = (nav: any, path: string) => {
  const r = penRoute(path);
  if (r) nav.navigate(r.name, r.params);
};

// ---------------- Frame ----------------

type FrameProps = {
  title?: string;
  subtitle?: string;
  /** Show Pen's feather mark in place of a title (the screen is named "Pen" for screen readers). */
  mark?: boolean;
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
  /** Visitors' frame only: the page's scroll view (for "Explore"). */
  scrollRef?: React.RefObject<ScrollViewInstance | null>;
};

/** Pen's mark in a page header: the feather, named "Pen" for screen readers. */
export function PenMark({ size = 28 }: { size?: number }) {
  return <FeatherIcon size={size} color={pen.wine} label="Pen" />;
}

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
        <Screen title={props.title || (props.mark ? 'Pen' : undefined)} titleNode={props.mark ? <PenMark /> : undefined} subtitle={props.subtitle}
          back={props.back === false ? undefined : props.back || 'PenHome'} headerRight={props.headerRight} aside={props.aside} maxWidth={props.maxWidth || 720}
          refreshing={props.refreshing} onRefresh={props.onRefresh} footer={props.footer} variant={props.variant || 'large'} bg={pen.bg}>
          {props.children}
        </Screen>
      ) : <PublicFrame {...props} />}
    </PenSessionProvider>
  );
}

function PublicFrame({ title, subtitle, mark, aside, children, maxWidth = 720, scrollRef }: FrameProps) {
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
      <Button title="Join Sambandh" full={false} size="sm" onPress={to('SignUp')} style={{ minWidth: 170 }} />
    </>
  );
  const header = wide ? <MarketingHeader active="Pen" actions={actions} /> : (
    <View style={[styles.phoneHead, { paddingHorizontal: gutter }]} role="banner">
      <Pressable onPress={to('Landing')} accessibilityRole="link" accessibilityLabel="Sambandh home" style={styles.phoneBrand}>
        <LogoMark size={28} />
        <Text style={styles.phoneBrandText}>Sambandh</Text>
      </Pressable>
      <Pressable onPress={() => nav.navigate('PenHome')} accessibilityRole="link" accessibilityLabel="Pen" hitSlop={6} style={styles.phonePen}>
        <FeatherIcon size={22} color={pen.wine} />
      </Pressable>
      <View style={{ flex: 1 }} />
      {user ? <Button title="Continue" size="sm" full={false} onPress={to(names.includes('VerifyEmail') ? 'VerifyEmail' : 'Onboarding')} />
        : <Button title="Log in" variant="ghost" size="sm" full={false} onPress={to('Login')} />}
    </View>
  );
  const Wrap: any = Platform.OS === 'web' ? View : SafeAreaView;
  return (
    <Wrap style={{ flex: 1, backgroundColor: pen.bg }} {...(Platform.OS === 'web' ? {} : { edges: ['top', 'left', 'right'] })}>
      {header}
      <ScrollView ref={scrollRef as any} style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View style={[styles.publicBody, { paddingHorizontal: gutter, paddingTop: wide ? 28 : 14, maxWidth: wide && aside ? maxWidth + 340 : maxWidth }, wide && aside ? { flexDirection: 'row', gap: 40 } : null]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            {title && !mark ? <Text style={styles.publicTitle} accessibilityRole="header">{title}</Text> : null}
            {subtitle && !mark ? <Text style={styles.publicSub}>{subtitle}</Text> : null}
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

/** The first letter of a pen name in a soft circle (Pen never shows dating photos). */
export function Initial({ name, size = 34 }: { name?: string | null; size?: number }) {
  const letter = (String(name || '?').trim()[0] || '?').toUpperCase();
  return (
    <View style={[styles.initial, { width: size, height: size, borderRadius: size / 2 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text style={[styles.initialText, { fontSize: Math.round(size * 0.42) }]}>{letter}</Text>
    </View>
  );
}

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
      <Initial name={item.author.displayName} size={large ? 38 : 30} />
      <Text style={[styles.meta, { flex: 1 }, large && { fontSize: 14 }]}>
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

/** The text: a designed card for short personal pieces; otherwise whole for short pieces and on the page, a summary with "Continue reading" in lists. */
export function PenBody({ item, page, onOpen }: { item: PenItem; page?: boolean; onOpen?: () => void }) {
  const verse = VERSE_KINDS.includes(item.kind);
  if (item.body === null) {
    return (
      <View>
        <Text style={[styles.summary, item.rtl && styles.rtl]}>{item.summary}</Text>
        {onOpen ? <Text style={styles.more} onPress={onOpen} accessibilityRole="link">{item.long ? `Continue reading · ${item.readingMinutes} min` : 'Read'}</Text> : null}
      </View>
    );
  }
  if (item.card) return <PenDesign item={item} page={page} />;
  return <PenMarkdown text={item.body} tone={verse ? 'verse' : 'reading'} rtl={item.rtl} size={page ? undefined : verse ? 17 : 16} />;
}

let gradientSeq = 0;
type DesignItem = Pick<PenItem, 'body' | 'template' | 'rtl' | 'kind' | 'sourceCredit'> & { title?: string; author?: { displayName: string } | null };

/**
 * A short piece set as a card: the words on the writer's chosen design (a colour or a soft gradient,
 * drawn by the app: no pictures), with their pen name. Same designs as the public pages.
 */
export function PenDesign({ item, page, onOpen, label }: { item: DesignItem; page?: boolean; onOpen?: () => void; label?: string }) {
  const d = designOf(item.template);
  const [gid] = useState(() => `pen-design-${++gradientSeq}`);
  const text = item.body || '';
  const n = plainLength(text);
  const size = (n <= 80 ? 27 : n <= 160 ? 23 : n <= 240 ? 20 : 17.5) + (page ? 1 : 0);
  const card = (
    <View style={[styles.design, { backgroundColor: d.bg, minHeight: page ? 340 : 240 }, page && styles.designPage, d.rule && styles.designRule]}>
      {d.to ? (
        <View style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}>
          <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id={gid} x1="0.3" y1="0" x2="0.7" y2="1">
                <Stop offset="0" stopColor={d.bg} />
                <Stop offset="1" stopColor={d.to} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100" height="100" fill={`url(#${gid})`} />
          </Svg>
        </View>
      ) : null}
      {d.frame ? <View style={[StyleSheet.absoluteFill, styles.designFrame]} /> : null}
      {item.title && !page ? <Text style={[styles.designTitle, { color: d.ink }, item.rtl && styles.rtl]}>{item.title}</Text> : null}
      {d.mark ? <Text style={styles.designMark}>“</Text> : null}
      <PenMarkdown text={text} tone="verse" center rtl={item.rtl} size={size} color={d.ink} inverse={!!d.light} />
      {item.kind === 'quote' && item.sourceCredit ? <Text style={[styles.credit, { color: d.ink }]}>— {item.sourceCredit}</Text> : null}
      {item.author ? <Text style={[styles.watermark, { color: d.ink }]} numberOfLines={1}>{item.author.displayName}</Text> : null}
    </View>
  );
  if (!onOpen) return card;
  return <Pressable onPress={onOpen} accessibilityRole="link" accessibilityLabel={label}>{card}</Pressable>;
}

/** A list of rows on one sheet, separated by thin rules (your drafts, invitations). */
export function PenSheet({ children, style }: { children: React.ReactNode; style?: any }) {
  return <View style={[styles.sheet, style]}>{children}</View>;
}

// ---------------- Sharing ----------------

const siteUrl = (path: string) => {
  const origin = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://www.sambandh.online';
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
        if (n?.share) {
          // A closed share sheet is an AbortError. Any other failure (no share target, not allowed in
          // this browser or frame) falls back to copying the link, so the button always does something.
          try { await n.share({ title, url }); return; } catch (e: any) { if (e?.name === 'AbortError') return; }
        }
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

/** The writer of a card: initial, pen name (and co-authors), linking to their Pen page. */
function CardAuthor({ item }: { item: PenItem }) {
  const nav = useNavigation<any>();
  if (!item.author) return null;
  const co = item.contributors.filter((c) => c.role === 'coauthor');
  return (
    <Pressable onPress={() => nav.navigate('PenAuthor', { handle: item.author!.handle })} accessibilityRole="link" accessibilityLabel={`${item.author.displayName}, @${item.author.handle}`}
      style={styles.cardAuthor}>
      <Initial name={item.author.displayName} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.cardAuthorName} numberOfLines={1}>{item.author.displayName}{co.length ? <Text style={styles.cardAuthorWith}>{` with ${co.map((c) => c.displayName).join(', ')}`}</Text> : null}</Text>
        <Text style={styles.cardAuthorHandle} numberOfLines={1}>@{item.author.handle}</Text>
      </View>
    </Pressable>
  );
}

export function PenCard({ item, onChange, onRemoved, onAuthorGone, context = 'feed', extra }: {
  item: PenItem; onChange: (next: PenItem) => void; onRemoved?: () => void; onAuthorGone?: (handle: string) => void; context?: CardContext; extra?: React.ReactNode;
}) {
  const nav = useNavigation<any>();
  const open = () => goPath(nav, item.path);
  const design = !!item.card && item.body !== null;
  const byWriter = context !== 'author' && context !== 'own';
  const why = (item.why || []).filter((w) => !GENERIC_WHY.includes(w));
  return (
    <View style={styles.card}>
      {item.repostedBy ? (
        <Text style={[styles.repost, styles.pad]}>
          <Ionicons name="repeat" size={13} color={pen.muted} />{'  Reposted by '}
          <Text style={styles.author} onPress={() => nav.navigate('PenAuthor', { handle: item.repostedBy!.handle })} accessibilityRole="link">{item.repostedBy.displayName}</Text>
          {item.repostedBy.note ? `: “${item.repostedBy.note}”` : ''}
        </Text>
      ) : null}
      <View style={[styles.cardHead, styles.pad]}>
        {byWriter ? <CardAuthor item={item} /> : <View style={{ flex: 1 }}><KindLine item={item} own={context === 'own'} /></View>}
        <Text style={styles.cardDate}>{dateLine(item)}</Text>
      </View>
      {design ? (
        <PenDesign item={item} onOpen={open} label={item.title || `${item.kindLabel} by ${item.author?.displayName || 'a writer'}`} />
      ) : (
        <View style={styles.pad}>
          {byWriter ? <KindLine item={item} /> : null}
          {item.title ? (
            <Link href={item.path} action={CommonActions.navigate('PenPublication', { slug: item.path.split('/').pop() })} style={[styles.cardTitle, item.rtl && styles.rtl]}>{item.title}</Link>
          ) : null}
          <View style={{ marginTop: item.title ? 6 : 8 }}>
            <PenBody item={item} onOpen={open} />
          </View>
        </View>
      )}
      {why.length || item.topics.length || extra ? (
        <View style={[styles.pad, { paddingTop: 10 }]}>
          {why.length ? <Text style={styles.why}>{why.join('  ·  ')}</Text> : null}
          <Topics topics={item.topics} />
          {extra}
        </View>
      ) : null}
      <PenActions item={item} onChange={onChange} onRemoved={onRemoved} onAuthorGone={onAuthorGone} context={context} />
    </View>
  );
}

function Action({ icon, label, count, active, onPress, showLabel, a11y }: { icon: IconName; label: string; count?: number | null; active?: boolean; onPress: () => void; showLabel: boolean; a11y?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y || (count ? `${label}, ${count}` : label)} {...ariaPressed(!!active)} hitSlop={4}
      style={({ hovered, pressed }: any) => [styles.action, (hovered || pressed) && { backgroundColor: pen.roseSoft }]}>
      <Ionicons name={icon} size={19} color={active ? pen.rose : pen.soft} />
      {showLabel ? <Text style={[styles.actionText, active && { color: pen.roseInk }]}>{label}</Text> : null}
      {count ? <Text style={[styles.actionCount, active && { color: pen.roseInk }]}>{count}</Text> : null}
    </Pressable>
  );
}

/** The four actions under every piece (section 09): Appreciate, Respond, Share and More. Save is in More. */
export function PenActions({ item, onChange, onRemoved, onAuthorGone, onRespond, context = 'feed' }: {
  item: PenItem; onChange: (next: PenItem) => void; onRemoved?: () => void; onAuthorGone?: (handle: string) => void; onRespond?: () => void; context?: CardContext;
}) {
  const pen_ = usePen();
  const nav = useNavigation<any>();
  const toast = useToast();
  const share = useShare();
  const { width } = useLayout();
  const [menu, setMenu] = useState(false);
  const [rowWidth, setRowWidth] = useState(0);
  const v = item.viewer;
  // Labels need about 100px per action; on a phone-width card the row shows the icons (and counts) only.
  const showLabel = rowWidth ? rowWidth >= 420 : width >= 700;

  const appreciate = async () => {
    if (!v) return pen_.signIn('appreciate writing');
    const on = !v.appreciated;
    const counts = item.counts ? { ...item.counts, appreciations: Math.max(0, item.counts.appreciations + (on ? 1 : -1)) } : item.counts;
    onChange({ ...item, viewer: { ...v, appreciated: on }, counts });
    try {
      await PenApi.appreciate(item.id, on);
    } catch (e) {
      onChange(item);
      if (!pen_.handle(e)) toast.show(errorMessage(e), 'error');
    }
  };
  const respond = () => {
    if (!v) return pen_.signIn('respond');
    if (onRespond) return onRespond();
    nav.navigate('PenPublication', { slug: item.path.split('/').pop(), respond: 1 });
  };

  return (
    <View onLayout={(e) => setRowWidth(Math.round(e.nativeEvent.layout.width))} style={[styles.actions, context === 'page' && styles.actionsPage]}>
      {v?.isAuthor ? (
        <Action icon="heart-outline" label="Appreciations" count={item.counts?.appreciations} onPress={() => toast.show('Pen shows you a count of appreciations, never names.', 'info')} showLabel={showLabel} />
      ) : (
        <Action icon={v?.appreciated ? 'heart' : 'heart-outline'} label={v?.appreciated ? 'Appreciated' : 'Appreciate'} count={item.counts?.appreciations} active={v?.appreciated} onPress={appreciate} showLabel={showLabel} />
      )}
      <Action icon="chatbubble-outline" label="Respond" count={item.counts?.responses} onPress={respond} showLabel={showLabel} />
      <Action icon="share-outline" label="Share" onPress={() => share(item.path, item.title || item.kindLabel, !['public', 'public_indexed'].includes(item.audience))} showLabel={showLabel} />
      <Action icon="ellipsis-horizontal" label="More" a11y="More options" onPress={() => setMenu(true)} showLabel={showLabel} />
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
  const session = usePen();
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

  useEffect(() => {
    if (!visible || own || !handle || !session.member) return;
    let live = true;
    setLoading(true);
    PenApi.author(handle).then((a) => { if (live) setAuthor(a); }).catch(() => {}).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [visible, own, handle, session.member]);

  const go = (screen: string, params?: any) => { onClose(); nav.navigate(screen, params); };
  const act = async (fn: () => Promise<any>, done?: string, after?: () => void) => {
    setBusy(true);
    try { await fn(); if (done) toast.show(done); after?.(); onClose(); } catch (e) { if (!session.handle(e)) toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  const rel = author?.relation;
  const setRel = (patch: Partial<NonNullable<PenAuthor['relation']>>) => setAuthor((a) => (a && a.relation ? { ...a, relation: { ...a.relation, ...patch } } : a));

  const rows: MenuRow[] = [];
  if (handle && context !== 'author') rows.push({ key: 'pen', label: own ? 'View your Pen' : `More from ${name}`, feather: true, onPress: () => go('PenAuthor', { handle }) });
  if (!session.member) {
    rows.push({ key: 'save', label: 'Save', icon: 'bookmark-outline', onPress: () => { onClose(); session.signIn('save writing'); } });
    rows.push({ key: 'signin', label: 'Sign in for more options', icon: 'log-in-outline', onPress: () => { onClose(); session.signIn('use Pen'); } });
  } else if (own) {
    if (item.status !== 'removed') rows.push({ key: 'edit', label: 'Edit', icon: 'create-outline', onPress: () => go('PenCompose', { id: item.id }) });
    rows.push({ key: 'mine', label: 'Your publications', icon: 'albums-outline', onPress: () => go('PenMine') });
    if (item.status === 'published' || item.status === 'scheduled') rows.push({ key: 'unpublish', label: 'Unpublish (back to drafts)', icon: 'eye-off-outline', onPress: () => setConfirm('unpublish') });
    rows.push({ key: 'delete', label: 'Delete', icon: 'trash-outline', danger: true, onPress: () => setConfirm('delete') });
  } else {
    if (item.viewer) {
      const saved = item.viewer.saved;
      rows.push({
        key: 'save', label: saved ? 'Remove from saved' : 'Save', icon: saved ? 'bookmark' : 'bookmark-outline', note: saved ? null : 'Only you can see what you save.',
        onPress: () => act(() => PenApi.save(item.id, !saved), saved ? 'Removed from saved' : 'Saved. Only you can see what you save.', () => onChange({ ...item, viewer: { ...item.viewer!, saved: !saved } })),
      });
      rows.push({ key: 'collect', label: 'Add to a collection', icon: 'folder-open-outline', onPress: () => setCollect(true) });
    }
    if (author?.dating) rows.push({ key: 'profile', label: 'View profile', icon: 'person-outline', onPress: () => go('PersonProfile', { userId: author.dating!.profileId }) });
    if (loading && !author) rows.push({ key: 'loading', label: 'Loading more options…', note: null });
    if (rel && !rel.self) {
      rows.push(rel.following
        ? { key: 'unfollow', label: `Unfollow ${name}`, icon: 'person-remove-outline', onPress: () => act(() => PenApi.follow(handle, false), `You no longer follow ${name}`, () => setRel({ following: false })) }
        : { key: 'follow', label: `Follow ${name}`, icon: 'person-add-outline', note: 'Their new work appears in Following.', onPress: () => act(() => PenApi.follow(handle, true), `You follow ${name} on Pen`, () => setRel({ following: true })) });
      const c = rel.connection || 'none';
      if (c === 'none') rows.push({ key: 'connect', label: 'Request a Pen connection', icon: 'git-network-outline', note: 'Connected members can share work with each other.', onPress: () => act(() => PenApi.connect(handle), 'Connection request sent', () => setRel({ connection: 'requested' })) });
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
    block: { title: `Block ${name}?`, message: 'Neither of you will see the other anywhere on Sambandh, on Pen or in dating. Follows and Pen connections between you end. They are not told.', label: 'Block', destructive: true },
    unpublish: { title: 'Unpublish?', message: 'It leaves every feed, page and profile at once and goes back to your drafts. Appreciations and responses are kept.', label: 'Unpublish', destructive: false },
    delete: { title: 'Delete this publication?', message: 'The text, its revisions, responses and appreciations are deleted. This cannot be undone.', label: 'Delete', destructive: true },
  } as const;

  return (
    <>
      <Sheet visible={visible && !confirm && !collect} onClose={onClose} title={item.title || item.kindLabel} maxWidth={480}>
        <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ paddingBottom: space.md }}>
          {rows.map((r) => (
            <Pressable key={r.key} onPress={busy ? undefined : r.onPress} disabled={!r.onPress} accessibilityRole="button" accessibilityLabel={r.note ? `${r.label}. ${r.note}` : r.label}
              style={({ hovered, pressed }: any) => [styles.menuRow, (hovered || pressed) && r.onPress && { backgroundColor: pen.roseSoft }]}>
              <View style={styles.menuIcon}>
                {r.feather ? <FeatherIcon size={19} color={pen.wine} /> : r.icon ? <Ionicons name={r.icon} size={19} color={r.danger ? colors.dangerStrong : r.onPress ? pen.ink : colors.faint} /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.menuText, r.danger && { color: colors.dangerStrong }, !r.onPress && { color: pen.muted }]}>{r.label}</Text>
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
  const session = usePen();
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
    try { await PenApi.collect(c.id, publicationId, true); toast.show(`Added to ${c.title}`); onClose(); } catch (e) { if (!session.handle(e)) toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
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
          <Pressable key={c.id} onPress={() => add(c)} disabled={busy} accessibilityRole="button" style={({ hovered }: any) => [styles.menuRow, hovered && { backgroundColor: pen.roseSoft }]}>
            <View style={styles.menuIcon}><Ionicons name="folder-outline" size={19} color={pen.ink} /></View>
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

/** Pen's empty state: the feather, one line, and one action. */
export function PenEmpty({ title, text, action, onAction }: { title: string; text?: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.empty}>
      <FeatherIcon size={34} color={pen.rose} />
      <Text style={styles.emptyTitle}>{title}</Text>
      {text ? <Text style={styles.emptyText}>{text}</Text> : null}
      {action && onAction ? <Button title={action} full={false} onPress={onAction} style={{ marginTop: space.lg, minWidth: 200 }} /> : null}
    </View>
  );
}

/** Cards, one under another. */
export function PenCards({ items, context = 'feed', onChange, onRemoved, onAuthorGone }: {
  items: PenItem[]; context?: CardContext; onChange: (next: PenItem) => void; onRemoved?: (id: string) => void; onAuthorGone?: (handle: string) => void;
}) {
  return (
    <View style={styles.stack}>
      {items.map((i) => (
        <PenCard key={`${i.id}${i.repostedBy ? `-r-${i.repostedBy.handle}` : ''}`} item={i} context={context} onChange={onChange} onRemoved={onRemoved ? () => onRemoved(i.id) : undefined} onAuthorGone={onAuthorGone} />
      ))}
    </View>
  );
}

export function FeedList({ feed, context = 'feed', emptyTitle, emptyText, emptyAction, onEmptyAction }: {
  feed: ReturnType<typeof usePenFeed>; context?: CardContext; emptyTitle: string; emptyText?: string; emptyAction?: string; onEmptyAction?: () => void;
}) {
  if (feed.items === null) return feed.error ? <ErrorState message={feed.error} onRetry={feed.reload} /> : <SkeletonList rows={3} />;
  if (!feed.items.length) return <PenEmpty title={emptyTitle} text={emptyText} action={emptyAction} onAction={onEmptyAction} />;
  return (
    <View>
      <PenCards items={feed.items} context={context} onChange={feed.update} onRemoved={feed.remove} onAuthorGone={feed.removeAuthor} />
      {feed.cursor ? <Button title="Show more" variant="ghost" onPress={feed.loadMore} loading={feed.more} style={{ marginTop: space.md }} /> : null}
      {feed.error ? <Text style={[styles.meta, { textAlign: 'center', marginTop: space.md }]}>{feed.error}</Text> : null}
    </View>
  );
}

// ---------------- People ----------------

/** Pen name, handle and bio, with follow, connection and (when the writer chose it) dating options. */
export function AuthorHeader({ author, onChange, onBlocked }: { author: PenAuthor; onChange: (a: PenAuthor) => void; onBlocked?: () => void }) {
  const session = usePen();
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
    try { await fn(); toast.show(done); after(); } catch (e) { if (!session.handle(e)) toast.show(errorMessage(e), 'error'); } finally { setBusy(null); }
  };
  const follow = () => {
    if (!session.member) return session.signIn(`follow ${name}`);
    session.ready(() => {
      const on = !rel?.following;
      run('follow', () => PenApi.follow(author.handle, on), on ? `You follow ${name} on Pen` : `You no longer follow ${name}`,
        () => set({ following: on }, author.counts ? { followers: Math.max(0, author.counts.followers + (on ? 1 : -1)) } : undefined));
    }, `follow ${name}`);
  };
  const connect = () => {
    if (!session.member) return session.signIn('connect on Pen');
    const c = rel?.connection || 'none';
    if (c === 'connected') return setConfirm('end');
    session.ready(() => {
      if (c === 'none') run('connect', () => PenApi.connect(author.handle), 'Connection request sent', () => set({ connection: 'requested' }));
      else if (c === 'requested') run('connect', () => PenApi.disconnect(author.handle), 'Request withdrawn', () => set({ connection: 'none' }));
      else if (c === 'received' && rel?.connectionId) run('connect', () => PenApi.answerConnection(rel.connectionId!, true), `You and ${name} are connected on Pen`, () => set({ connection: 'connected' }));
    }, 'connect on Pen');
  };
  const connLabel = { none: 'Request connection', requested: 'Requested', received: 'Accept connection', connected: 'Connected' }[rel?.connection || 'none'];

  return (
    <View style={styles.authorHead}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Initial name={name} size={60} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.authorName} accessibilityRole="header">{name}</Text>
          <Text style={styles.authorHandle}>@{author.handle}</Text>
          {author.confirmed ? <Text style={styles.authorConfirmed}>Sambandh confirmed this is their name</Text> : null}
        </View>
      </View>
      {author.bio ? <Text style={styles.authorBio}>{author.bio}</Text> : null}
      {author.counts ? (
        <Text style={[styles.meta, { marginTop: author.bio ? 0 : 12 }]}>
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
            {session.member ? (
              <Pressable onPress={() => setMore(true)} accessibilityRole="button" accessibilityLabel="More options" style={({ hovered }: any) => [styles.iconBtn, hovered && { backgroundColor: pen.roseSoft }]}>
                <Ionicons name="ellipsis-horizontal" size={18} color={pen.soft} />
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
          <Pressable key={r.label} onPress={() => { setMore(false); r.on(); }} accessibilityRole="button" style={({ hovered }: any) => [styles.menuRow, hovered && { backgroundColor: pen.roseSoft }]}>
            <View style={styles.menuIcon}><Ionicons name={r.icon} size={19} color={(r as any).danger ? colors.dangerStrong : pen.ink} /></View>
            <Text style={[styles.menuText, (r as any).danger && { color: colors.dangerStrong }]}>{r.label}</Text>
          </Pressable>
        ))}
      </Sheet>
      <ConfirmDialog visible={confirm === 'block'} title={`Block ${name}?`} message="Neither of you will see the other anywhere on Sambandh, on Pen or in dating. Follows and Pen connections between you end. They are not told."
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
      <Pressable onPress={() => nav.navigate('PenAuthor', { handle })} accessibilityRole="link" accessibilityLabel={`${name}, @${handle}`} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Initial name={name} size={36} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.personName} numberOfLines={1}>{name}</Text>
          <Text style={styles.meta} numberOfLines={1}>@{handle}{sub ? `  ·  ${sub}` : ''}</Text>
        </View>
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
            <Pressable onPress={() => onChange(o.key)} accessibilityRole="tab" aria-selected={on} hitSlop={6}>
              {({ hovered }: any) => <Text style={[styles.choice, on && styles.choiceOn, hovered && !on && { color: pen.roseInk }]}>{o.label}</Text>}
            </Pressable>
          </React.Fragment>
        );
      })}
    </View>
  );
}

export const penStyles = StyleSheet.create({
  pageTitle: { fontFamily: serif, fontSize: 32, lineHeight: 40, fontWeight: '700', color: pen.ink, marginTop: 6 },
  pageTitleSmall: { fontFamily: serif, fontSize: 26, lineHeight: 33, fontWeight: '700', color: pen.ink, marginTop: 6 },
  lead: { fontFamily: serif, fontSize: 17, lineHeight: 27, color: pen.soft },
  meta: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: pen.muted },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: pen.soft },
  label: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', color: pen.muted },
  rule: { borderBottomWidth: 1, borderBottomColor: pen.line },
  link: { fontFamily: fonts.semibold, color: pen.roseInk },
});

const styles = StyleSheet.create({
  phoneHead: { height: 58, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: pen.surface, borderBottomWidth: 1, borderBottomColor: pen.line },
  phoneBrand: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  phoneBrandText: { fontFamily: fonts.bold, fontSize: 16, color: pen.rose },
  phonePen: { height: 40, paddingLeft: 12, borderLeftWidth: 1, borderLeftColor: pen.line, justifyContent: 'center' },
  publicBody: { width: '100%' as any, alignSelf: 'center' },
  publicTitle: { fontFamily: serif, fontSize: 34, lineHeight: 42, fontWeight: '700', color: pen.ink },
  publicSub: { fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 22, color: pen.muted, marginTop: 6, marginBottom: space.lg },
  initial: { backgroundColor: pen.roseSoft, alignItems: 'center', justifyContent: 'center' },
  initialText: { fontFamily: fonts.bold, color: pen.roseInk },
  kind: { fontFamily: fonts.semibold, fontSize: 10.5, letterSpacing: 1.1, textTransform: 'uppercase', color: pen.roseInk },
  meta: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: pen.muted },
  byline: { marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  author: { fontFamily: fonts.semibold, color: pen.ink },
  topics: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 2 },
  topic: { fontFamily: fonts.medium, fontSize: 13, color: pen.roseInk },
  summary: { fontFamily: serif, fontSize: 16.5, lineHeight: 26, color: pen.soft },
  more: { fontFamily: fonts.semibold, fontSize: 13.5, color: pen.roseInk, marginTop: 8 },
  rtl: { writingDirection: 'rtl', textAlign: 'right' },
  design: { position: 'relative', overflow: 'hidden', justifyContent: 'center', paddingTop: 44, paddingBottom: 40, paddingHorizontal: 28 },
  designPage: { borderRadius: 20 },
  designRule: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: pen.line },
  designFrame: { margin: 12, borderWidth: 1, borderColor: pen.wine, pointerEvents: 'none' },
  designTitle: { fontFamily: serif, fontSize: 15, lineHeight: 21, fontWeight: '700', letterSpacing: 0.3, textAlign: 'center', marginBottom: 14, opacity: 0.9 },
  designMark: { fontFamily: serif, fontSize: 64, lineHeight: 52, color: '#E4A9BE', textAlign: 'center', marginBottom: 6 },
  watermark: { position: 'absolute', right: 16, bottom: 12, maxWidth: '70%' as any, fontFamily: fonts.medium, fontSize: 12, letterSpacing: 0.2, opacity: 0.75 },
  credit: { fontFamily: serif, fontStyle: 'italic', fontSize: 15, textAlign: 'center', marginTop: 10, opacity: 0.85 },
  sheet: { backgroundColor: pen.surface, borderWidth: 1, borderColor: pen.line, borderRadius: 14, paddingHorizontal: 20 },
  stack: { gap: 16 },
  card: { backgroundColor: pen.surface, borderWidth: 1, borderColor: pen.line, borderRadius: 18, overflow: 'hidden' },
  pad: { paddingHorizontal: 18 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 14, paddingBottom: 12 },
  cardAuthor: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardAuthorName: { fontFamily: fonts.semibold, fontSize: 14.5, color: pen.ink },
  cardAuthorWith: { fontFamily: fonts.regular, color: pen.muted },
  cardAuthorHandle: { fontFamily: fonts.regular, fontSize: 12.5, color: pen.muted },
  cardDate: { fontFamily: fonts.regular, fontSize: 12.5, color: pen.muted },
  cardTitle: { fontFamily: serif, fontSize: 22, lineHeight: 29, fontWeight: '700', color: pen.ink, marginTop: 6 },
  repost: { fontFamily: fonts.regular, fontSize: 12.5, color: pen.muted, paddingTop: 12 },
  why: { fontFamily: fonts.regular, fontStyle: 'italic', fontSize: 12.5, color: pen.muted, marginBottom: 6 },
  actions: { flexDirection: 'row', alignItems: 'center', marginTop: 10, paddingHorizontal: 6, paddingVertical: 4, borderTopWidth: 1, borderTopColor: pen.line },
  actionsPage: { marginTop: 22, paddingHorizontal: 0, borderBottomWidth: 1, borderBottomColor: pen.line },
  action: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, paddingHorizontal: 4, borderRadius: 10 },
  actionText: { fontFamily: fonts.medium, fontSize: 13.5, color: pen.soft },
  actionCount: { fontFamily: fonts.medium, fontSize: 13, color: pen.muted },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingHorizontal: 8, paddingVertical: 8, borderRadius: radius.sm },
  menuIcon: { width: 24, alignItems: 'center' },
  menuText: { fontFamily: fonts.medium, fontSize: 15, color: pen.ink },
  menuNote: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17, color: pen.muted, marginTop: 2 },
  sheetNote: { fontFamily: fonts.regular, fontSize: 13, color: pen.muted, marginBottom: space.sm },
  empty: { alignItems: 'center', paddingVertical: 56, paddingHorizontal: 16 },
  emptyTitle: { fontFamily: serif, fontSize: 24, lineHeight: 33, color: pen.ink, textAlign: 'center', marginTop: 14 },
  emptyText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: pen.muted, textAlign: 'center', marginTop: 6, maxWidth: 460 },
  authorHead: { paddingBottom: space.lg, marginBottom: space.lg, borderBottomWidth: 1, borderBottomColor: pen.line },
  authorName: { fontFamily: serif, fontSize: 28, lineHeight: 35, fontWeight: '700', color: pen.ink },
  authorHandle: { fontFamily: fonts.medium, fontSize: 14, color: pen.muted, marginTop: 2 },
  authorConfirmed: { fontFamily: fonts.regular, fontSize: 12.5, color: pen.soft, marginTop: 2 },
  authorBio: { fontFamily: serif, fontSize: 16.5, lineHeight: 26, color: pen.soft, marginTop: 14, marginBottom: 6 },
  authorActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 14 },
  datingNote: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: pen.muted, marginTop: 10 },
  link: { fontFamily: fonts.semibold, color: pen.roseInk },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  personName: { fontFamily: fonts.semibold, fontSize: 15, color: pen.ink },
  rule: { borderBottomWidth: 1, borderBottomColor: pen.line },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: pen.line, paddingBottom: 6, marginBottom: 4, marginTop: space.lg },
  headingText: { fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 1.2, textTransform: 'uppercase', color: pen.muted },
  choices: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginVertical: space.md },
  choice: { fontFamily: fonts.medium, fontSize: 13.5, color: pen.muted, paddingVertical: 4 },
  choiceOn: { color: pen.ink, fontFamily: fonts.semibold, textDecorationLine: 'underline' },
  dot: { color: colors.faint, fontSize: 13 },
});
