import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { PersonPen, PersonProfile, assetUrl } from '../api';
import { useLive } from '../context/LiveContext';
import { FeatherIcon } from '../pen/FeatherIcon';
import { serif } from '../pen/Markdown';
import { colors, fonts, radius, space } from '../theme';
import { useLayout } from '../hooks/useLayout';
import { Button, Card, EmptyState, InfoNote, KeyValue, Tag, UnderlineTabs } from '../ui';
import { LIFESTYLE, LIFESTYLE_ORDER } from '../content/forms';
import { intentLabel } from '../content/forms';
import { activityRefsSentence, freeThisWeekLine } from '../content/matching';
import { summarise } from './SchemaForm';
import { cmToFeet, formatDate, nameAge } from '../utils/format';
import { ActivityLines, Reasons, VerifiedTick } from './People';

/** "Looking for", as the server shows it to this viewer: empty when they may not see it (Casual). */
const lookingForOf = (p: PersonProfile) => (p.lookingForLabel !== undefined ? p.lookingForLabel : intentLabel(p.intent));
const capitalise = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

/** "Activities" and "Free this week" rows, while activities are on and the member has them. */
function activityRows(p: PersonProfile, on: boolean): [string, string][] {
  if (!on) return [];
  return [
    ...(p.activities?.length ? [['Activities', capitalise(activityRefsSentence(p.activities))] as [string, string]] : []),
    ...(p.freeThisWeek ? [['Free this week', capitalise(freeThisWeekLine(p.freeThisWeek))] as [string, string]] : []),
  ];
}

export type ProfileTab = 'overview' | 'about' | 'lifestyle' | 'family' | 'pen';

/** Body of another member's profile (tabs from "view profile overview/about/lifestyle/family"). */
export function ProfileDetail({ p, tab: initial = 'overview', compact, headerRight }: { p: PersonProfile; tab?: ProfileTab; compact?: boolean; headerRight?: React.ReactNode }) {
  // The Pen tab exists only when this member connected Pen with dating (and Pen is on).
  const pen = useLive().on('pen') ? p.pen || null : null;
  const [tab, setTab] = useState<ProfileTab>(initial === 'pen' && !pen ? 'overview' : initial);
  const pronoun = p.relation === 'connected' ? p.name : p.name;
  const options: { key: ProfileTab; label: string }[] = [{ key: 'overview', label: 'Overview' }, { key: 'about', label: 'About' }, { key: 'lifestyle', label: 'Lifestyle' }, { key: 'family', label: 'Family' }];
  if (pen) options.push({ key: 'pen', label: 'Pen' });
  return (
    <View>
      <UnderlineTabs value={tab} onChange={setTab} options={options} style={{ marginBottom: space.lg }} />
      {tab === 'overview' ? <Overview p={p} compact={compact} headerRight={headerRight} pen={pen} /> : null}
      {tab === 'about' ? <About p={p} who={pronoun} /> : null}
      {tab === 'lifestyle' ? <Lifestyle p={p} /> : null}
      {tab === 'family' ? <FamilyTab p={p} /> : null}
      {tab === 'pen' && pen ? <PenTab pen={pen} name={p.name} /> : null}
    </View>
  );
}

/**
 * Another member's Friends profile (3.8): one page with no tabs. Only what Friends shows (first name,
 * age, city, photo, languages, About me for friends, interests, values, activities and Free this
 * week), never the dating profile, Pen or the work email mark.
 */
