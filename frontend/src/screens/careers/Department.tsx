import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, space } from '../../theme';
import { Careers, errorMessage } from '../../careers/api';
import { SITE, useDocumentMeta } from '../../careers/meta';
import { EmptyState, ErrorState, Pager, Panel, Paused, RoleCard, Skeleton, careersStyles, isPaused } from '../../careers/ui';
import { TextLink } from '../../ui';
import { CareersPage, careersOverview, useAnchors, useRemote, useSavedRoles } from '../../careers/ui/public-kit';

/** /careers/departments/<key>: keys use hyphens in the address (trust-safety) and underscores in the API. */
export const departmentSlug = (key: string) => key.replace(/_/g, '-');
const keyOf = (slug: unknown) => (typeof slug === 'string' ? slug.trim().toLowerCase().replace(/-/g, '_') : '');

/**
 * A department's page: what it does and its open roles. It is indexable only while the department has
 * open roles (the server-rendered page answers 404 otherwise), so there are no empty pages for search.
 */
export function CareersDepartment({ route, navigation }: any) {
  const key = keyOf(route.params?.key);
  const page = Math.max(1, Number.parseInt(String(route.params?.page || '1'), 10) || 1);
  const saved = useSavedRoles();
  const overview = useRemote(() => careersOverview.get(), 'overview');
  // An address that names no department shows "not found", never the unfiltered list of every role.
  const roles = useRemote(async () => {
    const known = (await careersOverview.get()).families?.some((f) => f.key === key);
    return known ? Careers.searchRoles({ family: key, sort: 'newest', page }) : null;
  }, `dept-${key}-${page}`);
  const { scrollRef, anchor } = useAnchors(`dept-${route.key}`);
  const dept = overview.data?.families?.find((f) => f.key === key);
  const unknown = !!overview.data && !dept;
  const total = roles.data?.total ?? 0;
  const teams = (overview.data?.teams || []).filter((t) => t.family === key && t.openRoles > 0);

  useDocumentMeta({
    title: dept ? `${dept.name} roles · Careers · Sambandh Setu` : unknown ? 'Department not found · Careers · Sambandh Setu' : 'Department · Careers · Sambandh Setu',
    description: dept ? `${dept.description || ''} ${total} open ${total === 1 ? 'role' : 'roles'} at Sambandh Setu.`.trim() : undefined,
    canonical: dept ? `${SITE}/careers/departments/${departmentSlug(key)}` : undefined,
    noindex: unknown || (!!roles.data && total === 0),
  });

  if (isPaused(overview.error) || isPaused(roles.error)) return <CareersPage active="jobs" scrollRef={scrollRef}><Paused /></CareersPage>;

  const items = roles.data?.items || [];
  return (
    <CareersPage active="jobs" scrollRef={scrollRef}>
      <View {...anchor('top')} style={{ marginBottom: space.lg, gap: space.xs }}>
        <TextLink title="All open roles" onPress={() => navigation.navigate('CareersJobs')} size={13.5} />
        {overview.loading && !dept ? <Skeleton height={30} width="50%" /> : (
          <Text style={styles.title} accessibilityRole="header">{dept?.name || (unknown ? 'Department not found' : 'Department')}</Text>
        )}
        {dept?.description ? <Text style={careersStyles.body}>{dept.description}</Text> : null}
        {roles.data ? (
          <Text style={styles.count} accessibilityLiveRegion="polite">{total} open {total === 1 ? 'role' : 'roles'}</Text>
        ) : null}
        {teams.length > 1 ? (
          <View style={styles.teams} accessibilityLabel="Teams with open roles">
            {teams.map((t) => (
              <TextLink key={t.id} title={`${t.name} (${t.openRoles})`} size={13.5}
                onPress={() => navigation.navigate('CareersJobs', { family: key, team: t.id })} />
            ))}
          </View>
        ) : null}
      </View>
      {unknown ? (
        <Panel>
          <EmptyState icon="briefcase-outline" title="We could not find this department"
            text="The address may be mistyped or out of date. Every open role is on the jobs page." action="See open roles" onAction={() => navigation.navigate('CareersJobs')} />
        </Panel>
      ) : roles.loading ? (
        <View style={{ gap: space.md }}>{[0, 1, 2].map((i) => <Skeleton key={i} height={96} />)}</View>
      ) : roles.error ? (
        <Panel><ErrorState message={errorMessage(roles.error)} onRetry={roles.reload} /></Panel>
      ) : !items.length ? (
        <Panel>
          <EmptyState icon="briefcase-outline" title="No open roles here right now"
            text="This department is not hiring at the moment. Every open role is on the jobs page." action="See open roles" onAction={() => navigation.navigate('CareersJobs')} />
        </Panel>
      ) : (
        <View style={{ gap: space.md }}>
          {items.map((r) => (
            <RoleCard key={r.slug} role={r} saved={saved.isSaved(r.slug)} onToggleSave={saved.signedIn ? () => { saved.toggle(r.slug); } : undefined}
              onPress={() => navigation.navigate('CareersRole', { slug: r.slug })} />
          ))}
          {roles.data ? <Pager page={roles.data.page} totalPages={roles.data.totalPages} onChange={(n: number) => navigation.setParams({ page: n > 1 ? String(n) : undefined })} label="Result pages" /> : null}
        </View>
      )}
    </CareersPage>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 36, color: colors.text },
  count: { fontFamily: fonts.semibold, fontSize: 14, color: colors.textSoft, marginTop: space.xs },
  teams: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, rowGap: space.xs, marginTop: space.xs },
});
