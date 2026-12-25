import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fonts, radius, space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { useNavigation } from '@react-navigation/native';
import { SelectField, Sheet, TextLink, useToast } from '../../ui';
import { Careers, errorMessage } from '../../careers/api';
import { useCareers } from '../../careers/CareersContext';
import { formatRange } from '../../careers/format';
import { SITE, useDocumentMeta } from '../../careers/meta';
import type { AlertFilters, Overview, PublicRole, RoleSearchQuery } from '../../careers/types';
import {
  Banner, Button, CareersLayout, EmptyState, ErrorState, NavLink, Pager, Panel, Paused, RoleCard, SearchBar, Skeleton, TextField, careersStyles, isPaused,
} from '../../careers/ui';
import { CareersPage, careersOverview, SavedRoles, signInTarget, useAnchors, useRemote, useSavedRoles } from '../../careers/ui/public-kit';
import { isNotFound, RoleDetail, RoleSkeleton, useRoleDetail } from './Role';

// ---------------- Address parameters ----------------

const FILTER_KEYS = ['family', 'team', 'level', 'type', 'mode', 'country', 'currency', 'payMin'] as const;
const PARAM_KEYS = ['q', ...FILTER_KEYS, 'sort', 'page', 'role'] as const;
type ParamKey = (typeof PARAM_KEYS)[number];
type JobParams = Partial<Record<ParamKey, string>>;
const SORTS = ['relevance', 'newest', 'closing'];

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');

/** The jobs view lives in the address (shareable, and Back works): read and tidy it. */
function readParams(raw: Record<string, unknown> | undefined): JobParams {
  const p: JobParams = {};
  for (const k of PARAM_KEYS) {
    const v = str(raw?.[k]).slice(0, 200);
    if (v) p[k] = v;
  }
  if (p.page && !(Number.parseInt(p.page, 10) > 1)) delete p.page;
  if (p.payMin && !/^\d{1,12}$/.test(p.payMin)) delete p.payMin;
  if (p.currency) p.currency = p.currency.toUpperCase();
  if (p.sort && !SORTS.includes(p.sort)) delete p.sort;
  return p;
}

const payOn = (p: JobParams) => !!(p.currency && p.payMin);

/** GET /careers/roles query (services/hiring/roles.js searchPublic). Pay needs both a currency and an amount. */
function searchQuery(p: JobParams): RoleSearchQuery {
  return {
    q: p.q, family: p.family, team: p.team, level: p.level, type: p.type, mode: p.mode, country: p.country,
    currency: payOn(p) ? p.currency : undefined, payMin: payOn(p) ? p.payMin : undefined,
    sort: p.sort, page: p.page ? Number.parseInt(p.page, 10) : undefined,
  };
}

const activeFilters = (p: JobParams) => (['family', 'team', 'level', 'type', 'mode', 'country'] as const).filter((k) => p[k]).length + (payOn(p) ? 1 : 0);
const defaultSort = (p: JobParams) => (p.q ? 'relevance' : 'newest');
const sortOf = (p: JobParams) => (p.sort && (p.sort !== 'relevance' || p.q) ? p.sort : defaultSort(p));

const payText = (p: JobParams) => (payOn(p) ? formatRange({ min: Number(p.payMin), max: null, currency: p.currency || '', period: 'year' }) : 'Any pay');

/** The search a job alert saves (services/hiring/alerts.js cleanFilters): the words and filters, not the page or sort. */
function alertFilters(p: JobParams): AlertFilters {
  const f: AlertFilters = {};
  for (const k of ['q', 'family', 'team', 'level', 'type', 'mode', 'country'] as const) if (p[k]) f[k] = p[k];
  if (payOn(p)) { f.currency = p.currency; f.payMin = p.payMin; }
  return f;
}

/**
 * Saves the search on screen as a job alert. Signed out, it goes to sign-in and comes back to the same
 * search, where one more press saves it.
 */
