import React, { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fonts, radius, space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { Chip, IconName, SelectField, TextLink } from '../../ui';
import { Careers, errorMessage } from '../../careers/api';
import { SITE, useDocumentMeta } from '../../careers/meta';
import { BAND_BG, CONTENT_MAX, CareersLayout, ErrorState, NavLink, Panel, Paused, RoleCard, SearchBar, Section, Skeleton, careersStyles, isPaused } from '../../careers/ui';
import { CareersPage, careersOverview, useAnchors, useRemote } from '../../careers/ui/public-kit';
import { departmentSlug } from './Department';

/** What the product does, in the app's own terms (no claims beyond what it does). */
const PRODUCT_AREAS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'compass-outline', title: 'Discovery and connection requests', text: 'Members look for people who share their values, goals and hopes for the future, and express interest. A connection starts when the other person accepts.' },
  { icon: 'chatbubbles-outline', title: 'Private chat', text: 'Members who are connected can message each other in a private conversation.' },
  { icon: 'map-outline', title: 'Setu Journey', text: 'Stages two connected members go through together (connect, understand, reflect and discuss), with reflection questions whose answers stay private unless a member chooses to share them.' },
  { icon: 'people-outline', title: 'Family involvement, with consent', text: 'Members can invite trusted family to see the parts of their profile they choose, and remove that access at any time. Family members cannot message anyone or change anything.' },
  { icon: 'sparkles-outline', title: 'Setu Guide', text: 'An automated guide that answers everyday relationship questions and suggests questions and next steps. Its replies are labelled as suggestions, not facts, and it never decides or sends anything for a member.' },
  { icon: 'shield-checkmark-outline', title: 'Verification', text: 'Members can complete a verification check to show a verified badge. Other members see the badge, not the details behind it.' },
  { icon: 'flag-outline', title: 'Reports and moderation', text: 'Ways for members to report people, messages or suspicious activity and to block anyone, and the moderation tools the team uses to handle reports.' },
  { icon: 'lock-closed-outline', title: 'Privacy and data', text: 'Settings for who can see a profile and which details, and tools to download account data, deactivate an account or delete it.' },
];

const PROCESS: { title: string; text: string }[] = [
  { title: 'Find a role and apply', text: 'Create a careers account and fill in the application. What you type is saved as you go, so you can finish it later.' },
  { title: 'Review', text: 'The recruiter and the hiring manager for the role read your application against what the role needs.' },
  { title: 'Assessment and interviews', text: 'Depending on the role, there may be an assessment and one or more interviews. You can accept an interview time or ask for a different one.' },
  { title: 'Decision', text: 'People on the hiring team make the decision, and you see the outcome in your careers account.' },
];

const width = (cols: number) => ({ width: cols >= 3 ? '32.2%' : cols === 2 ? '48.8%' : '100%' } as const);

function Principle({ icon, title, children }: { icon: IconName; title: string; children: React.ReactNode }) {
  return (
    <View style={styles.principle}>
      <View style={styles.iconDot}><Ionicons name={icon} size={20} color={colors.primaryText} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={careersStyles.h3}>{title}</Text>
        {children}
      </View>
    </View>
  );
}

function MailLink({ email }: { email: string }) {
  return (
    <Text style={careersStyles.link} accessibilityRole="link" onPress={() => { Linking.openURL(`mailto:${email}`).catch(() => {}); }}>{email}</Text>
  );
}

