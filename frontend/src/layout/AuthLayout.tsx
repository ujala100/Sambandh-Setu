import React from 'react';
import { ariaCurrent } from '../ui/a11y';
import { Image, Pressable, ScrollView, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Link, StackActions, useNavigation } from '@react-navigation/native';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { colors, fonts, radius, shadow, space } from '../theme';
import { useLayout } from '../hooks/useLayout';
import { useLive } from '../context/LiveContext';
import { articlePathForSlug } from '../content/articles';
import { IconName, LinkPressable, LinkTarget, Logo, LogoMark } from '../ui';
import { FeatherIcon } from '../pen/FeatherIcon';

export const AUTH_APP_PALETTE = {
  background: '#F8F5E9',
  surface: '#FFFDF7',
  text: '#263B31',
  label: '#294237',
  border: '#D8DDD2',
  focusBorder: colors.primary,
  placeholder: '#849188',
  icon: '#668073',
  helper: '#627067',
  heading: '#173F32',
  body: '#5C6E63',
  gradient: { start: '#FBF8EE', middle: colors.bgTint, end: colors.primarySoft },
};

/** Public site header links: each opens a section of the home page. Add entries here. */
export const HEADER_LINKS: { label: string; section: string }[] = [
  { label: 'Home', section: 'top' },
  { label: 'How it works', section: 'how' },
  { label: 'Features', section: 'features' },
  { label: 'Our Approach', section: 'approach' },
  { label: 'About Us', section: 'about' },
];

/** Public site footer links (home page and public help pages): articles in content/articles.ts. Add entries here. */
export const FOOTER_LINKS: { label: string; slug: string }[] = [
  { label: 'About', slug: 'about' },
  { label: 'Community Guidelines', slug: 'community-guidelines' },
  { label: 'Safety', slug: 'safety' },
  { label: 'Verification', slug: 'about-verification' },
  { label: 'Contact support', slug: 'support' },
  { label: 'Privacy Policy', slug: 'privacy-policy' },
  { label: 'Terms of Service', slug: 'terms' },
];

/**
 * Public site header. `active` underlines one link ('Careers' on the careers pages). `actions`
 * replaces the Login and Get started buttons (the careers pages show their own sign-in there).
 * Every item is a real link on the web (<a href>), so it works with a new tab and a plain click
 * still opens the page inside the app.
 */
export function MarketingHeader({ active = 'Home', actions }: { active?: string; actions?: React.ReactNode }) {
  const nav = useNavigation<any>();
  const { width } = useLayout();
  // Pen is listed while the team has it switched on.
  const pen: { label: string; to: LinkTarget }[] = useLive().on('pen') ? [{ label: 'Pen', to: { screen: 'PenHome' } }] : [];
  // Signed-in members have no home page route (the careers pages are open to them): their header
  // leads back to the app instead of to sections of the home page.
  const names: string[] = (nav.getState?.()?.routeNames as string[] | undefined) || [];
  const publicSite = names.length === 0 || names.includes('Landing');
  const careers = { label: 'Careers', to: { screen: 'CareersHome' } };
  const items: { label: string; to: LinkTarget }[] = publicSite ? [
    ...HEADER_LINKS.map(({ label, section }) => ({ label, to: { screen: 'Landing', params: { section } } })),
    ...pen,
    careers,
  ] : [
    ...(names.includes('Main') ? [{ label: 'Back to Sambandh', to: { screen: 'Main' } }] : []),
    ...pen,
    careers,
  ];
  // On the home page the logo scrolls back to the top, like the Home item.
  const home: LinkTarget = publicSite ? { screen: 'Landing', params: { section: 'top' } } : { screen: names.includes('Main') ? 'Main' : 'CareersHome' };
  return (
    <View style={styles.header} role="banner">
      <LinkPressable to={home} accessibilityLabel="Sambandh home"><Logo /></LinkPressable>
      {width >= 1100 ? (
        <View style={styles.links} role="navigation" accessibilityLabel="Site">
          {items.map(({ label, to }) => (
            <LinkPressable key={label} to={to} accessibilityLabel={label} {...ariaCurrent(active === label)}
              style={({ hovered }: any) => [styles.link, active === label && styles.linkOn, hovered && active !== label && styles.linkHover]}>
              {/* Pen is shown by its feather mark, not the word (owner, 24 Dec). */}
              {label === 'Pen' ? <FeatherIcon size={22} color={active === label ? colors.primaryText : colors.textSoft} />
                : <Text style={[styles.linkText, active === label && { color: colors.primaryText, fontFamily: fonts.semibold }]}>{label}</Text>}
            </LinkPressable>
          ))}
        </View>
      ) : <View style={{ flex: 1 }} />}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {actions ?? (
          <>
            <HeaderButtonLink title="Login" to={{ screen: 'Login' }} variant="outline" style={{ minWidth: 110 }} />
            <HeaderButtonLink title="Get started" to={{ screen: 'SignUp' }} arrow style={{ minWidth: 130 }} />
          </>
        )}
      </View>
    </View>
  );
}

