import React from 'react';
import { KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLinkProps, useNavigation } from '@react-navigation/native';
import { colors, fonts, space } from '../theme';
import { useLayout } from '../hooks/useLayout';

type Props = {
  title?: string;
  /** Shown in place of the title text (for example Pen's feather mark); `title` still names the screen for screen readers. */
  titleNode?: React.ReactNode;
  subtitle?: string;
  /** true = go back; string = route to open when there is no history (e.g. after a page refresh). */
  back?: boolean | string;
  onBack?: () => void;
  fill?: boolean;
  /** 'large' = back arrow then big title (App settings screens); 'center' = title centred in the bar. */
  variant?: 'large' | 'center' | 'none';
  headerRight?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Right rail on desktop. */
  aside?: React.ReactNode;
  asideOnMobile?: boolean;
  asideWidth?: number;
  /** Left column on desktop (Settings menu). */
  sidebar?: React.ReactNode;
  scroll?: boolean;
  padded?: boolean;
  /** Max width of the main column on desktop. */
  maxWidth?: number;
  bg?: string;
  /** Screen sits above the floating tab bar on phones. */
  tab?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  breadcrumb?: string[];
  centerContent?: boolean;
  /**
   * When this changes, the page scrolls back to the top: for a screen that shows another part in place
   * (the team console's sections), so the new part is not left above a long side menu scrolled down.
   */
  scrollResetKey?: string | number;
};

/**
 * Back that always goes somewhere: the previous page when there is one, otherwise `fallback` (with
 * `params`). After a page refresh or on a link opened directly there is no history to go back to.
 */
export function useGoBack(fallback?: string, params?: object) {
  const nav = useNavigation<any>();
  return () => {
    if (nav.canGoBack()) nav.goBack();
    else nav.navigate(fallback || 'Main', params);
  };
}

/** Where a link leads: a screen of the linking config (RootNavigator.tsx) and its params. */
export type LinkTarget = { screen: string; params?: object };

/**
 * A Pressable that is a real link on the web: an <a href> whose address comes from the linking
 * config. A plain click or tap opens the page inside the app; ctrl, cmd, shift or middle click is
 * left to the browser (a new tab or window). In the phone apps it is an ordinary Pressable.
 */