export function CareersHome({ route, navigation }: any) {
  const section: 'how' | undefined = route.params?.section === 'how' ? 'how' : undefined;
  const { wide, tablet, gutter } = useLayout();
  const cols = wide ? 3 : tablet ? 2 : 1;
  const overview = useRemote(() => careersOverview.get(), 'overview');
  const latest = useRemote(() => Careers.searchRoles({ sort: 'newest', pageSize: 6 }), 'latest');
  const { scrollRef, anchor, scrollTo } = useAnchors(`home-${route.key}`);
  const [q, setQ] = useState('');
  const [country, setCountry] = useState('');
  const [remote, setRemote] = useState(false);

  useDocumentMeta({
    title: 'Careers · Sambandh',
    description: 'Join the team that builds and runs Sambandh, a relationship and dating platform for adults looking for meaningful, compatible connections. See open roles and how we hire.',
    canonical: `${SITE}/careers`,
  });

  // /careers?section=how: once the counts above have loaded (they change the layout), scroll there.
  // The parameter is then cleared, so the same link scrolls again next time.
  const settled = !overview.loading && !latest.loading;
  useEffect(() => {
    if (!section || !settled) return undefined;
    const t = setTimeout(() => {
      scrollTo(section);
      navigation.setParams({ section: undefined });
    }, 80);
    return () => clearTimeout(t);
  }, [section, settled]); // eslint-disable-line react-hooks/exhaustive-deps

  const ov = overview.data;
  const families = (ov?.families || []).filter((f) => (f.openRoles || 0) > 0).sort((a, b) => (b.openRoles || 0) - (a.openRoles || 0));
  const roles = latest.data?.items || [];
  const contact = ov?.contactEmail || '';
  const search = () => navigation.navigate('CareersJobs', { q: q.trim() || undefined, country: country || undefined, mode: remote ? 'remote' : undefined });
  const places = [{ value: '', label: 'Anywhere' }, ...(ov?.countries || []).map((c) => ({ value: c.code, label: c.name }))];

  if (isPaused(overview.error) || isPaused(latest.error)) return <CareersLayout active="home"><Paused /></CareersLayout>;

  const hero = (
    <View {...anchor('top')} style={styles.band}>
      <View style={[styles.bandInner, { paddingHorizontal: gutter, paddingTop: wide ? 56 : space.xl, paddingBottom: wide ? 48 : space.xl }]}>
        <View style={{ maxWidth: 900, gap: space.md }}>
          <Text style={styles.eyebrow}>Careers at Sambandh</Text>
          <Text style={[styles.h1, !wide && { fontSize: 32, lineHeight: 40 }]} accessibilityRole="header">Join the team behind Sambandh</Text>
          <Text style={styles.lead}>
            Sambandh is a relationship and dating platform for adults looking for meaningful, compatible connections. This is where people join the team that builds and runs it.
          </Text>
        </View>
        <View style={[styles.searchPanel, wide && { maxWidth: 860 }]} accessibilityLabel="Search open roles">
          <SearchBar value={q} onChangeText={setQ} onSubmit={search} placeholder="Job title, skill or team" label="Keywords" buttonLabel={tablet ? 'Search roles' : 'Search'} />
          <View style={{ flexDirection: tablet ? 'row' : 'column', alignItems: tablet ? 'center' : 'stretch', gap: space.md, marginTop: space.md }}>
            <View style={{ width: tablet ? 280 : '100%', marginBottom: -space.lg }}>
              <SelectField title="Location" value={country} options={places} onChange={setCountry} placeholder="Location" icon="location-outline" />
            </View>
            <View style={{ alignSelf: 'flex-start' }}>
              <Chip label="Remote only" icon="globe-outline" selected={remote} onPress={() => setRemote((v) => !v)} />
            </View>
          </View>
        </View>
        <View style={{ marginTop: space.lg, minHeight: 24 }} accessibilityLiveRegion="polite">
          {overview.loading ? <Skeleton height={16} width={220} /> : ov ? (
            ov.openRoles > 0 ? (
              <TextLink title={`See all ${ov.openRoles} open ${ov.openRoles === 1 ? 'role' : 'roles'}`} arrow onPress={() => navigation.navigate('CareersJobs')} />
            ) : (
              <Text style={careersStyles.body}>There are no open roles right now. When we are hiring, the roles are listed here.</Text>
            )
          ) : null}
        </View>
      </View>
    </View>
  );

  return (
    <CareersPage active="home" scrollRef={scrollRef} hero={hero}>
      {/* Open roles by department (left out while nothing is open: the hero already says so) */}
      {overview.loading || overview.error || families.length ? <View {...anchor('areas')}>
        <Section title="Open roles by department">
          {overview.loading ? (
            <View style={styles.grid}>
              {Array.from({ length: cols }).map((_, i) => <View key={i} style={[styles.card, width(cols)]}><Skeleton height={16} width="70%" /><Skeleton height={13} width="40%" /></View>)}
            </View>
          ) : overview.error ? (
            <Panel><ErrorState message={errorMessage(overview.error)} onRetry={overview.reload} /></Panel>
          ) : families.length ? (
            <View style={styles.grid}>
              {families.map((f) => (
                <Pressable key={f.key} onPress={() => navigation.navigate('CareersDepartment', { key: departmentSlug(f.key) })} accessibilityRole="link"
                  accessibilityLabel={`${f.name}: ${f.openRoles} open ${f.openRoles === 1 ? 'role' : 'roles'}`}
                  style={({ hovered, pressed }: any) => [styles.card, width(cols), (hovered || pressed) && styles.cardHover]}>
                  <Text style={styles.cardTitle}>{f.name}</Text>
                  <Text style={styles.cardCount}>{f.openRoles} open {f.openRoles === 1 ? 'role' : 'roles'}</Text>
                  {f.description ? <Text style={careersStyles.meta} numberOfLines={3}>{f.description}</Text> : null}
                </Pressable>
              ))}
            </View>
          ) : null}
        </Section>
      </View> : null}

      {/* Latest open roles */}
      {roles.length || (latest.loading && (overview.loading || (ov?.openRoles || 0) > 0)) || (latest.error && !overview.error) ? (
        <View {...anchor('latest')}>
          <Section title="Latest open roles"
            action={roles.length ? <TextLink title="All open roles" arrow onPress={() => navigation.navigate('CareersJobs')} /> : undefined}>
            {latest.loading ? (
              <View style={styles.grid}>
                {Array.from({ length: Math.min(cols, 2) }).map((_, i) => <View key={i} style={[styles.card, width(Math.min(cols, 2))]}><Skeleton height={18} width="65%" /><Skeleton height={13} width="45%" /><Skeleton height={13} width="55%" /></View>)}
              </View>
            ) : latest.error ? (
              <Panel><ErrorState message={errorMessage(latest.error)} onRetry={latest.reload} /></Panel>
            ) : (
              <View style={styles.grid}>
                {roles.map((r) => (
                  <View key={r.slug} style={width(Math.min(cols, 2))}>
                    <RoleCard role={r} onPress={() => navigation.navigate('CareersRole', { slug: r.slug })} />
                  </View>
                ))}
              </View>
            )}
          </Section>
        </View>
      ) : null}

      {/* Job alerts and the talent community */}
      <View {...anchor('stay')}>
        <Section title="Hear about new roles">
          <View style={styles.grid}>
            <View style={[styles.area, width(Math.min(cols, 2))]}>
              <View style={styles.iconDot}><Ionicons name="notifications-outline" size={20} color={colors.primaryText} /></View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={careersStyles.h3}>Job alerts</Text>
                <Text style={careersStyles.body}>Search the open roles, then save the search. Roles published after that are listed in your careers account.</Text>
                <NavLink screen="CareersJobs" style={{ alignSelf: 'flex-start', marginTop: space.xs }}><Text style={careersStyles.link}>Search open roles</Text></NavLink>
              </View>
            </View>
            <View style={[styles.area, width(Math.min(cols, 2))]}>
              <View style={styles.iconDot}><Ionicons name="people-circle-outline" size={20} color={colors.primaryText} /></View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={careersStyles.h3}>Talent community</Text>
                <Text style={careersStyles.body}>Not seeing the right role? Tell us the kind of work you would like to do. If a role that fits opens, a recruiter may contact you.</Text>
                <NavLink screen="CareersDashboard" params={{ tab: 'talent' }} style={{ alignSelf: 'flex-start', marginTop: space.xs }}><Text style={careersStyles.link}>Join the talent community</Text></NavLink>
              </View>
            </View>
          </View>
        </Section>
      </View>

      {/* What people work on */}
      <View {...anchor('work')}>
        <Section title="What people here work on" subtitle="The parts of Sambandh the team builds, runs and looks after.">
          <View style={styles.grid}>
            {PRODUCT_AREAS.map((a) => (
              <View key={a.title} style={[styles.area, width(cols === 3 ? 2 : cols)]}>
                <View style={styles.iconDot}><Ionicons name={a.icon} size={20} color={colors.primaryText} /></View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={careersStyles.h3}>{a.title}</Text>
                  <Text style={careersStyles.body}>{a.text}</Text>
                </View>
              </View>
            ))}
          </View>
        </Section>
      </View>

      {/* How we hire */}
      <View {...anchor('how')}>
        <Section title="How we hire">
          <View style={styles.grid}>
            <View style={width(cols === 3 ? 2 : cols)}>
              <Principle icon="clipboard-outline" title="Structured interviews">
                <Text style={careersStyles.body}>Each role has set hiring stages, and interviewers fill in a scorecard against the criteria for that job.</Text>
              </Principle>
            </View>
            <View style={width(cols === 3 ? 2 : cols)}>
              <Principle icon="people-outline" title="People make every decision">
                <Text style={careersStyles.body}>We do not rank or reject applicants automatically. A person on the hiring team makes each decision about an application.</Text>
              </Principle>
            </View>
            <View style={width(cols === 3 ? 2 : cols)}>
              <Principle icon="cash-outline" title="We never ask for payment">
                <Text style={careersStyles.body}>Applying is free. We never ask applicants for money, at any stage.</Text>
              </Principle>
            </View>
            <View style={width(cols === 3 ? 2 : cols)}>
              <Principle icon="card-outline" title="No ID documents or bank details">
                <Text style={careersStyles.body}>We don't ask for ID documents, bank details, health details or a photo in your application.</Text>
              </Principle>
            </View>
            <View style={width(cols === 3 ? 2 : cols)}>
              <Principle icon="accessibility-outline" title="Adjustments on request">
                <Text style={careersStyles.body}>
                  If an adjustment would help you during the process, tell us about it in your application{contact ? ', or email ' : '.'}
                  {contact ? <MailLink email={contact} /> : null}
                  {contact ? '.' : ''}
                </Text>
              </Principle>
            </View>
          </View>
          <NavLink screen="CareersPrivacy" style={{ alignSelf: 'flex-start', marginTop: space.md }}>
            <Text style={careersStyles.link}>Read the candidate privacy notice</Text>
          </NavLink>
        </Section>
      </View>

      {/* The process */}
      <View {...anchor('process')}>
        <Section title="What happens when you apply">
          <View style={{ flexDirection: wide ? 'row' : 'column', gap: space.md }} role="list">
            {PROCESS.map((s, i) => (
              <View key={s.title} style={[styles.step, wide && { flex: 1 }]} role="listitem">
                <View style={styles.stepNum}><Text style={styles.stepNumText}>{i + 1}</Text></View>
                <Text style={[careersStyles.h3, { marginTop: space.sm }]}>{s.title}</Text>
                <Text style={[careersStyles.body, { marginTop: 4 }]}>{s.text}</Text>
              </View>
            ))}
          </View>
          <Text style={[careersStyles.meta, { marginTop: space.md }]}>
            Each role page lists its own steps. In your careers account you can follow your application, read and reply to messages, and withdraw at any time before a final decision. Your careers account is separate from any Sambandh dating account.
          </Text>
        </Section>
      </View>

      {/* Hiring partners */}
      <View {...anchor('partners')}>
        <Section title="Hiring partners">
          <Text style={careersStyles.body}>
            A role can be with a hiring partner we have approved, such as a university or a community organisation. A partner role always names the partner on its listing. If you apply for one, that partner's hiring team can see your application for that role only.
          </Text>
        </Section>
      </View>

    </CareersPage>
  );
}

