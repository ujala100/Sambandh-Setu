import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import * as Clipboard from 'expo-clipboard';
import { colors, fonts, radius, space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { RadioRow, Sheet, TextLink, useToast } from '../../ui';
import { ApiError, Careers, errorMessage } from '../../careers/api';
import { COMPENSATION_MESSAGE, deadlineText, formatDate, formatLocations, formatRange, nameOf, timeAgo } from '../../careers/format';
import { SITE, useDocumentMeta } from '../../careers/meta';
import type { PublicRole, RoleLocation } from '../../careers/types';
import {
  Banner, BulletList, Button, CareersLayout, EmptyState, ErrorState, FilterChips, KeyValueList, MetaLine, Panel, PayText, Paused, RoleCard,
  Section, Skeleton, StatusPill, TextField, careersStyles, fieldError, isPaused,
} from '../../careers/ui';
import { SavedRoles, signInTarget, usePublicMeta, useSavedRoles } from '../../careers/ui/public-kit';
import { departmentSlug } from './Department';

/** The public address of a role (canonical link, Copy link). */
export const roleUrl = (slug: string) => `${SITE}/careers/roles/${slug}`;

/** Pay kind labels, used until the public meta (which lists them) has loaded. */
const PAY_KINDS: Record<string, string> = { salary: 'Salary', stipend: 'Stipend', hourly: 'Hourly pay', fee: 'Project fee' };

/** Why Apply is switched off for a role that is not open. */
export function notTakingApplications(role: Pick<PublicRole, 'status'>) {
  if (role.status === 'paused') return 'Applications for this role are paused right now.';
  if (role.status === 'closed') return 'This role has closed and is no longer taking applications.';
  return 'This role is not taking applications right now.';
}

export const describeRole = (r: PublicRole) =>
  r.summary || [r.title, r.family?.name, formatLocations(r.locations, 3), r.workModeName].filter(Boolean).join(' · ');

const placeOf = (l: RoleLocation) => [l.city, l.region, l.countryName].filter(Boolean).join(', ') || l.country;
const isWebsite = (u?: string) => !!u && /^https?:\/\/[^\s]+$/i.test(u);
const hostOf = (u: string) => u.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');

// ---------------- Loading one role ----------------

type Detail = { key: string; role: PublicRole | null; error: unknown; loading: boolean };

/**
 * GET /careers/roles/:slug (optionally in another language). `cache` (the jobs split view) shows a role
 * that was already opened at once. While another language loads, the current text stays on screen.
 */
export function useRoleDetail(slug: string, language?: string, cache?: Map<string, PublicRole>) {
  const key = `${slug}|${language || ''}`;
  const [state, setState] = useState<Detail>(() => {
    const hit = cache?.get(key) || null;
    return { key, role: hit, error: null, loading: !!slug && !hit };
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!slug) { setState({ key, role: null, error: null, loading: false }); return undefined; }
    const hit = cache?.get(key);
    if (hit) { setState({ key, role: hit, error: null, loading: false }); return undefined; }
    let live = true;
    setState((s) => ({ key, role: s.key.startsWith(`${slug}|`) ? s.role : null, error: null, loading: true }));
    Careers.role(slug, language).then(
      (role) => { cache?.set(key, role); if (live) setState({ key, role, error: null, loading: false }); },
      (error) => { if (live) setState({ key, role: null, error, loading: false }); },
    );
    return () => { live = false; };
  }, [key, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  let view: Detail = state;
  if (state.key !== key) {
    const hit = cache?.get(key) || null;
    view = { key, role: hit || (state.key.startsWith(`${slug}|`) ? state.role : null), error: null, loading: !!slug && !hit };
  }
  return { ...view, reload: () => { cache?.delete(key); setAttempt((n) => n + 1); } };
}

// ---------------- Pieces ----------------

function RoleActions({ role, saved, onSave }: { role: PublicRole; saved: SavedRoles; onSave: () => void }) {
  const nav = useNavigation<any>();
  const toast = useToast();
  const isSaved = saved.signedIn && saved.isSaved(role.slug);
  const copy = async () => {
    const url = roleUrl(role.slug);
    // The system share sheet where there is one (phones, most desktop browsers); otherwise, or if it
    // fails for any reason other than being closed, the link is copied.
    const n: any = Platform.OS === 'web' ? (globalThis as any).navigator : null;
    if (n?.share) {
      try { await n.share({ title: `${role.title} · Sambandh careers`, url }); return; } catch (e: any) { if (e?.name === 'AbortError') return; }
    } else if (Platform.OS !== 'web') {
      try { await Share.share({ message: `${role.title}: ${url}`, url, title: role.title }); return; } catch { /* fall back to copying */ }
    }
    try {
      const ok = await Clipboard.setStringAsync(url);
      if (ok === false) toast.show(`Copy this link: ${url}`, 'info');
      else toast.show('Link copied');
    } catch {
      toast.show(`Copy this link: ${url}`, 'info');
    }
  };
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button title="Apply" icon="paper-plane-outline" full={false} disabled={!role.canApply} accessibilityLabel={`Apply for ${role.title}`}
          onPress={() => nav.navigate('CareersApply', { slug: role.slug })} />
        <Button title={isSaved ? 'Saved' : 'Save'} variant="outline" icon={isSaved ? 'bookmark' : 'bookmark-outline'} full={false}
          loading={saved.busy === role.slug} disabled={!saved.ready} onPress={onSave}
          accessibilityLabel={isSaved ? `Saved. Remove ${role.title} from your saved roles` : saved.signedIn ? `Save ${role.title}` : `Save ${role.title}. Sign in first`} />
        <Button title="Share" variant="ghost" icon="share-social-outline" full={false} onPress={copy} accessibilityLabel={`Share ${role.title}`} />
      </View>
      {!role.canApply ? (
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }} accessibilityLiveRegion="polite">
          <Ionicons name="information-circle-outline" size={16} color={colors.muted} style={{ marginTop: 2 }} />
          <Text style={[careersStyles.meta, { flex: 1 }]}>{notTakingApplications(role)}</Text>
        </View>
      ) : null}
    </View>
  );
}

