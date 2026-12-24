import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { colors, fonts, radius, space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { useAuth } from '../../context/AuthContext';
import { FOOTER_LINKS } from '../../layout/AuthLayout';
import { Button, EmptyState, IconName, Loading, LogoMark, Sheet } from '../../ui';
import { useCareers, useStaff } from '../CareersContext';
import type { HiringPermission, StaffMe } from '../types';
import { NavLink } from './Bits';

/** Width of careers page content on desktop. */
export const CONTENT_MAX = 1180;

type NavItem = { label: string; screen: string; params?: Record<string, unknown>; icon: IconName; match: string[] };

function Brand({ compact }: { compact?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <LogoMark size={compact ? 30 : 34} />
      <View>
        <Text style={styles.brand}>Sambandh Setu</Text>
        <Text style={styles.brandSub}>Careers</Text>
      </View>
    </View>
  );
}

/**
 * Frame for public and candidate careers pages: careers header (Jobs, How we hire, Your applications or
 * Sign in, Hiring console for staff, a link back to Sambandh) and footer. `scroll={false}` hands
 * scrolling to the page (the jobs split view scrolls each column on its own).
 */
export function CareersLayout({ children, scroll = true, active, maxWidth = CONTENT_MAX, footer = true, padded = true }: {
  children: React.ReactNode; scroll?: boolean; active?: 'home' | 'jobs' | 'how' | 'me' | 'auth'; maxWidth?: number; footer?: boolean; padded?: boolean;
}) {
  const nav = useNavigation<any>();
  const { wide, gutter } = useLayout();
  const { account } = useCareers();
  const { user } = useAuth();
  const { staff } = useCareers();
  const [menu, setMenu] = useState(false);

  const links: NavItem[] = [
    { label: 'Jobs', screen: 'CareersJobs', icon: 'briefcase-outline', match: ['jobs'] },
    { label: 'How we hire', screen: 'CareersHome', params: { section: 'how' }, icon: 'people-outline', match: ['how'] },
    account
      ? { label: 'Your applications', screen: 'CareersDashboard', icon: 'document-text-outline', match: ['me'] }
      : { label: 'Sign in', screen: 'CareersSignIn', icon: 'log-in-outline', match: ['auth'] },
    ...(staff ? [{ label: 'Hiring console', screen: 'ConsoleHome', icon: 'shield-half-outline' as IconName, match: [] }] : []),
  ];
  const sambandh = user ? { label: 'Back to Sambandh', screen: 'Main' } : { label: 'Sambandh Setu', screen: 'Landing' };

  const header = (
    <View style={[styles.header, { paddingHorizontal: gutter }]} role="banner">
      <View style={[styles.headerInner, { maxWidth }]}>
        <Pressable onPress={() => nav.navigate('CareersHome')} accessibilityRole="link" accessibilityLabel="Sambandh Setu Careers home"><Brand compact={!wide} /></Pressable>
        {wide ? (
          <View style={styles.links} role="navigation" accessibilityLabel="Careers">
            {links.map((l) => {
              const on = !!active && l.match.includes(active);
              return (
                <NavLink key={l.label} screen={l.screen} params={l.params} accessibilityLabel={l.label}
                  style={[styles.link, on && styles.linkOn]}>
                  <Text style={[styles.linkText, on && { color: colors.primaryText, fontFamily: fonts.semibold }]}>{l.label}</Text>
                </NavLink>
              );
            })}
            <View style={styles.sep} />
            <NavLink screen={sambandh.screen} style={styles.link}><Text style={[styles.linkText, { color: colors.muted }]}>{sambandh.label}</Text></NavLink>
          </View>
        ) : (
          <Pressable onPress={() => setMenu(true)} accessibilityRole="button" accessibilityLabel="Open the careers menu" style={styles.menuBtn}>
            <Ionicons name="menu" size={24} color={colors.text} />
          </Pressable>
        )}
      </View>
      <Sheet visible={menu} onClose={() => setMenu(false)} title="Careers">
        <View style={{ gap: 4, paddingBottom: space.lg }}>
          {[...links, { ...sambandh, icon: 'heart-outline' as IconName, match: [] }].map((l) => (
            <Pressable key={l.label} onPress={() => { setMenu(false); nav.navigate(l.screen, (l as NavItem).params); }} accessibilityRole="link"
              style={({ pressed }: any) => [styles.menuItem, pressed && { backgroundColor: colors.primarySoft }]}>
              <Ionicons name={(l as NavItem).icon} size={20} color={colors.primary} />
              <Text style={styles.menuText}>{l.label}</Text>
            </Pressable>
          ))}
        </View>
      </Sheet>
    </View>
  );

  const body = (
    <View style={{ flex: scroll ? undefined : 1, width: '100%', maxWidth, alignSelf: 'center', paddingHorizontal: padded ? gutter : 0, paddingTop: padded ? (wide ? space.xl : space.lg) : 0, minHeight: 0 }}>
      {children}
    </View>
  );

  const content = scroll ? (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
      {body}
      {footer ? <CareersFooter /> : null}
    </ScrollView>
  ) : body;

  const Wrap: any = Platform.OS === 'web' ? View : SafeAreaView;
  return (
    <Wrap style={{ flex: 1, backgroundColor: colors.bg }} {...(Platform.OS === 'web' ? {} : { edges: ['top', 'left', 'right'] })}>
      {header}
      {content}
    </Wrap>
  );
}

export function CareersFooter() {
  const { gutter, wide } = useLayout();
  return (
    <View style={[styles.footer, { paddingHorizontal: gutter }]} role="contentinfo">
      <View style={{ width: '100%', maxWidth: CONTENT_MAX, alignSelf: 'center', gap: space.lg }}>
        <View style={{ flexDirection: wide ? 'row' : 'column', gap: space.xl }}>
          <View style={{ flex: 1, gap: 8 }}>
            <Brand compact />
            <Text style={styles.footNote}>Your careers account is separate from any Sambandh dating account. Applying for a job never creates or changes a dating profile.</Text>
          </View>
          <View style={{ flex: 1, gap: 10 }} role="navigation" accessibilityLabel="Careers links">
            <Text style={styles.footHead}>Careers</Text>
            <NavLink screen="CareersJobs" style={styles.footLink}><Text style={styles.footLinkText}>Open roles</Text></NavLink>
            <NavLink screen="CareersHome" params={{ section: 'how' }} style={styles.footLink}><Text style={styles.footLinkText}>How we hire</Text></NavLink>
            <NavLink screen="CareersPrivacy" style={styles.footLink}><Text style={styles.footLinkText}>Candidate privacy notice</Text></NavLink>
            <NavLink screen="CareersHome" params={{ section: 'report' }} style={styles.footLink}><Text style={styles.footLinkText}>Report a suspicious listing</Text></NavLink>
          </View>
          <View style={{ flex: 1, gap: 10 }} role="navigation" accessibilityLabel="Policies">
            <Text style={styles.footHead}>Sambandh Setu</Text>
            {FOOTER_LINKS.filter((l) => ['about', 'privacy-policy', 'terms', 'support'].includes(l.slug)).map((l) => (
              <NavLink key={l.slug} screen="Info" params={{ slug: l.slug }} style={styles.footLink} accessibilityLabel={l.label}>
                <Text style={styles.footLinkText}>{l.label}</Text>
              </NavLink>
            ))}
          </View>
        </View>
        <Text style={styles.footNote}>© {new Date().getFullYear()} Sambandh Setu. We never ask applicants to pay for anything, and we never ask for ID documents or bank details in an application.</Text>
      </View>
    </View>
  );
}

// ---------------- Hiring console ----------------

export type ConsoleSection = { key: string; label: string; screen: string; icon: IconName; perms: HiringPermission[] | 'any' };

export const CONSOLE_SECTIONS: ConsoleSection[] = [
  { key: 'home', label: 'Dashboard', screen: 'ConsoleHome', icon: 'grid-outline', perms: 'any' },
  { key: 'roles', label: 'Roles', screen: 'ConsoleRoles', icon: 'briefcase-outline', perms: ['roles.view'] },
  { key: 'applications', label: 'Applications', screen: 'ConsoleApplications', icon: 'people-outline', perms: ['applications.view'] },
  { key: 'interviews', label: 'Interviews', screen: 'ConsoleInterviews', icon: 'calendar-outline', perms: 'any' },
  { key: 'imports', label: 'Imports', screen: 'ConsoleImports', icon: 'cloud-upload-outline', perms: ['roles.bulk'] },
  { key: 'team', label: 'Team', screen: 'ConsoleTeam', icon: 'person-add-outline', perms: ['team.manage'] },
  { key: 'partners', label: 'Partners', screen: 'ConsolePartners', icon: 'business-outline', perms: ['partners.manage'] },
  { key: 'reports', label: 'Listing reports', screen: 'ConsoleReports', icon: 'flag-outline', perms: ['listings.moderate'] },
  { key: 'privacy', label: 'Privacy', screen: 'ConsolePrivacy', icon: 'lock-closed-outline', perms: ['privacy.manage'] },
  { key: 'audit', label: 'Audit log', screen: 'ConsoleAudit', icon: 'document-text-outline', perms: ['audit.view'] },
  { key: 'settings', label: 'Settings', screen: 'ConsoleSettings', icon: 'settings-outline', perms: ['settings.manage', 'templates.manage'] },
];

export const sectionsFor = (staff: StaffMe | null | undefined) =>
  !staff ? [] : CONSOLE_SECTIONS.filter((s) => s.perms === 'any' || s.perms.some((p) => staff.permissions.includes(p)));

/**
 * Frame for every hiring console screen. Loads the staff identity; people who are not on a hiring team
 * see how access works instead of the page. `children` may be a function that receives the identity.
 */
export function ConsoleLayout({ section, title, subtitle, actions, children, scroll = true, back }: {
  section: string; title: string; subtitle?: string; actions?: React.ReactNode; scroll?: boolean;
  /** Screen to open from the back arrow, e.g. 'ConsoleRoles' on a role page. */
  back?: { screen: string; params?: Record<string, unknown>; label?: string };
  children: React.ReactNode | ((staff: StaffMe) => React.ReactNode);
}) {
  const nav = useNavigation<any>();
  const { wide, gutter } = useLayout();
  const { staff, loading } = useStaff();
  const [picker, setPicker] = useState(false);
  const sections = sectionsFor(staff);

  if (loading) return <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}><Loading label="Opening the hiring console" /></View>;
  if (!staff) return <NotStaff />;

  const current = CONSOLE_SECTIONS.find((s) => s.key === section);
  const open = (s: ConsoleSection) => { setPicker(false); nav.navigate(s.screen); };

  const head = (
    <View style={{ gap: 4, marginBottom: space.lg }}>
      {back ? (
        <Pressable onPress={() => (nav.canGoBack() ? nav.goBack() : nav.navigate(back.screen, back.params))} accessibilityRole="link" accessibilityLabel={back.label || 'Back'} style={styles.back}>
          <Ionicons name="arrow-back" size={16} color={colors.primaryText} />
          <Text style={styles.backText}>{back.label || 'Back'}</Text>
        </Pressable>
      ) : null}
      <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'stretch', gap: space.md }}>
        <View style={{ flex: wide ? 1 : undefined, minWidth: 0 }}>
          <Text style={styles.title} accessibilityRole="header">{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {actions ? <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>{actions}</View> : null}
      </View>
    </View>
  );
  const page = typeof children === 'function' ? (children as (s: StaffMe) => React.ReactNode)(staff) : children;
  const main = scroll ? (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: gutter, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      {head}{page}
    </ScrollView>
  ) : (
    <View style={{ flex: 1, padding: gutter, minHeight: 0 }}>{head}{page}</View>
  );

  const who = (
    <View style={styles.who}>
      <Text style={styles.whoName} numberOfLines={1}>{staff.actor.name}</Text>
      <Text style={styles.whoRole} numberOfLines={1}>{staff.actor.roleName}{staff.actor.platformAdmin ? ' · platform admin' : ''}</Text>
    </View>
  );

  const Wrap: any = Platform.OS === 'web' ? View : SafeAreaView;
  if (wide) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg }}>
        <View style={styles.side} role="navigation" accessibilityLabel="Hiring console">
          <Pressable onPress={() => nav.navigate('CareersHome')} accessibilityRole="link" accessibilityLabel="Sambandh Setu Careers" style={{ marginBottom: space.lg }}><Brand compact /></Pressable>
          <Text style={styles.sideHead}>Hiring console</Text>
          {sections.map((s) => {
            const on = s.key === section;
            return (
              <NavLink key={s.key} screen={s.screen} accessibilityLabel={s.label} style={[styles.sideItem, on && styles.sideOn]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Ionicons name={s.icon} size={19} color={on ? '#fff' : colors.textSoft} />
                  <Text style={[styles.sideText, on && { color: '#fff' }]}>{s.label}</Text>
                </View>
              </NavLink>
            );
          })}
          <View style={{ flex: 1 }} />
          {who}
          <NavLink screen="CareersHome" style={styles.sideFoot}><Text style={styles.sideFootText}>Public careers site</Text></NavLink>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>{main}</View>
      </View>
    );
  }
  return (
    <Wrap style={{ flex: 1, backgroundColor: colors.bg }} {...(Platform.OS === 'web' ? {} : { edges: ['top', 'left', 'right'] })}>
      <View style={[styles.mobileBar, { paddingHorizontal: gutter }]}>
        <Pressable onPress={() => setPicker(true)} accessibilityRole="button" accessibilityLabel={`Console section: ${current?.label || title}. Change section`} style={styles.picker}>
          <Ionicons name={current?.icon || 'grid-outline'} size={18} color={colors.primary} />
          <Text style={styles.pickerText} numberOfLines={1}>{current?.label || 'Hiring console'}</Text>
          <Ionicons name="chevron-down" size={18} color={colors.muted} />
        </Pressable>
        <Pressable onPress={() => nav.navigate('CareersHome')} accessibilityRole="link" accessibilityLabel="Public careers site" style={styles.menuBtn}>
          <Ionicons name="globe-outline" size={22} color={colors.textSoft} />
        </Pressable>
      </View>
      {main}
      <Sheet visible={picker} onClose={() => setPicker(false)} title="Hiring console">
        {who}
        <View style={{ gap: 2, paddingVertical: space.sm }}>
          {sections.map((s) => (
            <Pressable key={s.key} onPress={() => open(s)} accessibilityRole="link" accessibilityState={{ selected: s.key === section }}
              style={({ pressed }: any) => [styles.menuItem, (pressed || s.key === section) && { backgroundColor: colors.primarySoft }]}>
              <Ionicons name={s.icon} size={20} color={colors.primary} />
              <Text style={styles.menuText}>{s.label}</Text>
            </Pressable>
          ))}
        </View>
      </Sheet>
    </Wrap>
  );
}