export function FriendsProfileDetail({ p, compact, headerRight }: { p: PersonProfile; compact?: boolean; headerRight?: React.ReactNode }) {
  const rows: [string, string][] = [
    ['Age', p.age ? `${p.age} years` : ''],
    ['City', p.location || ''],
    ['Languages', (p.languages || []).join(', ')],
    ...activityRows(p, useLive().on('activities')),
  ];
  return (
    <View>
      {p.photoUrl ? <Image source={{ uri: assetUrl(p.photoUrl) }} style={[styles.photo, compact && { height: 240 }]} resizeMode="cover" accessibilityLabel={`${p.name}'s photo`} /> : (
        <View style={[styles.photo, styles.noPhoto, compact && { height: 180 }]}><Text style={styles.initial}>{p.name.slice(0, 1)}</Text><Text style={styles.muted}>Photo not shared</Text></View>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: space.lg }}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={styles.name}>{nameAge(p)}</Text>
            {p.verified ? <VerifiedTick size={18} /> : null}
            {p.online ? <View style={styles.online}><Text style={styles.onlineText}>Online</Text></View> : null}
          </View>
          {p.location ? <Text style={styles.sub}>{p.location}</Text> : null}
        </View>
        {headerRight}
      </View>
      {p.bio ? (
        <View style={styles.quote}>
          <Text style={styles.quoteMark}>“</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.factLabel}>About me for friends</Text>
            <Text style={styles.quoteText}>{p.bio}</Text>
          </View>
        </View>
      ) : null}
      <Reasons reasons={p.reasons} title={p.relation === 'none' || p.relation === 'closed' ? 'Why this profile appears' : 'What you have in common'} />
      <Card style={{ marginTop: space.lg }}>
        <Text style={[styles.h, { marginBottom: 6 }]}>About</Text>
        {rows.map(([l, v], i) => <KeyValue key={l} label={l} value={v} last={i === rows.length - 1} />)}
      </Card>
      {p.interests?.length ? (
        <Card style={{ marginTop: space.lg }}>
          <Text style={styles.h}>Interests</Text>
          <View style={styles.tags}>{p.interests.map((t) => <Tag key={t} label={t} />)}</View>
        </Card>
      ) : null}
      {p.values?.length ? (
        <Card style={{ marginTop: space.lg }}>
          <Text style={styles.h}>Values</Text>
          <View style={styles.tags}>{p.values.map((t) => <Tag key={t} label={t} />)}</View>
        </Card>
      ) : null}
    </View>
  );
}

function Fact({ icon, label, value, wide }: { icon: any; label: string; value?: string | null; wide?: boolean }) {
  return (
    <View style={[styles.fact, wide && { flexBasis: 124 }]}>
      <View style={styles.factIcon}><Ionicons name={icon} size={16} color={colors.primary} /></View>
      <View style={{ flex: 1 }}>
        <Text style={styles.factValue} numberOfLines={2}>{value || 'Not specified'}</Text>
        <Text style={styles.factLabel}>{label}</Text>
      </View>
    </View>
  );
}

/** Up to three pieces the member chose to feature, each shown only if this reader may read it. */
function FeaturedPen({ pen, title = 'Featured from Pen' }: { pen: PersonPen; title?: string }) {
  const nav = useNavigation<any>();
  if (!pen.featured.length) return null;
  return (
    <View style={styles.pen}>
      <View style={styles.penHead}>
        <FeatherIcon size={17} color={colors.navy} />
        <Text style={styles.penHeadText}>{title}</Text>
      </View>
      {pen.featured.map((f, i) => (
        <Pressable key={f.id} onPress={() => nav.navigate('PenPublication', { slug: f.path.split('/').pop() })} accessibilityRole="link"
          style={({ hovered }: any) => [styles.penItem, i < pen.featured.length - 1 && styles.penRule, hovered && { backgroundColor: colors.bgTint }]}>
          <Text style={styles.penKind}>{f.kindLabel}{f.readingMinutes > 1 ? `  ·  ${f.readingMinutes} min read` : ''}</Text>
          {f.title ? <Text style={styles.penTitle} numberOfLines={2}>{f.title}</Text> : null}
          <Text style={styles.penSummary} numberOfLines={3}>{f.summary}</Text>
        </Pressable>
      ))}
      <Text style={styles.penLink} onPress={() => nav.navigate('PenAuthor', { handle: pen.handle })} accessibilityRole="link">View {pen.displayName}'s Pen</Text>
    </View>
  );
}