export function LinkPressable({ to, ...rest }: Omit<React.ComponentProps<typeof Pressable>, 'onPress'> & { to: LinkTarget }) {
  const link = useLinkProps<any>({ screen: to.screen, params: to.params } as any);
  return (
    <Pressable
      accessibilityRole="link"
      {...rest}
      {...(Platform.OS === 'web' && link.href ? ({ href: link.href } as any) : null)}
      onPress={(e) => link.onPress(e as any)}
    />
  );
}
export function Screen({ title, titleNode, subtitle, back, onBack, variant = 'large', headerRight, children, footer, aside, asideOnMobile, asideWidth, sidebar, scroll = true, padded = true, maxWidth, bg = colors.bg, tab, refreshing, onRefresh, breadcrumb, centerContent, fill = false, scrollResetKey }: Props) {
  const { wide, gutter } = useLayout();
  const scrollRef = React.useRef<ScrollViewInstance | null>(null);
  React.useEffect(() => {
    if (scrollResetKey !== undefined) scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [scrollResetKey]);
  const goBack = useGoBack(typeof back === 'string' ? back : undefined);
  const handleBack = onBack || goBack;
  const refresh = onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.primary} /> : undefined;

  if (wide) {
    const main = (
      <View style={[
  // With a side panel the two share any shortfall (narrow laptop windows, a phone's desktop site)
  // rather than the main column alone collapsing. Where both fit, nothing changes.
  { flexGrow: 1, flexShrink: 1, flexBasis: aside ? 440 : 0, minWidth: 0, maxWidth: maxWidth || (aside ? 900 : sidebar ? 760 : 1000) },
  fill && { minHeight: 0 },
]}>
        {breadcrumb ? <Text style={styles.crumbs}>{breadcrumb.join('  ›  ')}</Text> : null}
        {(title || titleNode) && variant !== 'none' ? (
          <View style={styles.wideHead}>
            {back || onBack ? (
              <Pressable onPress={handleBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} style={styles.wideBack}>
                <Ionicons name="arrow-back" size={22} color={colors.text} />
              </Pressable>
            ) : null}
            <View style={{ flex: 1 }}>
              {titleNode ? <View accessibilityRole="header" accessibilityLabel={title} style={{ alignSelf: 'flex-start' }}>{titleNode}</View>
                : <Text style={styles.wideTitle} accessibilityRole="header">{title}</Text>}
              {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            </View>
            {headerRight}
          </View>
        ) : null}
        {children}
        {footer ? <View style={{ marginTop: space.xl }}>{footer}</View> : null}
      </View>
    );
    const body = (
      <View style={[
  styles.wideRow,
  centerContent && { justifyContent: 'center' },
  fill && { flex: 1, minHeight: 0, alignItems: 'stretch' },
]}>
        {sidebar ? <View style={styles.sidebar}>{sidebar}</View> : null}
        {main}
        {aside ? <View style={[styles.aside, asideWidth ? { width: asideWidth } : null]}>{aside}</View> : null}
      </View>
    );
    if (!scroll) return <View style={{ flex: 1, backgroundColor: bg, padding: padded ? gutter : 0 }}>{body}</View>;
    return (
      <ScrollView ref={scrollRef} style={{ flex: 1, backgroundColor: bg }} contentContainerStyle={{ padding: padded ? gutter : 0, paddingBottom: 48 }} refreshControl={refresh} keyboardShouldPersistTaps="handled">
        {body}
      </ScrollView>
    );
  }

  const showBar = variant !== 'none' && (back || onBack || variant === 'center' || headerRight);
  const content = (
    <>
      {variant === 'large' && (title || titleNode) ? (
        <View style={{ marginBottom: space.lg }}>
          {titleNode ? <View accessibilityRole="header" accessibilityLabel={title} style={{ alignSelf: 'flex-start' }}>{titleNode}</View>
            : <Text style={styles.largeTitle} accessibilityRole="header">{title}</Text>}
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
      ) : null}
      {children}
      {aside && asideOnMobile ? <View style={{ marginTop: space.xl }}>{aside}</View> : null}
    </>
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: bg }} edges={['top', 'left', 'right']}>
      {showBar ? (
        <View style={[styles.bar, variant === 'large' && { minHeight: 44 }]}>
          {back || onBack ? (
            <Pressable onPress={handleBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} style={styles.barBtn}>
              <Ionicons name="arrow-back" size={24} color={colors.text} />
            </Pressable>
          ) : <View style={{ width: 8 }} />}
          {variant === 'center' ? (
            <View style={{ flex: 1, alignItems: 'center' }}>
              {titleNode ? <View accessibilityRole="header" accessibilityLabel={title}>{titleNode}</View>
                : <Text style={styles.centerTitle} numberOfLines={1} accessibilityRole="header">{title}</Text>}
              {subtitle ? <Text style={[styles.subtitle, { marginTop: 0, fontSize: 12 }]} numberOfLines={1}>{subtitle}</Text> : null}
            </View>
          ) : <View style={{ flex: 1 }} />}
          <View style={{ minWidth: 44, alignItems: 'flex-end', flexDirection: 'row', justifyContent: 'flex-end' }}>{headerRight}</View>
        </View>
      ) : null}
      <KeyboardAvoidingView
  style={{ flex: 1 }}
  behavior={
    Platform.OS === 'ios'
      ? 'padding'
      : Platform.OS === 'android'
        ? 'height'
        : undefined
  }
>
        {scroll ? (
          <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={{ padding: padded ? gutter : 0, paddingTop: showBar ? (variant === 'large' ? 0 : 4) : padded ? gutter : 0, paddingBottom: tab ? 120 : 32, flexGrow: 1 }} refreshControl={refresh} keyboardShouldPersistTaps="handled">
            {content}
          </ScrollView>
        ) : (
          <View style={{ flex: 1, padding: padded ? gutter : 0, paddingTop: showBar ? (variant === 'large' ? 0 : 4) : padded ? gutter : 0 }}>{content}</View>
        )}
        {footer ? <View style={[styles.footer, tab && { paddingBottom: 110 }]}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Sticky-free page section header used inside wide layouts and cards. */
export function PageIntro({ title, subtitle, style }: { title: string; subtitle?: string; style?: any }) {
  return (
    <View style={[{ marginBottom: space.lg }, style]}>
      <Text style={styles.largeTitle}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 8 },
  barBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  centerTitle: { fontFamily: fonts.semibold, fontSize: 17, color: colors.text },
  largeTitle: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 31, color: colors.text },
  subtitle: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.muted, marginTop: 4 },
  footer: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 20, backgroundColor: 'transparent', gap: 10 },
  wideRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 24, width: '100%' as any, maxWidth: 1320, alignSelf: 'center' },
  wideHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: space.xl },
  wideBack: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  wideTitle: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 34, color: colors.text },
  crumbs: { fontFamily: fonts.medium, fontSize: 12, color: colors.faint, marginBottom: 8 },
  sidebar: { width: 300 },
  aside: { width: 320, flexShrink: 1, minWidth: 260, gap: 16 },
});