/** For people who open the console without hiring access. */
export function NotStaff() {
  const nav = useNavigation<any>();
  const { account } = useCareers();
  return (
    <CareersLayout footer={false}>
      <View style={{ maxWidth: 560, alignSelf: 'center', width: '100%', paddingVertical: space.xxl }}>
        <EmptyState icon="shield-half-outline" tint="slate" title="The hiring console is for the hiring team"
          text={account
            ? 'This careers account is not on a hiring team. Hiring access comes from an invitation sent by a hiring administrator: open the invitation link and accept it with the invited email address.'
            : 'Sign in with the careers account that received a hiring team invitation. Platform administrators can also open the console while signed in to their Sambandh account, if their role includes hiring administration.'} />
        <View style={{ gap: space.sm, marginTop: space.lg }}>
          {!account ? <Button title="Sign in to Careers" onPress={() => nav.navigate('CareersSignIn', { next: 'ConsoleHome' })} /> : null}
          <Button title="Go to the careers site" variant="outline" onPress={() => nav.navigate('CareersHome')} />
        </View>
      </View>
    </CareersLayout>
  );
}

const styles = StyleSheet.create({
  brand: { fontFamily: fonts.display, fontSize: 18, lineHeight: 21, color: colors.navy },
  brandSub: { fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 1.4, textTransform: 'uppercase', color: colors.primaryText },
  header: { backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: colors.border, zIndex: 10 },
  headerInner: { width: '100%', alignSelf: 'center', minHeight: 68, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  links: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  link: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: radius.input },
  linkOn: { backgroundColor: colors.primarySoft },
  linkText: { fontFamily: fonts.medium, fontSize: 14.5, color: colors.text },
  sep: { width: 1, height: 24, backgroundColor: colors.border, marginHorizontal: 8 },
  menuBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 12, borderRadius: radius.input },
  menuText: { fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  footer: { marginTop: space.x4, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: space.xxl },
  footHead: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  footLink: { alignSelf: 'flex-start', minHeight: 28, justifyContent: 'center' },
  footLinkText: { fontFamily: fonts.regular, fontSize: 14, color: colors.textSoft },
  footNote: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.muted },
  title: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 32, color: colors.text },
  subtitle: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.muted },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 32 },
  backText: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.primaryText },
  side: { width: 244, backgroundColor: '#FFFFFF', borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: 14, paddingVertical: 18 },
  sideHead: { fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 1, textTransform: 'uppercase', color: colors.muted, marginBottom: 8, paddingHorizontal: 12 },
  sideItem: { paddingHorizontal: 12, paddingVertical: 11, borderRadius: radius.input, marginBottom: 2 },
  sideOn: { backgroundColor: colors.primary },
  sideText: { fontFamily: fonts.medium, fontSize: 14.5, color: colors.text },
  who: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.input, backgroundColor: colors.bg, marginBottom: 8 },
  whoName: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  whoRole: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted },
  sideFoot: { paddingHorizontal: 12, paddingVertical: 6 },
  sideFootText: { fontFamily: fonts.medium, fontSize: 13, color: colors.primaryText },
  mobileBar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 8, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: colors.border },
  picker: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 12, borderRadius: radius.input, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  pickerText: { flex: 1, fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
});