function AlertButton({ p, variant = 'outline' }: { p: JobParams; variant?: 'outline' | 'ghost' }) {
  const nav = useNavigation<any>();
  const toast = useToast();
  const { account } = useCareers();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const filters = alertFilters(p);
    if (!account) {
      nav.navigate('CareersSignIn', signInTarget('CareersJobs', filters));
      return;
    }
    setBusy(true);
    try {
      const r = await Careers.createAlert({ filters });
      toast.show(r.existing
        ? 'You already have an alert for this search. It is under Job alerts in your careers account.'
        : 'Alert saved. New roles for this search will be under Job alerts in your careers account.', r.existing ? 'info' : 'success');
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button title="Get alerts for this search" icon="notifications-outline" variant={variant} size="sm" full={false} loading={busy} onPress={save}
      accessibilityLabel={account ? 'Get alerts for this search' : 'Sign in to get alerts for this search'} />
  );
}

// ---------------- Filter options (from GET /careers/overview) ----------------

type Opt = { value: string; label: string };
type Options = { family: Opt[]; team: Opt[]; country: Opt[]; mode: Opt[]; type: Opt[]; level: Opt[]; currency: Opt[] };

const counted = (name: string, n?: number) => (n ? `${name} (${n})` : name);

/** Teams with open roles, within the chosen department if there is one. Two teams with one name show their department. */
function teamOptions(ov: Overview | null, family?: string, selected?: string): Opt[] {
  const all = ov?.teams || [];
  const areaName = (key: string) => ov?.families?.find((f) => f.key === key)?.name || key;
  const shown = all.filter((t) => t.id === selected || ((!family || t.family === family) && (t.openRoles || 0) > 0));
  const shared = new Set(shown.filter((t, i) => shown.findIndex((u) => u.name === t.name) !== i).map((t) => t.name));
  const list = shown.map((t) => ({ value: t.id, label: counted(shared.has(t.name) ? `${t.name}, ${areaName(t.family)}` : t.name, t.openRoles) }));
  if (selected && !list.some((o) => o.value === selected)) list.push({ value: selected, label: 'Chosen team' });
  return [{ value: '', label: 'All teams' }, ...list];
}

/** Choosing a department drops a chosen team from another department. */
function withFamily(ov: Overview | null, family: string, team?: string): JobParams {
  const t = team ? ov?.teams?.find((x) => x.id === team) : undefined;
  return family && t && t.family !== family ? { family, team: undefined } : { family };
}

/** A team picker only when there is a choice to make (the list starts with "All teams"). */
const offersTeams = (list: Opt[], team?: string) => list.length > 2 || !!team;

/** Only choices with open roles (counts are open roles overall), plus whatever the address already asks for. */
function filterOptions(ov: Overview | null, p: JobParams): Options {
  const meta = ov?.meta;
  const ensure = (list: Opt[], v?: string) => (v && !list.some((o) => o.value === v) ? [...list, { value: v, label: v }] : list);
  const fromMeta = (list: { key: string; name: string }[] | undefined, counts: Record<string, number> | undefined, selected?: string) =>
    (list || []).filter((x) => (counts?.[x.key] || 0) > 0 || x.key === selected).map((x) => ({ value: x.key, label: counted(x.name, counts?.[x.key]) }));
  const families = (ov?.families || []).filter((f) => (f.openRoles || 0) > 0 || f.key === p.family).map((f) => ({ value: f.key, label: counted(f.name, f.openRoles) }));
  // Places with open roles first, then every other country: a country filter also finds roles open worldwide.
  const listed = ov?.countries || [];
  const seen = new Set(listed.map((c) => c.code));
  const countries = [
    ...listed.map((c) => ({ value: c.code, label: counted(c.name, c.openRoles) })),
    ...(meta?.countries || []).filter((c) => !seen.has(c.code)).map((c) => ({ value: c.code, label: c.name })),
  ];
  return {
    family: ensure([{ value: '', label: 'All departments' }, ...families], p.family),
    team: teamOptions(ov, p.family, p.team),
    country: ensure([{ value: '', label: 'Anywhere' }, ...countries], p.country),
    mode: ensure([{ value: '', label: 'Any work mode' }, ...fromMeta(meta?.workModes, ov?.byMode, p.mode)], p.mode),
    type: ensure([{ value: '', label: 'Any type' }, ...fromMeta(meta?.employmentTypes, ov?.byType, p.type)], p.type),
    level: ensure([{ value: '', label: 'Any level' }, ...fromMeta(meta?.levels, ov?.byLevel, p.level)], p.level),
    currency: ensure((ov?.currencies || []).map((c) => ({ value: c, label: c })), p.currency),
  };
}

// ---------------- Pieces ----------------

function ResultsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <View style={{ gap: space.md }} accessibilityLabel="Loading roles">
      {Array.from({ length: rows }).map((_, i) => (
        <View key={i} style={styles.skelCard}>
          <Skeleton height={18} width="70%" />
          <Skeleton height={13} width="45%" />
          <View style={{ gap: 6, marginTop: 6 }}>
            <Skeleton height={12} width="55%" />
            <Skeleton height={12} width="62%" />
            <Skeleton height={12} width="40%" />
          </View>
        </View>
      ))}
    </View>
  );
}

function EmptyResults({ filtered, beyond, onClear, onFirstPage, p }: { filtered: boolean; beyond: boolean; onClear: () => void; onFirstPage: () => void; p: JobParams }) {
  if (beyond) {
    return <EmptyState icon="document-outline" title="No roles on this page" text="There are fewer results than this page number." action="Go to the first page" onAction={onFirstPage} />;
  }
  if (filtered) {
    return (
      <View>
        <EmptyState icon="search-outline" title="No roles match your search" text="Try other words or fewer filters, or get an alert when a role like this is published." action="Clear filters" onAction={onClear} />
        <View style={{ alignItems: 'center', marginTop: -space.md, marginBottom: space.lg }}><AlertButton p={p} variant="ghost" /></View>
      </View>
    );
  }
  return (
    <View>
      <EmptyState icon="briefcase-outline" title="There are no open roles right now"
        text="When we're hiring, the roles are listed on this page. Get an alert, or join the talent community to tell us what you would like to do." />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm, marginTop: -space.md, marginBottom: space.lg }}>
        <AlertButton p={p} variant="ghost" />
        <NavLink screen="CareersDashboard" params={{ tab: 'talent' }} style={styles.talentLink}><Text style={careersStyles.link}>Join the talent community</Text></NavLink>
      </View>
    </View>
  );
}

/** A compact picker for the filter row and the sort control (no visible label; the title names it for screen readers). */
function Picker({ title, value, options, onChange, width }: { title: string; value: string; options: Opt[]; onChange: (v: string) => void; width?: number }) {
  return (
    <View style={width ? { width } : styles.flexPicker}>
      <SelectField title={title} value={value} options={options} onChange={onChange} placeholder={title} />
    </View>
  );
}

function PayFields({ currencies, currency, amount, onCurrency, onAmount }: {
  currencies: Opt[]; currency: string; amount: string; onCurrency: (v: string) => void; onAmount: (v: string) => void;
}) {
  return (
    <View>
      <Text style={[careersStyles.meta, { marginBottom: space.md }]}>
        Shows roles that publish a pay range in this currency that reaches at least this amount a year. Roles that share pay during the hiring process are left out.
      </Text>
      <SelectField label="Currency" value={currency} options={currencies} onChange={onCurrency} placeholder="Choose a currency" />
      <TextField label="At least, per year" value={amount} onChangeText={(v) => onAmount(v.replace(/[^\d]/g, '').slice(0, 12))} keyboardType="number-pad"
        placeholder="Amount" maxLength={12} />
    </View>
  );
}