function PenTab({ pen, name }: { pen: PersonPen; name: string }) {
  const nav = useNavigation<any>();
  return (
    <View>
      <View style={styles.penHead}>
        <FeatherIcon size={20} color={colors.navy} />
        <View style={{ flex: 1 }}>
          <Text style={styles.penName}>{pen.displayName}</Text>
          <Text style={styles.muted}>@{pen.handle}{pen.publications ? `  ·  ${pen.publications} ${pen.publications === 1 ? 'publication you can read' : 'publications you can read'}` : ''}</Text>
        </View>
      </View>
      <Text style={[styles.body, { marginTop: space.md }]}>{name} writes on Pen as {pen.displayName}. Pen is separate from dating: following or appreciating someone's writing never makes a match or opens a chat.</Text>
      <FeaturedPen pen={pen} title="Featured" />
      <Button title="View Pen" variant="outline" full={false} onPress={() => nav.navigate('PenAuthor', { handle: pen.handle })} style={{ marginTop: space.lg, alignSelf: 'flex-start' }} />
    </View>
  );
}

function Overview({ p, compact, headerRight, pen }: { p: PersonProfile; compact?: boolean; headerRight?: React.ReactNode; pen?: PersonPen | null }) {
  const { wide } = useLayout();
  const lookingFor = lookingForOf(p);
  return (
    <View>
      {p.photoUrl ? <Image source={{ uri: assetUrl(p.photoUrl) }} style={[styles.photo, compact && { height: 240 }]} resizeMode="cover" accessibilityLabel={`${p.name}'s photo`} /> : (
        <View style={[styles.photo, styles.noPhoto, compact && { height: 180 }]}><Text style={styles.initial}>{p.name.slice(0, 1)}</Text><Text style={styles.muted}>{p.relation === 'connected' ? 'No photo shared yet' : 'Photo not shared'}</Text></View>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: space.lg }}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={styles.name}>{nameAge(p)}</Text>
            {p.verified ? <VerifiedTick size={18} /> : null}
            {p.online ? <View style={styles.online}><Text style={styles.onlineText}>Online</Text></View> : null}
          </View>
          <Text style={styles.sub}>{[p.profession, p.location].filter(Boolean).join(' · ')}</Text>
          {p.workEmail ? (
            <View style={styles.checkLine}>
              <Ionicons name="mail-outline" size={14} color={colors.muted} />
              <Text style={styles.checkText}>Work email confirmed</Text>
            </View>
          ) : null}
          <ActivityLines p={p} />
        </View>
        {headerRight}
      </View>
      {/* In a narrow side panel the third tile takes the next line rather than words breaking mid-way. */}
      <View style={[styles.factRow, { flexWrap: 'wrap' }]}>
        <Fact icon="briefcase-outline" label="Profession" value={p.profession} wide={wide} />
        <Fact icon="school-outline" label="Education" value={p.education} wide={wide} />
        <Fact icon="location-outline" label="Location" value={p.location?.split(',')[0]} wide={wide} />
      </View>
      {p.values.length || p.interests.length ? <View style={styles.tags}>{[...p.values, ...p.interests].slice(0, 6).map((t) => <Tag key={t} label={t} />)}</View> : null}
      {p.bio ? <View style={styles.quote}><Text style={styles.quoteMark}>“</Text><Text style={styles.quoteText}>{p.bio}</Text></View> : null}
      <Reasons reasons={p.reasons} title={p.relation === 'none' || p.relation === 'closed' ? 'Why this profile appears' : 'What you have in common'} />
      {pen ? <FeaturedPen pen={pen} /> : null}
      <Card style={{ marginTop: space.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}><Ionicons name="information-circle-outline" size={18} color={colors.primary} /><Text style={styles.h}>At a glance</Text></View>
        <View style={styles.glance}>
          {[
            ['resize-outline', p.heightCm ? `${cmToFeet(p.heightCm)}` : '', 'Height'],
            ['heart-outline', p.maritalStatus, 'Marital Status'],
            ['flower-outline', p.religion ? [p.religion.religion, p.religion.caste].filter(Boolean).join(' · ') : '', 'Religion & Caste'],
            ['location-outline', p.location, 'Location'],
            ['airplane-outline', p.relocation, 'Relocation'],
            ...(lookingFor ? [['compass-outline', lookingFor, 'Looking for']] : []),
          ].map(([icon, v, l]) => (
            <View key={l} style={styles.glanceItem}>
              <Ionicons name={icon as any} size={16} color={colors.muted} />
              <View style={{ flex: 1 }}><Text style={styles.glanceValue}>{v || 'Not specified'}</Text><Text style={styles.factLabel}>{l}</Text></View>
            </View>
          ))}
        </View>
      </Card>
    </View>
  );
}

function About({ p, who }: { p: PersonProfile; who: string }) {
  const lookingFor = lookingForOf(p);
  const activities = activityRows(p, useLive().on('activities'));
  const comm = p.communication || {};
  return (
    <View style={{ gap: space.lg }}>
      <Card>
        <Text style={styles.h}>About {who}</Text>
        <Text style={[styles.body, { marginTop: 6 }]}>{p.bio || `${who} hasn't written an introduction yet.`}</Text>
      </Card>
      <Card>
        <Text style={[styles.h, { marginBottom: 6 }]}>Personal Details</Text>
        <KeyValue label="Age" value={p.age ? `${p.age} years` : ''} />
        <KeyValue label="Height" value={p.heightCm ? `${cmToFeet(p.heightCm)} (${p.heightCm} cm)` : ''} />
        <KeyValue label="Location" value={p.location} />
        <KeyValue label="Marital Status" value={p.maritalStatus} />
        <KeyValue label="Languages" value={p.languages.join(', ')} last={!activities.length} />
        {activities.map(([l, v], i) => <KeyValue key={l} label={l} value={v} last={i === activities.length - 1} />)}
      </Card>
      <Card>
        <Text style={[styles.h, { marginBottom: 6 }]}>Education & Career</Text>
        <KeyValue label="Education" value={p.education} />
        <KeyValue label="Profession" value={p.profession} last={!p.careerStage} />
        {p.careerStage ? <KeyValue label="Career stage" value={p.careerStage} last /> : null}
      </Card>
      <Card>
        <Text style={[styles.h, { marginBottom: 6 }]}>Values & Outlook</Text>
        {lookingFor ? <KeyValue label="Looking for" value={lookingFor} /> : null}
        <KeyValue label="Communicates through" value={(comm.channels || []).join(', ')} />
        <KeyValue label="Communication style" value={(comm.styles || []).join(', ')} last />
        {p.values.length ? <View style={styles.tags}>{p.values.map((v) => <Tag key={v} label={v} />)}</View> : null}
      </Card>
      <Text style={styles.muted}>Member since {formatDate(p.memberSince)}</Text>
    </View>
  );
}

function Lifestyle({ p }: { p: PersonProfile }) {
  const sections = LIFESTYLE_ORDER.filter((k) => p.lifestyle?.[k] && Object.keys(p.lifestyle[k]).length);
  if (!sections.length && !p.interests.length) return <EmptyState icon="leaf-outline" title="No lifestyle details yet" text={`${p.name} hasn't added lifestyle details yet.`} />;
  return (
    <View style={{ gap: space.lg }}>
      {p.interests.length ? <Card><Text style={[styles.h, { marginBottom: 10 }]}>Interests</Text><View style={styles.tags}>{p.interests.map((t) => <Tag key={t} label={t} />)}</View></Card> : null}
      {sections.length ? (
        <Card padded={false}>
          {sections.map((k, i) => {
            const def = LIFESTYLE[k];
            const t = colors.tint[def.tint as keyof typeof colors.tint];
            return (
              <View key={k} style={[styles.lsRow, i > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
                <View style={[styles.factIcon, { backgroundColor: t.bg }]}><Ionicons name={def.icon as any} size={16} color={t.fg} /></View>
                <View style={{ flex: 1 }}><Text style={styles.lsTitle}>{def.title}</Text><Text style={styles.muted}>{summarise(p.lifestyle[k]) || 'Not specified'}</Text></View>
              </View>
            );
          })}
        </Card>
      ) : null}
    </View>
  );
}

function FamilyTab({ p }: { p: PersonProfile }) {
  if (!p.familyShared || !p.family) {
    return <InfoNote icon="lock-closed" title="Family details are private" text={`${p.name} has chosen not to share family details yet. You can ask about family when you feel comfortable.`} />;
  }
  const f = p.family;
  return (
    <View style={{ gap: space.lg }}>
      <Card>
        <Text style={[styles.h, { marginBottom: 6 }]}>Family Background</Text>
        <KeyValue label="Father" value={f.father} />
        <KeyValue label="Mother" value={f.mother} />
        <KeyValue label="Family Type" value={f.familyType} />
        <KeyValue label="Siblings" value={f.siblings} />
        <KeyValue label="Family Location" value={f.location} />
        <KeyValue label="Family Values" value={f.values} last />
      </Card>
      {f.note ? <InfoNote icon="home-outline" text={`“${f.note}”`} /> : null}
      {f.involvement ? (
        <Card>
          <Text style={[styles.h, { marginBottom: 6 }]}>Family Involvement Preference</Text>
          <KeyValue label="Preferred stage" value={f.involvement.preferredStage} />
          <KeyValue label="Family meeting" value={f.involvement.meeting} last />
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%' as any, height: 340, borderRadius: radius.lg, backgroundColor: colors.primarySoft },
  noPhoto: { alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: fonts.bold, fontSize: 72, color: colors.primary },
  name: { fontFamily: fonts.bold, fontSize: 22, color: colors.text },
  sub: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.muted, marginTop: 2 },
  checkLine: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  checkText: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted },
  online: { backgroundColor: colors.successSoft, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  onlineText: { fontFamily: fonts.semibold, fontSize: 11, color: colors.success },
  factRow: { flexDirection: 'row', gap: 8, marginTop: space.lg },
  fact: { flex: 1, minWidth: 100, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.bgTint, borderRadius: radius.card, padding: 10 },
  factIcon: { width: 32, height: 32, borderRadius: 9, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  factValue: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.text },
  factLabel: { fontFamily: fonts.regular, fontSize: 11, color: colors.muted },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: space.md },
  quote: { flexDirection: 'row', gap: 6, backgroundColor: colors.bgTint, borderRadius: radius.card, padding: 14, marginTop: space.lg },
  quoteMark: { fontFamily: fonts.bold, fontSize: 26, color: colors.primary, lineHeight: 28 },
  quoteText: { flex: 1, fontFamily: fonts.regular, fontStyle: 'italic', fontSize: 14, lineHeight: 21, color: colors.textSoft },
  h: { fontFamily: fonts.semibold, fontSize: 15.5, color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 22, color: colors.textSoft },
  muted: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted },
  glance: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  glanceItem: { width: '33.3%' as any, minWidth: 110, flexDirection: 'row', gap: 8, paddingRight: 8 },
  glanceValue: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.text },
  lsRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  lsTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  pen: { marginTop: space.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: 18, paddingVertical: 14 },
  penHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  penHeadText: { fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 1.1, textTransform: 'uppercase', color: colors.navy },
  penName: { fontFamily: serif, fontSize: 20, fontWeight: '700', color: colors.navy },
  penItem: { paddingVertical: 12 },
  penRule: { borderBottomWidth: 1, borderBottomColor: colors.border },
  penKind: { fontFamily: fonts.semibold, fontSize: 10.5, letterSpacing: 1, textTransform: 'uppercase', color: colors.muted },
  penTitle: { fontFamily: serif, fontSize: 17, lineHeight: 23, fontWeight: '700', color: colors.navy, marginTop: 4 },
  penSummary: { fontFamily: serif, fontSize: 14.5, lineHeight: 22, color: colors.textSoft, marginTop: 3 },
  penLink: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.primaryText, marginTop: 6 },
});
