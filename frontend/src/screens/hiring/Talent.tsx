/**
 * ConsoleTalent (/careers/console/talent): people who joined the talent community to hear about future
 * roles, with the kind of work they chose. For owners, recruiting administrators and recruiters; hiring
 * partners never see it. People are listed in the order they joined and filtered only by what they
 * chose: nothing here ranks anyone. Each view, and each CV link opened, is logged (services/hiring/talent.js).
 */
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { colors, fonts, space } from '../../theme';
import { useLoad } from '../../hooks/useAsync';
import { useToast } from '../../ui';
import { Hiring, errorMessage } from '../../careers/api';
import { formatDate } from '../../careers/format';
import type { StaffMe, StaffTalent } from '../../careers/types';
import { Banner, Button, ConsoleLayout, EmptyState, ErrorState, Pager, Panel, SearchBar, Select, SkeletonList, careersStyles } from '../../careers/ui';
import { Columns, NoAccess, holds, loadStaffMeta } from '../../careers/ui/admin-kit';
import { openExternal } from '../../careers/ui/pipeline-kit';

const FILTER_KEYS = ['q', 'family', 'level', 'mode', 'country'] as const;
type FilterKey = (typeof FILTER_KEYS)[number];
const str = (v: unknown) => (typeof v === 'string' ? v : '');
type Opt = { value: string; label: string };

export function ConsoleTalent() {
  return (
    <ConsoleLayout section="talent" title="Talent community"
      subtitle="People who asked to hear about future roles, and the kind of work they would like. Listed in the order they joined; nobody is ranked. Every view is logged.">
      {(staff) => (canSee(staff) ? <TalentPage /> : <NoAccess staff={staff} permissions={['applications.manage']} title="Your hiring role does not include the talent community" />)}
    </ConsoleLayout>
  );
}

const canSee = (staff: StaffMe) => holds(staff, 'applications.manage') && staff.actor.scope !== 'partner';

function TalentPage() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const params = route.params || {};
  const filters = Object.fromEntries(FILTER_KEYS.map((k) => [k, str(params[k])])) as Record<FilterKey, string>;
  const page = Math.max(1, Number(params.page) || 1);
  const key = `${JSON.stringify(filters)}|${page}`;
  const used = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
  const setFilters = (next: Partial<Record<FilterKey, string | undefined>>) => nav.setParams({ ...next, page: undefined });
  const clearAll = () => nav.setParams({ ...Object.fromEntries(FILTER_KEYS.map((k) => [k, undefined])), page: undefined });
  // Not reloaded on focus: every load is a logged view.
  const list = useLoad(async () => ({ ...(await Hiring.talent({ ...used, page })), key }), [key], { onFocus: false });
  const meta = useLoad(() => loadStaffMeta(), [], { onFocus: false });
  const [search, setSearch] = useState(filters.q);
  // A new address (Back, a link) replaces what is typed in the search box.
  const [shownQ, setShownQ] = useState(filters.q);
  if (shownQ !== filters.q) { setShownQ(filters.q); setSearch(filters.q); }

  const options = useMemo(() => {
    const m = meta.data;
    const any = (label: string): Opt[] => [{ value: '', label }];
    return {
      family: [...any('Any department'), ...(m?.families || []).map((f) => ({ value: f.key, label: f.name }))],
      level: [...any('Any level'), ...(m?.levels || []).map((l) => ({ value: l.key, label: l.name }))],
      mode: [...any('Any work mode'), ...(m?.workModes || []).map((w) => ({ value: w.key, label: w.name }))],
      country: [...any('Any country'), ...(m?.countries || []).filter((c) => c.code !== 'WW').map((c) => ({ value: c.code, label: c.name }))],
    };
  }, [meta.data]);

  const current = list.data && list.data.key === key ? list.data : null;
  const items = current?.items || [];
  const filtered = Object.keys(used).length > 0;

  return (
    <View>
      <Banner tone="info" style={{ marginBottom: space.lg }}
        text="People joined to be contacted about roles that fit what they chose. Contact them only about such roles, from your work email, and never ask for money, ID documents or bank details. Joining is not an application." />
      <SearchBar value={search} onChangeText={(v) => { setSearch(v); if (!v && filters.q) setFilters({ q: undefined }); }} onSubmit={() => setFilters({ q: search.trim() || undefined })}
        placeholder="Search names, or words in their note" />
      <View style={{ marginTop: space.md }}>
        <Columns>
          <Select label="Department" value={filters.family} options={options.family} onChange={(v) => setFilters({ family: v || undefined })} />
          <Select label="Level" value={filters.level} options={options.level} onChange={(v) => setFilters({ level: v || undefined })} />
          <Select label="Work mode" value={filters.mode} options={options.mode} onChange={(v) => setFilters({ mode: v || undefined })} />
          <Select label="Country" value={filters.country} options={options.country} onChange={(v) => setFilters({ country: v || undefined })} />
        </Columns>
      </View>
      <View style={styles.countRow}>
        <Text style={styles.count} accessibilityLiveRegion="polite">
          {list.loading && !current ? 'Loading…' : current ? `${current.total} ${current.total === 1 ? 'person' : 'people'}${filtered ? ' match these filters' : ' in the talent community'}` : ''}
        </Text>
        {filtered ? <Button title="Clear filters" variant="ghost" size="sm" full={false} onPress={clearAll} /> : null}
      </View>
      {list.error && !current ? (
        <Panel><ErrorState message={list.error} onRetry={list.reload} /></Panel>
      ) : list.loading && !current ? (
        <SkeletonList rows={4} />
      ) : !items.length ? (
        <Panel>
          <EmptyState icon="people-circle-outline" title={filtered ? 'Nobody matches these filters' : 'Nobody has joined yet'}
            text={filtered ? 'Try fewer filters.' : 'Candidates join from their careers account. Each membership lasts 12 months unless they renew it.'} />
        </Panel>
      ) : (
        <View style={{ gap: space.md }}>
          {items.map((p) => <Person key={p.candidateId} person={p} />)}
          {current && current.totalPages > 1 ? <Pager page={current.page} totalPages={current.totalPages} onChange={(n) => nav.setParams({ page: n > 1 ? String(n) : undefined })} label="Talent community pages" /> : null}
        </View>
      )}
    </View>
  );
}