function PaySheet({ visible, onClose, currencies, p, onApply }: {
  visible: boolean; onClose: () => void; currencies: Opt[]; p: JobParams; onApply: (currency?: string, payMin?: string) => void;
}) {
  const [currency, setCurrency] = useState('');
  const [amount, setAmount] = useState('');
  useEffect(() => {
    if (visible) { setCurrency(p.currency || currencies[0]?.value || ''); setAmount(p.payMin || ''); }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const ok = !!currency && Number(amount) > 0;
  return (
    <Sheet visible={visible} onClose={onClose} title="Pay">
      <PayFields currencies={currencies} currency={currency} amount={amount} onCurrency={setCurrency} onAmount={setAmount} />
      <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        {payOn(p) ? <Button title="Any pay" variant="ghost" full={false} onPress={() => onApply(undefined, undefined)} /> : null}
        <Button title="Show roles" full={false} disabled={!ok} onPress={() => onApply(currency, amount)} />
      </View>
    </Sheet>
  );
}

/** Phones: every filter in a sheet, applied together with "Show results". */
function FiltersSheet({ visible, onClose, p, ov, options, onApply }: {
  visible: boolean; onClose: () => void; p: JobParams; ov: Overview | null; options: Options; onApply: (draft: JobParams) => void;
}) {
  const [draft, setDraft] = useState<JobParams>({});
  useEffect(() => {
    if (visible) {
      const d: JobParams = {};
      for (const k of FILTER_KEYS) if (p[k]) d[k] = p[k];
      if (!d.currency && options.currency[0]) d.currency = options.currency[0].value;
      setDraft(d);
    }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const put = (k: ParamKey, v: string) => setDraft((d) => ({ ...d, [k]: v || undefined }));
  const teams = teamOptions(ov, draft.family, draft.team);
  return (
    <Sheet visible={visible} onClose={onClose} title="Filters">
      <ScrollView style={{ maxHeight: 520 }} keyboardShouldPersistTaps="handled">
        <SelectField label="Department" value={draft.family || ''} options={options.family}
          onChange={(v) => setDraft((d) => ({ ...d, ...withFamily(ov, v, d.team), family: v || undefined }))} />
        {offersTeams(teams, draft.team) ? (
          <SelectField label="Team" value={draft.team || ''} options={teams} onChange={(v) => put('team', v)} />
        ) : null}
        <SelectField label="Location" value={draft.country || ''} options={options.country} onChange={(v) => put('country', v)} />
        <Text style={[careersStyles.caption, { marginTop: -space.sm, marginBottom: space.lg }]}>A country also shows roles that are open worldwide.</Text>
        <SelectField label="Work mode" value={draft.mode || ''} options={options.mode} onChange={(v) => put('mode', v)} />
        <SelectField label="Employment type" value={draft.type || ''} options={options.type} onChange={(v) => put('type', v)} />
        <SelectField label="Level" value={draft.level || ''} options={options.level} onChange={(v) => put('level', v)} />
        {options.currency.length ? (
          <View style={{ marginTop: space.xs }}>
            <Text style={[careersStyles.h3, { marginBottom: space.xs }]} accessibilityRole="header">Pay</Text>
            <PayFields currencies={options.currency} currency={draft.currency || ''} amount={draft.payMin || ''}
              onCurrency={(v) => put('currency', v)} onAmount={(v) => put('payMin', v)} />
          </View>
        ) : null}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
        <View style={{ flex: 1 }}><Button title="Clear all" variant="ghost" onPress={() => setDraft({})} /></View>
        <View style={{ flex: 1 }}><Button title="Show results" onPress={() => onApply(draft)} /></View>
      </View>
    </Sheet>
  );
}

function ListLinks() {
  return (
    <View style={{ gap: space.sm, paddingTop: space.md }}>
      <View style={styles.listLinks} role="navigation" accessibilityLabel="Careers links">
        <NavLink screen="CareersHome" params={{ section: 'how' }}><Text style={styles.smallLink}>How we hire</Text></NavLink>
        <NavLink screen="CareersPrivacy"><Text style={styles.smallLink}>Candidate privacy notice</Text></NavLink>
      </View>
      <Text style={careersStyles.caption}>Your careers account is separate from any Sambandh dating account.</Text>
    </View>
  );
}

/** The selected role in the wide split view (the same RoleDetail as the role page). */
function RolePane({ slug, cache, saved, returnParams, onSelect }: {
  slug: string; cache: Map<string, PublicRole>; saved: SavedRoles; returnParams: JobParams; onSelect: (slug: string) => void;
}) {
  const [language, setLanguage] = useState<string | undefined>(undefined);
  const { role, error, reload } = useRoleDetail(slug, language, cache);
  if (role && !error) {
    return (
      <RoleDetail pane role={role} saved={saved} returnTo={{ screen: 'CareersJobs', params: { ...returnParams, role: slug } }}
        onOpenRole={onSelect} onLanguage={(l) => setLanguage(l === role.languages?.[0] ? undefined : l)}
        headerExtra={(
          <NavLink screen="CareersRole" params={{ slug }} accessibilityLabel={`Open the page for ${role.title}`} style={styles.openLink}>
            <Text style={careersStyles.link}>Open page</Text>
          </NavLink>
        )} />
    );
  }
  if (isPaused(error)) return <View style={styles.paneMsg}><Paused /></View>;
  if (isNotFound(error)) {
    return (
      <View style={styles.paneMsg}>
        <EmptyState icon="briefcase-outline" title="This role isn't listed any more" text="It may have been taken down. Choose another role from the list." />
      </View>
    );
  }
  if (error) return <View style={styles.paneMsg}><ErrorState message={errorMessage(error)} onRetry={reload} /></View>;
  return <RoleSkeleton pane />;
}

// ---------------- The jobs page ----------------

const LIST_WIDTH = 420;

export function CareersJobs({ route, navigation }: any) {
  const p = readParams(route.params);
  const pKey = JSON.stringify(p);
  const { wide } = useLayout();
  const saved = useSavedRoles();
  const overview = useRemote(() => careersOverview.get(), 'overview');
  const query = searchQuery(p);
  const queryKey = JSON.stringify(query);
  const results = useRemote(() => Careers.searchRoles(query), queryKey);
  const cache = useRef(new Map<string, PublicRole>()).current;
  const listRef = useRef<ScrollViewInstance | null>(null);
  const { scrollRef, anchor, scrollTo } = useAnchors(`jobs-${route.key}`);
  const [text, setText] = useState(p.q || '');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const options = useMemo(() => filterOptions(overview.data, p), [overview.data, pKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useDocumentMeta({
    title: 'Open roles · Careers · Sambandh Setu',
    description: 'Open roles at Sambandh Setu. Search by keyword, and filter by department, team, location, work mode, employment type and level.',
    canonical: `${SITE}/careers/jobs`,
  });

  useEffect(() => { setText(p.q || ''); }, [p.q]);

  // A new search or page starts at the top of the results.
  const firstQuery = useRef(true);
  useEffect(() => {
    if (firstQuery.current) { firstQuery.current = false; return; }
    if (wide) listRef.current?.scrollTo({ y: 0, animated: false });
    else scrollTo('top', false);
  }, [queryKey]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Changes the address. A new search goes back to page 1 and to the first result, unless kept. */
  const set = (patch: JobParams, keep: { page?: boolean; role?: boolean } = {}) => {
    const next: Record<string, string | undefined> = {};
    for (const k of Object.keys(patch) as ParamKey[]) next[k] = str(patch[k]) || undefined;
    if (!('page' in patch) && !keep.page) next.page = undefined;
    if (!('role' in patch) && !keep.role) next.role = undefined;
    navigation.setParams(next);
  };
  const clearAll = () => {
    setText('');
    const next: JobParams = { q: undefined, sort: p.sort === 'relevance' ? undefined : p.sort };
    for (const k of FILTER_KEYS) next[k] = undefined;
    set(next);
  };
  const submit = () => set({ q: text.trim() || undefined });
  const onText = (v: string) => {
    setText(v);
    if (!v && p.q) set({ q: undefined });
  };
  const applyDraft = (draft: JobParams) => {
    const next: JobParams = {};
    for (const k of FILTER_KEYS) next[k] = draft[k];
    if (!(draft.currency && draft.payMin)) { next.currency = undefined; next.payMin = undefined; }
    set(next);
    setFiltersOpen(false);
  };
  const goPage = (n: number) => set({ page: n > 1 ? String(n) : undefined });

  const data = results.data;
  const items = data?.items || [];
  const filtered = !!p.q || activeFilters(p) > 0;
  const total = data?.total ?? 0;
  const countText = !data ? '' : filtered
    ? `${total} ${total === 1 ? 'role matches' : 'roles match'} your search`
    : `${total} open ${total === 1 ? 'role' : 'roles'}`;
  const sortOptions: Opt[] = [
    ...(p.q ? [{ value: 'relevance', label: 'Most relevant' }] : []),
    { value: 'newest', label: 'Newest first' },
    { value: 'closing', label: 'Closing soonest' },
  ];
  const setSort = (v: string) => set({ sort: v === defaultSort(p) ? undefined : v });
  const sortPicker = <Picker title="Sort by" value={sortOf(p)} options={sortOptions} onChange={setSort} width={wide ? 186 : 170} />;
  const showPay = options.currency.length > 0 || payOn(p);
  const empty = !results.loading && !results.error && !!data && !items.length;
  const paused = isPaused(results.error) || isPaused(overview.error);

  const filtersFailed = overview.error && !overview.loading ? (
    <Banner tone="warning" text="The filter lists could not be loaded. Search still works." action="Try again" onAction={overview.reload} style={{ marginBottom: space.md }} />
  ) : null;
  const emptyState = (
    <EmptyResults filtered={filtered} beyond={total > 0} onClear={clearAll} onFirstPage={() => goPage(1)} p={p} />
  );
  const cards = items.map((r) => (
    <RoleCard key={r.slug} role={r}
      selected={wide && r.slug === (p.role || items[0]?.slug)}
      saved={saved.isSaved(r.slug)}
      onToggleSave={saved.signedIn ? () => { saved.toggle(r.slug); } : undefined}
      onPress={() => (wide ? set({ role: r.slug }, { page: true }) : navigation.navigate('CareersRole', { slug: r.slug }))} />
  ));
  const pager = data ? <Pager page={data.page} totalPages={data.totalPages} onChange={goPage} label="Result pages" /> : null;

  if (paused) return <CareersLayout active="jobs"><Paused /></CareersLayout>;

  // ---------- Wide web: search and filters on top, the list on the left, the selected role on the right ----------
  if (wide) {
    const selected = p.role || items[0]?.slug || '';
    return (
      <CareersLayout scroll={false} active="jobs">
        <View style={{ flex: 1, minHeight: 0, paddingBottom: space.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg, marginBottom: space.md }}>
            <Text style={styles.titleWide} accessibilityRole="header">Open roles</Text>
            <SearchBar value={text} onChangeText={onText} onSubmit={submit} style={{ flex: 1 }} placeholder="Search by title, skill, team or place" />
            <AlertButton p={p} />
          </View>
          {filtersFailed}
          <View style={styles.filterRow} accessibilityLabel="Filters">
            <Picker title="Department" value={p.family || ''} options={options.family} onChange={(v) => set(withFamily(overview.data, v, p.team))} />
            {offersTeams(options.team, p.team) ? (
              <Picker title="Team" value={p.team || ''} options={options.team} onChange={(v) => set({ team: v })} />
            ) : null}
            <Picker title="Location" value={p.country || ''} options={options.country} onChange={(v) => set({ country: v })} />
            <Picker title="Work mode" value={p.mode || ''} options={options.mode} onChange={(v) => set({ mode: v })} />
            <Picker title="Employment type" value={p.type || ''} options={options.type} onChange={(v) => set({ type: v })} />
            <Picker title="Level" value={p.level || ''} options={options.level} onChange={(v) => set({ level: v })} />
            {showPay ? (
              <Pressable onPress={() => setPayOpen(true)} accessibilityRole="button" accessibilityLabel={`Pay: ${payText(p)}. Change`}
                style={({ hovered }: any) => [styles.payBtn, hovered && { backgroundColor: colors.primarySoft, borderColor: colors.primaryLine }]}>
                <Text style={styles.payBtnText} numberOfLines={1}>{payText(p)}</Text>
                <Ionicons name="chevron-down" size={18} color={colors.muted} />
              </Pressable>
            ) : null}
            {filtered ? <TextLink title="Clear filters" onPress={clearAll} style={styles.clearLink} /> : null}
          </View>

          {results.error && !results.loading ? (
            <Panel style={{ alignSelf: 'stretch' }}><ErrorState message={errorMessage(results.error)} onRetry={results.reload} /></Panel>
          ) : empty ? (
            <Panel style={{ alignSelf: 'stretch' }}>{emptyState}</Panel>
          ) : (
            <View style={{ flex: 1, flexDirection: 'row', gap: space.lg, minHeight: 0 }}>
              <View style={{ width: LIST_WIDTH, minHeight: 0 }} role="region" accessibilityLabel="Search results">
                <View style={styles.listHead}>
                  <Text style={styles.count} accessibilityLiveRegion="polite" numberOfLines={1}>{results.loading ? 'Searching…' : countText}</Text>
                  <View style={{ marginBottom: -space.lg }}>{sortPicker}</View>
                </View>
                <ScrollView ref={listRef} style={{ flex: 1 }} contentContainerStyle={{ gap: space.md, paddingBottom: space.xl, paddingRight: space.xs }}>
                  {results.loading ? <ResultsSkeleton /> : cards}
                  {!results.loading ? pager : null}
                  <ListLinks />
                </ScrollView>
              </View>
              <View style={styles.pane} role="region" accessibilityLabel="Selected role">
                {selected ? (
                  <RolePane key={selected} slug={selected} cache={cache} saved={saved} returnParams={p} onSelect={(s) => set({ role: s }, { page: true })} />
                ) : <RoleSkeleton pane />}
              </View>
            </View>
          )}
        </View>
        <PaySheet visible={payOpen} onClose={() => setPayOpen(false)} currencies={options.currency} p={p}
          onApply={(currency, payMin) => { setPayOpen(false); set({ currency, payMin }); }} />
      </CareersLayout>
    );
  }

  // ---------- Phones and tablets: search, a Filters sheet and the list; a role opens its own page ----------
  const count = activeFilters(p);
  return (
    <CareersPage active="jobs" scrollRef={scrollRef}>
      <View {...anchor('top')} style={{ marginBottom: space.md }}>
        <Text style={styles.titlePhone} accessibilityRole="header">Open roles</Text>
        <Text style={careersStyles.body}>Roles we are hiring for at Sambandh Setu.</Text>
      </View>
      <SearchBar value={text} onChangeText={onText} onSubmit={submit} placeholder="Title, skill, team or place" />
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, marginTop: space.md }}>
        <Pressable onPress={() => setFiltersOpen(true)} accessibilityRole="button" accessibilityLabel={`Filters${count ? `, ${count} on` : ''}`}
          style={({ pressed }: any) => [styles.filterBtn, pressed && { backgroundColor: colors.primarySoft }]}>
          <Ionicons name="options-outline" size={18} color={colors.text} />
          <Text style={styles.filterText}>Filters</Text>
          {count ? <View style={styles.filterCount}><Text style={styles.filterCountText}>{count}</Text></View> : null}
        </Pressable>
        <View style={{ flex: 1 }} />
        {sortPicker}
      </View>
      {filtersFailed}
      <View style={styles.phoneCount}>
        <Text style={[styles.count, { flex: 1 }]} accessibilityLiveRegion="polite">{results.loading ? 'Searching…' : countText}</Text>
        {filtered ? <TextLink title="Clear filters" onPress={clearAll} size={13.5} /> : null}
      </View>
      {!empty ? <View style={{ alignItems: 'flex-start', marginTop: -space.xs, marginBottom: space.md }}><AlertButton p={p} variant="ghost" /></View> : null}
      {results.loading ? <ResultsSkeleton rows={3} /> : results.error ? (
        <Panel><ErrorState message={errorMessage(results.error)} onRetry={results.reload} /></Panel>
      ) : empty ? (
        <Panel>{emptyState}</Panel>
      ) : (
        <View style={{ gap: space.md }}>
          {cards}
          {pager}
        </View>
      )}
      <FiltersSheet visible={filtersOpen} onClose={() => setFiltersOpen(false)} p={p} ov={overview.data} options={options} onApply={applyDraft} />
    </CareersPage>
  );
}

const styles = StyleSheet.create({
  titleWide: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 36, color: colors.text },
  titlePhone: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 36, color: colors.text, marginBottom: 2 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', columnGap: space.sm },
  flexPicker: { flexGrow: 1, flexShrink: 1, flexBasis: 140, minWidth: 130, maxWidth: 230 },
  payBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, flexGrow: 1, flexShrink: 1, flexBasis: 150, minWidth: 140, maxWidth: 230, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, backgroundColor: colors.surface, paddingHorizontal: 14, marginBottom: space.lg },
  payBtnText: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.text },
  clearLink: { minHeight: 48, marginBottom: space.lg, paddingHorizontal: space.sm },
  listHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md },
  count: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: colors.textSoft },
  pane: { flex: 1, minWidth: 0, minHeight: 0, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, overflow: 'hidden' },
  paneMsg: { flex: 1, justifyContent: 'center', padding: space.xl },
  openLink: { paddingVertical: 6, paddingHorizontal: 4 },
  skelCard: { backgroundColor: '#FFFFFF', borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, padding: space.lg, gap: 8 },
  listLinks: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, rowGap: space.xs },
  smallLink: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSoft },
  filterBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, backgroundColor: colors.surface, paddingHorizontal: 14 },
  filterText: { fontFamily: fonts.medium, fontSize: 14.5, color: colors.text },
  filterCount: { backgroundColor: colors.primary, borderRadius: 9, minWidth: 18, height: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  filterCountText: { fontFamily: fonts.bold, fontSize: 11, color: '#fff' },
  phoneCount: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xs, marginBottom: space.md, minHeight: 32 },
  talentLink: { minHeight: 36, justifyContent: 'center', paddingHorizontal: space.sm },
});