const styles = StyleSheet.create({
  band: { backgroundColor: BAND_BG, borderBottomWidth: 1, borderBottomColor: '#E3EAF5' },
  bandInner: { width: '100%', maxWidth: CONTENT_MAX, alignSelf: 'center' },
  eyebrow: { fontFamily: fonts.semibold, fontSize: 12.5, letterSpacing: 1, textTransform: 'uppercase', color: colors.primaryText },
  h1: { fontFamily: fonts.bold, fontSize: 46, lineHeight: 54, color: colors.text, letterSpacing: -0.5 },
  lead: { fontFamily: fonts.regular, fontSize: 17, lineHeight: 28, color: colors.textSoft, maxWidth: 640 },
  searchPanel: { marginTop: space.xl, padding: space.lg, backgroundColor: '#FFFFFF', borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  card: { backgroundColor: '#FFFFFF', borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, padding: space.lg, gap: 6 },
  cardHover: { borderColor: colors.primaryLine, backgroundColor: '#FFFFFF' },
  cardTitle: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.text },
  cardCount: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.primaryText },
  area: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start', backgroundColor: '#FFFFFF', borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, padding: space.lg },
  principle: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start', paddingVertical: space.sm },
  iconDot: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  step: { backgroundColor: '#FFFFFF', borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, padding: space.lg },
  stepNum: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { fontFamily: fonts.bold, fontSize: 14, color: '#fff' },
});