/** Login and Get started: they look like the small outline and primary Buttons, and are links. */
function HeaderButtonLink({ title, to, variant = 'primary', arrow, style }: { title: string; to: LinkTarget; variant?: 'primary' | 'outline'; arrow?: boolean; style?: StyleProp<ViewStyle> }) {
  const { wide } = useLayout();
  const outline = variant === 'outline';
  const text = outline ? colors.primary : '#FFFFFF';
  return (
    <LinkPressable to={to} accessibilityLabel={title}
      style={({ hovered, pressed }: any) => [
        styles.headerButton,
        { borderRadius: wide ? radius.input : radius.pill },
        outline ? styles.headerButtonOutline : styles.headerButtonPrimary,
        (hovered || pressed) && (outline ? { backgroundColor: colors.primarySoft } : { backgroundColor: colors.primaryHover }),
        style,
      ]}>
      <Text style={[styles.headerButtonText, { color: text }]} numberOfLines={1}>{title}</Text>
      {arrow ? <Ionicons name="arrow-forward" size={17} color={text} style={{ marginLeft: 8 }} /> : null}
    </LinkPressable>
  );
}

/**
 * Public site footer. Links are real links on the web (href = the article's stable address, e.g.
 * /terms) and open the page in the app.
 */
export function MarketingFooter({ links }: {
  /** Extra links shown first, e.g. the careers pages' own links: { label, href, screen, params }. */
  links?: { label: string; href: string; screen: string; params?: Record<string, unknown> }[];
} = {}) {
  return (
    <View style={styles.footer} role="contentinfo">
      <View style={styles.footerWrap}>
        {/* Both halves may shrink, so on a phone the line and the links wrap instead of running off the page. */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 1, maxWidth: '100%' as any }}>
          <LogoMark size={30} />
          <View style={{ flexShrink: 1, minWidth: 0 }}>
            <Text style={styles.footerBrand}>Sambandh</Text>
            <Text style={styles.footerMuted}>© {new Date().getFullYear()} Sambandh. Find with purpose. Connect with trust.</Text>
          </View>
        </View>
        <View style={styles.footerLinks} role="navigation" accessibilityLabel="Help and policies">
          {(links || []).map(({ label, href, screen, params }) => (
            <Link key={label} href={href} action={StackActions.push(screen, params)} style={styles.footLink}>{label}</Link>
          ))}
          {FOOTER_LINKS.map(({ label, slug }) => (
            <Link key={slug} href={articlePathForSlug(slug) || `/info/${slug}`} action={StackActions.push('Info', { slug })} style={styles.footLink}>{label}</Link>
          ))}
          {links ? null : <Link href="/careers" action={StackActions.push('CareersHome')} style={styles.footLink}>Careers</Link>}
        </View>
      </View>
    </View>
  );
}

type Point = { icon: IconName; title: string; text: string };

/**
 * Sign-in / sign-up / onboarding frame. Desktop: marketing header, illustrated panel with the
 * headline on the left, white form card on the right. Phone: the App screens (no illustration).
 */