function RoleFacts({ role }: { role: PublicRole }) {
  return (
    <View style={{ gap: 6 }}>
      <MetaLine icon="location-outline" text={formatLocations(role.locations, 3)} />
      <MetaLine icon="briefcase-outline" text={[role.workModeName, role.employmentTypeName, role.levelName].filter(Boolean).join(' · ')} />
      <PayText pay={role.pay} />
      <MetaLine icon="calendar-outline" text={role.deadline ? deadlineText(role.deadline) : ''} />
    </View>
  );
}

function StatusRow({ role }: { role: PublicRole }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
      <StatusPill status={role.status} label={role.statusName} />
      {role.publishedAt ? <Text style={careersStyles.caption}>Posted {timeAgo(role.publishedAt)}</Text> : null}
    </View>
  );
}

function LocationList({ locations }: { locations: RoleLocation[] }) {
  return (
    <View style={{ gap: 6 }}>
      {locations.map((l, i) => (
        <View key={`${l.country}-${l.city}-${i}`}>
          <Text style={[careersStyles.body, { color: colors.text }]}>{placeOf(l)}</Text>
          {l.timezone || l.details ? (
            <Text style={careersStyles.meta}>{[l.timezone ? `Time zone: ${l.timezone}` : '', l.details].filter(Boolean).join(' · ')}</Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function ListSection({ title, items }: { title: string; items?: string[] }) {
  if (!items?.length) return null;
  return <Section title={title}><BulletList items={items} /></Section>;
}

function Steps({ steps }: { steps: string[] }) {
  return (
    <View role="list">
      {steps.map((s, i) => (
        <View key={`${i}-${s}`} role="listitem" style={styles.stepRow}>
          <View style={styles.stepNum}><Text style={styles.stepNumText}>{i + 1}</Text></View>
          <Text style={styles.stepText}>{s}</Text>
        </View>
      ))}
    </View>
  );
}

function MailLink({ email, subject }: { email: string; subject?: string }) {
  const href = `mailto:${email}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`;
  return (
    <Pressable onPress={() => { Linking.openURL(href).catch(() => {}); }} accessibilityRole="link" accessibilityLabel={`Email ${email}`}
      style={({ hovered }: any) => [styles.inlineLink, hovered && { opacity: 0.8 }]}>
      <Ionicons name="mail-outline" size={16} color={colors.primaryText} />
      <Text style={[careersStyles.link, styles.mailText]}>{email}</Text>
    </Pressable>
  );
}

function RoleBody({ role, onOpenRole, onLanguage, onReport, cta }: {
  role: PublicRole; onOpenRole: (slug: string) => void; onLanguage?: (language: string) => void; onReport: () => void; cta?: React.ReactNode;
}) {
  const nav = useNavigation<any>();
  const { meta } = usePublicMeta();
  const languages = [...new Set(role.languages || [])];
  const ranges = role.pay?.shown ? role.pay.ranges || [] : [];
  const posted = role.publishedAt ? formatDate(role.publishedAt) : '';
  const updated = role.updatedAt ? formatDate(role.updatedAt) : '';
  const partnerKind = role.partner?.kind || '';
  const website = role.partner && isWebsite(role.partner.website) ? role.partner.website || '' : '';

  return (
    <View>
      {onLanguage && languages.length > 1 ? (
        <View style={{ gap: space.sm, marginBottom: space.xl }}>
          <Text style={careersStyles.label}>Read this listing in</Text>
          <FilterChips label="Language of this listing" value={role.language}
            options={languages.map((l) => ({ key: l, label: nameOf(meta?.languages, l, l.toUpperCase()) }))}
            onChange={(v) => { if (v && v !== role.language) onLanguage(v); }} />
        </View>
      ) : null}

      {role.summary ? (
        <Section title="About the role"><Text style={careersStyles.body}>{role.summary}</Text></Section>
      ) : null}
      <ListSection title="Responsibilities" items={role.responsibilities} />
      <ListSection title="What success looks like" items={role.outcomes} />
      <ListSection title="Essential qualifications" items={role.requirements} />
      <ListSection title="Preferred qualifications" items={role.preferred} />
      {role.skills?.length ? (
        <Section title="Skills">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {role.skills.map((s) => <View key={s} style={styles.tag}><Text style={styles.tagText}>{s}</Text></View>)}
          </View>
        </Section>
      ) : null}

      <Section title="Pay">
        {ranges.length ? (
          <View style={{ gap: space.md }}>
            {ranges.map((r, i) => (
              <View key={`${r.country}-${r.currency}-${i}`} style={{ gap: 2 }}>
                <Text style={styles.payAmount}>{formatRange(r)}</Text>
                <Text style={careersStyles.meta}>{[r.countryName, nameOf(meta?.payKinds, r.kind, PAY_KINDS[r.kind] || ''), r.currency].filter(Boolean).join(' · ')}</Text>
                {r.note ? <Text style={careersStyles.body}>{r.note}</Text> : null}
              </View>
            ))}
          </View>
        ) : (
          <Text style={careersStyles.body}>{COMPENSATION_MESSAGE}</Text>
        )}
      </Section>

      {role.benefits?.length ? (
        <Section title="Benefits"><BulletList items={role.benefits} icon="checkmark-circle-outline" color={colors.success} /></Section>
      ) : null}

      <Section title="Role details">
        <KeyValueList items={[
          { label: role.locations.length > 1 ? 'Locations' : 'Location', value: role.locations.length ? <LocationList locations={role.locations} /> : undefined },
          { label: 'Work mode', value: role.workModeName },
          { label: 'Employment type', value: role.employmentTypeName },
          { label: 'Level', value: role.levelName },
          { label: 'Openings', value: role.openings > 0 ? `${role.openings} ${role.openings === 1 ? 'opening' : 'openings'}` : undefined },
          { label: 'Reports to', value: role.reportsTo },
          { label: 'Hours', value: role.hours },
          { label: 'Duration', value: role.duration },
          { label: 'Start', value: role.startTiming },
          { label: 'Eligibility', value: role.eligibility },
          { label: 'Apply by', value: role.deadline ? formatDate(role.deadline) : undefined },
          { label: 'Posted', value: posted },
          { label: 'Updated', value: updated && updated !== posted ? updated : undefined },
          { label: 'CV', value: role.cvRequired ? 'A CV is required to apply' : 'A CV is optional' },
          { label: 'Reference', value: role.ref },
        ]} />
      </Section>

      {role.steps?.length ? (
        <Section title="Hiring steps">
          <Steps steps={role.steps} />
          <Text style={[careersStyles.meta, { marginTop: space.sm }]}>
            People make every decision. We do not rank or reject applicants automatically. You can follow each step in your careers account.
          </Text>
        </Section>
      ) : null}

      {role.partner ? (
        <Section title="Hiring partner">
          <Text style={careersStyles.body}>
            This role is with {role.partner.name}{partnerKind ? ` (${partnerKind})` : ''}, a hiring partner of Sambandh. If you apply, {role.partner.name}'s hiring team can see your application for this role.
          </Text>
          {website ? (
            <Pressable onPress={() => { Linking.openURL(website).catch(() => {}); }} accessibilityRole="link"
              accessibilityLabel={`${role.partner.name} website`} style={({ hovered }: any) => [styles.inlineLink, hovered && { opacity: 0.8 }]}>
              <Ionicons name="open-outline" size={16} color={colors.primaryText} />
              <Text style={careersStyles.link}>{hostOf(website)}</Text>
            </Pressable>
          ) : null}
        </Section>
      ) : null}

      <Section title="Questions and adjustments">
        <Text style={careersStyles.body}>
          If an adjustment would help you during the hiring process, you can tell us about it in your application.
          {role.contactEmail ? ' For a question about this role, or to ask for an adjustment before you apply, email:' : ' After you apply, you can also send the hiring team a message from your application page.'}
        </Text>
        {role.contactEmail ? <MailLink email={role.contactEmail} subject={`${role.title} (${role.ref})`} /> : null}
      </Section>

      {cta}

      <Pressable onPress={onReport} accessibilityRole="button" style={{ alignSelf: 'flex-start', marginBottom: space.xl, minHeight: 32, justifyContent: 'center' }}>
        <Text style={careersStyles.meta}>Report a problem with this listing</Text>
      </Pressable>

      {role.similar?.length ? (
        <Section title="Similar roles">
          <View style={{ gap: space.md }}>
            {role.similar.map((s) => <RoleCard key={s.slug} role={s} compact onPress={() => onOpenRole(s.slug)} />)}
          </View>
        </Section>
      ) : null}
      {role.family?.key ? (
        <View style={{ marginBottom: space.xl }}>
          <TextLink title={`All open roles in ${role.family.name}`} arrow onPress={() => nav.navigate('CareersDepartment', { key: departmentSlug(role.family!.key) })} />
        </View>
      ) : null}
    </View>
  );
}

/** Report a listing (POST /careers/roles/:slug/report). Works signed in or out; the answer is the same either way. */
function ReportSheet({ visible, onClose, role }: { visible: boolean; onClose: () => void; role: PublicRole }) {
  const { meta, error: metaError, reload } = usePublicMeta();
  const [reason, setReason] = useState('');
  const [detail, setDetail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState('');
  useEffect(() => {
    if (visible) { setReason(''); setDetail(''); setError(null); setDone(''); }
  }, [visible]);

  const needsDetail = reason === 'other';
  const ready = !!reason && (!needsDetail || detail.trim().length >= 5);
  const send = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await Careers.reportRole(role.slug, { reason, ...(detail.trim() ? { detail: detail.trim() } : {}) });
      setDone(r.message || 'Thank you. Your report has been received.');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const detailError = fieldError(error, 'detail');
  const otherError = error && !detailError ? (fieldError(error, 'reason') || errorMessage(error)) : null;

  return (
    <Sheet visible={visible} onClose={onClose} title="Report this listing" maxWidth={520}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView style={{ maxHeight: 540 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: space.sm }}>
          {done ? (
            <View style={{ gap: space.lg }}>
              <Banner tone="success" text={done} />
              <Button title="Close" onPress={onClose} />
            </View>
          ) : (
            <View>
              <Text style={[careersStyles.body, { marginBottom: space.md }]}>
                What is wrong with “{role.title}”? You don't need to be signed in to report a listing.
              </Text>
              {!meta && metaError ? (
                <ErrorState message={errorMessage(metaError)} onRetry={reload} />
              ) : !meta ? (
                <View style={{ gap: space.sm, marginBottom: space.lg }}>
                  <Skeleton height={48} /><Skeleton height={48} /><Skeleton height={48} />
                </View>
              ) : (
                <View style={{ gap: space.sm, marginBottom: space.lg }} accessibilityLabel="Reason for the report">
                  {meta.reportReasons.map((r) => <RadioRow key={r.key} label={r.name} selected={reason === r.key} onPress={() => setReason(r.key)} />)}
                </View>
              )}
              <TextField label={needsDetail ? 'What is wrong with this listing?' : 'Anything else we should know?'} required={needsDetail} optional={!needsDetail}
                value={detail} onChangeText={setDetail} multiline maxLength={1000} error={detailError}
                helper={needsDetail ? 'At least 5 characters.' : 'Please leave out passwords, bank details and ID numbers.'} />
              {otherError ? <Banner tone="error" text={otherError} style={{ marginBottom: space.md }} /> : null}
              <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                <Button title="Cancel" variant="ghost" full={false} onPress={onClose} />
                <Button title="Send report" full={false} loading={busy} disabled={!ready} onPress={send} />
              </View>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Sheet>
  );
}

// ---------------- The role detail (role page and the jobs split view) ----------------

export type RoleDetailProps = {
  role: PublicRole;
  saved: SavedRoles;
  /** Where a signed-out visitor comes back to after signing in to save the role. */
  returnTo: { screen: string; params?: Record<string, unknown> };
  /** A similar role was chosen. */
  onOpenRole: (slug: string) => void;
  /** Shows the listing in another language it is written in. */
  onLanguage?: (language: string) => void;
  /** Jobs split view: the title and the actions stay at the top while the detail scrolls under them. */
  pane?: boolean;
  /** Next to the title in the pane (a link to the role page). */
  headerExtra?: React.ReactNode;
};

/** Everything the API returns about a role, laid out the same way on the role page and in the jobs split view. */
export function RoleDetail({ role, saved, returnTo, onOpenRole, onLanguage, pane, headerExtra }: RoleDetailProps) {
  const nav = useNavigation<any>();
  const { wide } = useLayout();
  const [reporting, setReporting] = useState(false);

  const save = () => {
    if (!saved.ready) return;
    if (saved.signedIn) saved.toggle(role.slug);
    else nav.navigate('CareersSignIn', signInTarget(returnTo.screen, returnTo.params));
  };

  const heading = (
    <View style={{ gap: 4, flex: 1, minWidth: 0 }}>
      <Text style={pane ? styles.paneTitle : [careersStyles.h1, !wide && styles.titlePhone]} accessibilityRole="header">{role.title}</Text>
      <Text style={styles.sub}>{[role.family?.name, role.team].filter(Boolean).join(' · ')}</Text>
      {role.partner ? <Text style={styles.partner}>With {role.partner.name}</Text> : null}
    </View>
  );
  const actions = <RoleActions role={role} saved={saved} onSave={save} />;
  const report = <ReportSheet visible={reporting} onClose={() => setReporting(false)} role={role} />;

  if (pane) {
    return (
      <View style={{ flex: 1, minHeight: 0 }}>
        <View style={styles.paneHead}>
          <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
            {heading}
            {headerExtra}
          </View>
          {actions}
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.paneBody}>
          <View style={{ gap: space.md, marginBottom: space.xl }}>
            <StatusRow role={role} />
            <RoleFacts role={role} />
          </View>
          <RoleBody role={role} onOpenRole={onOpenRole} onLanguage={onLanguage} onReport={() => setReporting(true)} />
        </ScrollView>
        {report}
      </View>
    );
  }

  const cta = role.canApply ? (
    <Panel style={{ marginBottom: space.xl, gap: space.sm }}>
      <Text style={careersStyles.h3} accessibilityRole="header">Ready to apply?</Text>
      <Text style={careersStyles.body}>You'll need a careers account. What you type is saved as you go, so you can finish your application later.</Text>
      <Button title="Apply for this role" icon="paper-plane-outline" full={false} style={{ marginTop: space.sm }}
        onPress={() => nav.navigate('CareersApply', { slug: role.slug })} accessibilityLabel={`Apply for ${role.title}`} />
    </Panel>
  ) : null;

  return (
    <View>
      <View style={{ gap: space.md, marginBottom: space.xl }}>
        <StatusRow role={role} />
        <View style={{ flexDirection: 'row', gap: space.md }}>{heading}</View>
        <RoleFacts role={role} />
        {actions}
      </View>
      <RoleBody role={role} onOpenRole={onOpenRole} onLanguage={onLanguage} onReport={() => setReporting(true)} cta={cta} />
      {report}
    </View>
  );
}

/** Placeholder while a role loads. */
export function RoleSkeleton({ pane }: { pane?: boolean }) {
  return (
    <View style={{ gap: space.md, padding: pane ? space.xl : 0 }} accessibilityLabel="Loading the role">
      <Skeleton height={24} width={96} radius={12} />
      <Skeleton height={30} width="72%" />
      <Skeleton height={16} width="40%" />
      <View style={{ gap: 8, marginTop: space.sm }}>
        <Skeleton height={14} width="55%" />
        <Skeleton height={14} width="45%" />
        <Skeleton height={14} width="50%" />
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
        <Skeleton height={44} width={110} radius={10} />
        <Skeleton height={44} width={100} radius={10} />
      </View>
      <View style={{ gap: 8, marginTop: space.lg }}>
        <Skeleton height={18} width="30%" />
        <Skeleton height={14} />
        <Skeleton height={14} />
        <Skeleton height={14} width="80%" />
      </View>
    </View>
  );
}

export function RoleNotFound({ onJobs }: { onJobs: () => void }) {
  return (
    <EmptyState icon="briefcase-outline" tint="slate" title="This role isn't listed"
      text="The link may be incomplete, or the role may have been taken down. Every open role is on the jobs page."
      action="See open roles" onAction={onJobs} />
  );
}

export const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404;

// ---------------- The role page ----------------

function BackLink({ navigation }: { navigation: any }) {
  const state = navigation.getState?.();
  const prev = state?.routes?.[state.index - 1];
  const fromJobs = prev?.name === 'CareersJobs';
  return (
    <Pressable onPress={() => (fromJobs ? navigation.goBack() : navigation.navigate('CareersJobs'))} accessibilityRole="link"
      accessibilityLabel={fromJobs ? 'Back to the search results' : 'All open roles'} style={styles.back}>
      <Ionicons name="arrow-back" size={16} color={colors.primaryText} />
      <Text style={styles.backText}>{fromJobs ? 'Back to results' : 'All open roles'}</Text>
    </Pressable>
  );
}

export function CareersRole({ route, navigation }: any) {
  const slug = typeof route.params?.slug === 'string' ? route.params.slug.trim() : '';
  const language = typeof route.params?.language === 'string' && route.params.language ? route.params.language : undefined;
  const saved = useSavedRoles();
  const { role, error, loading, reload } = useRoleDetail(slug, language);
  const notFound = !slug || isNotFound(error);
  const shown = role && !error ? role : null;

  const title = shown ? `${shown.title} · Careers · Sambandh` : notFound ? 'Role not found · Careers · Sambandh' : undefined;
  useDocumentMeta({
    title,
    description: shown ? describeRole(shown) : undefined,
    canonical: shown ? roleUrl(shown.slug) : undefined,
    jsonLd: shown?.jobPosting || null,
    noindex: notFound,
  });
  // The stack sets the browser tab title from the screen options; keep it in step.
  useEffect(() => { if (title) navigation.setOptions({ title }); }, [navigation, title]);

  let content: React.ReactNode;
  if (shown) {
    content = (
      <RoleDetail role={shown} saved={saved} returnTo={{ screen: 'CareersRole', params: { slug: shown.slug } }}
        onOpenRole={(s) => navigation.push('CareersRole', { slug: s })}
        onLanguage={(l) => navigation.setParams({ language: l === shown.languages?.[0] ? undefined : l })} />
    );
  } else if (isPaused(error)) {
    content = <Paused />;
  } else if (notFound) {
    content = <RoleNotFound onJobs={() => navigation.navigate('CareersJobs')} />;
  } else if (error) {
    content = <ErrorState message={errorMessage(error)} onRetry={reload} />;
  } else {
    content = loading ? <RoleSkeleton /> : null;
  }

  return (
    <CareersLayout active="jobs">
      <View style={{ width: '100%', maxWidth: 860, alignSelf: 'center' }}>
        <BackLink navigation={navigation} />
        {content}
      </View>
    </CareersLayout>
  );
}

const styles = StyleSheet.create({
  paneHead: { paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: space.md, gap: space.md, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: '#FFFFFF' },
  paneBody: { padding: space.xl, paddingBottom: space.x4 },
  paneTitle: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 29, color: colors.text },
  titlePhone: { fontSize: 28, lineHeight: 36 },
  sub: { fontFamily: fonts.medium, fontSize: 14.5, lineHeight: 21, color: colors.primaryText },
  partner: { fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 19, color: colors.textSoft },
  tag: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.bgTint, borderWidth: 1, borderColor: colors.border },
  tagText: { fontFamily: fonts.medium, fontSize: 13, color: colors.text },
  payAmount: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 23, color: colors.text },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 7 },
  stepNum: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { fontFamily: fonts.bold, fontSize: 13, color: colors.primaryText },
  stepText: { flex: 1, fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: colors.text },
  // Role addresses can be long (careers.<role>@...): the link may wrap, and keeps a little room for the focus ring.
  inlineLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', maxWidth: '100%', minHeight: 40, marginTop: space.xs, paddingRight: 6 },
  mailText: { flexShrink: 1, wordBreak: 'break-word' } as any,
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 40, marginBottom: space.sm },
  backText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primaryText },
});