function Person({ person: p }: { person: StaffTalent }) {
  const toast = useToast();
  const [opening, setOpening] = useState(false);
  const i = p.interests;
  const openCv = async () => {
    setOpening(true);
    try {
      const { url } = await Hiring.talentCvLink(p.candidateId);
      await openExternal(url);
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      setOpening(false);
    }
  };
  const lines: [string, string][] = [
    ['Departments', i.families.map((x) => x.name).join(', ')],
    ['Levels', i.levels.map((x) => x.name).join(', ') || 'Any'],
    ['Work modes', i.modes.map((x) => x.name).join(', ') || 'Any'],
    ['Countries', i.countries.map((x) => x.name).join(', ') || 'Not chosen'],
  ];
  return (
    <Panel>
      <View style={{ gap: 4 }}>
        <Text style={styles.name}>{p.name || 'Name not given'}</Text>
        <Text style={careersStyles.meta}>{[p.email, p.phone, p.country].filter(Boolean).join(' · ')}</Text>
        <View style={{ marginTop: space.sm, gap: 2 }}>
          {lines.map(([label, value]) => (
            <Text key={label} style={careersStyles.body}><Text style={styles.label}>{label}: </Text>{value}</Text>
          ))}
        </View>
        {i.note ? <Text style={[careersStyles.body, styles.note]}>“{i.note}”</Text> : null}
        {p.links.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.xs }}>
            {p.links.map((url) => (
              <Pressable key={url} onPress={() => openExternal(url)} accessibilityRole="link" accessibilityLabel={`Open ${url}`}>
                <Text style={careersStyles.link} numberOfLines={1}>{url.replace(/^https?:\/\//, '').replace(/\/$/, '')}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <View style={styles.footer}>
          <Text style={careersStyles.caption}>
            {[`Joined ${formatDate(p.joinedAt)}`, `until ${formatDate(p.until)}`, p.applications ? `${p.applications} application${p.applications === 1 ? '' : 's'} sent` : 'no applications sent'].join(' · ')}
          </Text>
          {p.hasCvLink ? (
            <Button title={p.cvService ? `Open CV (${p.cvService})` : 'Open CV link'} icon="open-outline" variant="outline" size="sm" full={false} loading={opening} onPress={openCv}
              accessibilityLabel={`Open the CV link of ${p.name}. This is logged.`} />
          ) : <Text style={careersStyles.caption}>No CV link added</Text>}
        </View>
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  countRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 40, marginBottom: space.sm },
  count: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: colors.textSoft },
  name: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.text },
  label: { fontFamily: fonts.semibold, color: colors.text },
  note: { marginTop: space.sm, fontStyle: 'italic' },
  footer: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, marginTop: space.md },
});