export function AuthLayout({ eyebrow, heading, highlight, intro, points, steps, currentStep, children, onBack, mobileTitle, mobileSubtitle, footer, cardMax = 480, mobilePalette, mobileLogo }: {
  eyebrow?: string; heading: string; highlight?: string; intro?: string; points?: Point[]; steps?: { title: string; text: string }[]; currentStep?: number;
  children: React.ReactNode; onBack?: () => void; mobileTitle?: string; mobileSubtitle?: string; footer?: React.ReactNode; cardMax?: number;
  mobilePalette?: {
    background?: string;
    heading?: string;
    body?: string;
    icon?: string;
    gradient?: { start: string; middle: string; end: string };
  };
  mobileLogo?: boolean;
}) {
  const { wide } = useLayout();
  if (!wide) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: mobilePalette?.background || colors.bgTint }} edges={['top', 'left', 'right', 'bottom']}>
        {mobilePalette?.gradient ? (
          <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="authMobileBackgroundGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                <Stop offset="0%" stopColor={mobilePalette.gradient.start} />
                <Stop offset="55%" stopColor={mobilePalette.gradient.middle} />
                <Stop offset="100%" stopColor={mobilePalette.gradient.end} />
              </LinearGradient>
              <RadialGradient id="authMobilePinkGlow" cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor={colors.primary} stopOpacity="0.22" />
                <Stop offset="100%" stopColor={colors.primary} stopOpacity="0" />
              </RadialGradient>
              <RadialGradient id="authMobileGreenGlow" cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor="#4C8A70" stopOpacity="0.18" />
                <Stop offset="100%" stopColor="#4C8A70" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#authMobileBackgroundGradient)" />
            <Circle cx="92%" cy="14%" r="190" fill="url(#authMobilePinkGlow)" />
            <Circle cx="8%" cy="86%" r="190" fill="url(#authMobileGreenGlow)" />
          </Svg>
        ) : null}
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: space.lg, minHeight: 44, position: 'relative' }}>
            {onBack ? (
              <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} style={{ position: 'absolute', left: 0, top: 0, width: 44, height: 44, justifyContent: 'center' }}>
                <Ionicons name="arrow-back" size={24} color={mobilePalette?.icon || colors.text} />
              </Pressable>
            ) : null}
            {mobileLogo ? (
              <View style={styles.mobileBranding}>
                <Image source={require('../../assets/brand-logo.png')} style={styles.mobileBrandingLogo} resizeMode="contain" accessibilityLabel="Sambandh logo" />
                <Text style={styles.mobileBrandingName}>Sambandh</Text>
              </View>
            ) : !onBack ? <Logo tagline={false} serif size={32} /> : null}
          </View>
          {mobileTitle !== '' ? (
            <View style={{ marginBottom: space.xl }}>
              <Text style={[styles.mTitle, mobilePalette?.heading && { color: mobilePalette.heading }]} accessibilityRole="header">{mobileTitle || `${heading}${highlight ? ` ${highlight}` : ''}`}</Text>
              {mobileSubtitle || intro ? <Text style={[styles.mSub, mobilePalette?.body && { color: mobilePalette.body }]}>{mobileSubtitle || intro}</Text> : null}
            </View>
          ) : null}
          {children}
          {footer}
        </ScrollView>
      </SafeAreaView>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: '#EEF3FB' }}>
      <MarketingHeader />
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View style={styles.split}>
          <View style={styles.panel}>
            <View style={styles.sky} />
            <Image source={require('../../assets/illustrations/auth-scene.jpg')} style={styles.scene} resizeMode="cover" accessibilityIgnoresInvertColors />
            <View style={styles.panelText}>
              {onBack ? (
                <Pressable onPress={onBack} style={styles.backPill} accessibilityRole="button" accessibilityLabel="Back">
                  <Ionicons name="arrow-back" size={15} color={colors.primary} /><Text style={styles.backText}>Back</Text>
                </Pressable>
              ) : null}
              {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
              <Text style={styles.heading} accessibilityRole="header">
                {heading}{highlight ? <Text style={styles.highlight}>{`\n${highlight}`}</Text> : null}
              </Text>
              {intro ? <Text style={styles.intro}>{intro}</Text> : null}
              {points ? (
                <View style={{ gap: 18, marginTop: 28 }}>
                  {points.map((p) => (
                    <View key={p.title} style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
                      <View style={styles.pointIcon}><Ionicons name={p.icon} size={20} color={colors.primary} /></View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.pointTitle}>{p.title}</Text>
                        <Text style={styles.pointText}>{p.text}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              ) : null}
              {steps ? (
                <View style={{ gap: 14, marginTop: 28 }}>
                  {steps.map((s, i) => {
                    const on = i + 1 === currentStep;
                    const done = currentStep !== undefined && i + 1 < currentStep;
                    return (
                      <View key={s.title} style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
                        <View style={[styles.stepNum, on && { backgroundColor: colors.primary, borderColor: colors.primary }, done && { borderColor: colors.primary }]}>
                          {done ? <Ionicons name="checkmark" size={16} color={colors.primary} /> : <Text style={[styles.stepNumText, on && { color: '#fff' }]}>{i + 1}</Text>}
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.pointTitle, on && { color: colors.primary }]}>{s.title}</Text>
                          <Text style={styles.pointText}>{s.text}</Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : null}
            </View>
          </View>
          <View style={styles.formSide}>
            <View style={[styles.card, { maxWidth: cardMax }]}>{children}</View>
            {footer}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { height: 76, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 36, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: colors.border, gap: 24 },
  links: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 8 },
  link: { paddingHorizontal: 12, minHeight: 44, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  linkOn: { borderBottomColor: colors.primary },
  linkHover: { borderBottomColor: colors.primaryLine },
  linkText: { fontFamily: fonts.medium, fontSize: 15, color: colors.textSoft },
  // The same box as Button size "sm" (ui/Button.tsx).
  headerButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 14 },
  headerButtonOutline: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.primary },
  headerButtonPrimary: { backgroundColor: colors.primary },
  headerButtonText: { fontFamily: fonts.semibold, fontSize: 13 },
  footer: { borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: 28, backgroundColor: '#fff' },
  footerWrap: { width: '100%' as any, maxWidth: 1200, alignSelf: 'center', paddingHorizontal: 32, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 20 },
  footerBrand: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  footerMuted: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.muted },
  footerLinks: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 24, rowGap: 8, flexShrink: 1, maxWidth: '100%' as any },
  footLink: { fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 28, color: colors.textSoft, textDecorationLine: 'underline', textDecorationColor: colors.border },
  split: { flex: 1, flexDirection: 'row', minHeight: 720 },
  panel: { flex: 1.15, overflow: 'hidden', backgroundColor: '#DCE9F8' },
  sky: { ...StyleSheet.absoluteFill, backgroundColor: '#E4EEFA' },
  scene: { position: 'absolute', left: 0, right: 0, bottom: 0, width: '100%' as any, aspectRatio: 1.4 },
  panelText: { padding: 48, paddingTop: 56, maxWidth: 640 },
  backPill: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: '#fff', borderRadius: radius.pill, paddingHorizontal: 14, height: 34, marginBottom: 24, borderWidth: 1, borderColor: colors.primaryLine },
  backText: { fontFamily: fonts.medium, fontSize: 13, color: colors.primary },
  eyebrow: { fontFamily: fonts.semibold, fontSize: 12.5, letterSpacing: 0.8, color: colors.textSoft, marginBottom: 12 },
  heading: { fontFamily: fonts.bold, fontSize: 46, lineHeight: 54, color: colors.text, letterSpacing: -0.5 },
  highlight: { color: colors.primary, textDecorationLine: 'underline', textDecorationColor: '#9DBBEA' },
  intro: { fontFamily: fonts.regular, fontSize: 17, lineHeight: 27, color: colors.textSoft, marginTop: 18, maxWidth: 540 },
  pointIcon: { width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(255,255,255,0.85)', alignItems: 'center', justifyContent: 'center' },
  pointTitle: { fontFamily: fonts.semibold, fontSize: 15.5, color: colors.text },
  pointText: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.textSoft, marginTop: 1 },
  stepNum: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.9)', borderWidth: 1.5, borderColor: '#D6E2F3', alignItems: 'center', justifyContent: 'center' },
  stepNumText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  formSide: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
  card: { width: '100%' as any, backgroundColor: '#fff', borderRadius: 18, padding: 34, ...shadow.elevated },
  mobileBranding: { alignItems: 'center', justifyContent: 'center' },
  mobileBrandingLogo: { width: 34, height: 34 },
  mobileBrandingName: { fontFamily: fonts.display, fontSize: 12, color: '#173F32' },
  mTitle: { fontFamily: fonts.display, fontSize: 28, lineHeight: 36, color: colors.navy },
  mSub: { fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 22, color: colors.muted, marginTop: 8 },
});
