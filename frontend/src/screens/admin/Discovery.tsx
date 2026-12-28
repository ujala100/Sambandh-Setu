/**
 * Team console > Global Discovery Intelligence (permissions discovery.view, .edit, .review): the public
 * guides and their editorial workflow, the opportunity engine's topics, the knowledge base and its
 * sources, the crawl, link and Search Console checks, and what each automation may do.
 *
 * The five progress figures are shown apart and never added together: opportunities are not pages,
 * pages are not published pages, and a page in the sitemap is not an indexed page. "Indexed" is shown
 * only from Google's own verdict (Search Console), and as unknown until it is connected. The server
 * checks every permission again.
 */
import React, { useMemo, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  DiscoveryAdminApi, DiscoveryCheck, DiscoveryOverview, DiscoverySearchConsole, GscTotals, DiscoveryPage, DiscoveryPageRow, DiscoveryPageStatus, DiscoveryQuality, DiscoveryTopic, KbEntity, errorMessage,
} from '../../api';
import { useLoad } from '../../hooks/useAsync';
import { colors, fonts, radius, space } from '../../theme';
import { Button, Card, EmptyState, ErrorState, FilterPills, InfoNote, Loading, SelectField, Sheet, TextField, Txt, UnderlineTabs, useToast } from '../../ui';
import { formatDate, timeAgo } from '../../utils/format';

type Tab = 'progress' | 'search' | 'pages' | 'topics' | 'kb' | 'checks' | 'automation';

const n = (v: number | null | undefined) => (v === null || v === undefined ? 'Unknown' : v.toLocaleString('en-IN'));
const mb = (bytes: number) => `${(bytes / 1048576).toLocaleString('en-IN', { maximumFractionDigits: 1 })} MB`;

const PAGE_STATUS: Record<DiscoveryPageStatus, string> = {
  draft: 'Draft', in_review: 'Waiting for review', approved: 'Approved, not published', published: 'Published', needs_update: 'Needs an update (not public)', withdrawn: 'Withdrawn',
};
const TOPIC_STATUS: Record<string, string> = {
  candidate: 'Worth a guide', needs_evidence: 'Needs evidence first', blocked: 'Not written', drafted: 'A guide is being written', covered: 'Covered by a published guide',
  rejected: 'Not worth a guide', merged: 'Merged into another topic',
};
const FROM: Record<string, string> = {
  google: 'Google', bing: 'Bing', duckduckgo: 'DuckDuckGo', yahoo: 'Yahoo', yandex: 'Yandex', chatgpt: 'ChatGPT', perplexity: 'Perplexity', copilot: 'Copilot', gemini: 'Gemini',
  internal: 'From Sambandh itself', direct: 'Direct, or the browser did not say', other: 'Other sites',
};
// IndexNow's documented answers (indexnow.org/documentation).
const INDEXNOW_ANSWER: Record<number, string> = {
  200: 'received', 202: 'received; the key is still being checked', 400: 'the request was malformed', 403: 'the key file was not found or did not match',
  422: 'an address was not on this site', 429: 'too many requests; sent again with the next run',
};
const LEVEL = ['Off or manual', 'Detects and reports', 'Recommends: opens tasks', 'Acts within fixed limits, and records what it did', 'Acts on its own'];
const SENSITIVITY: Record<string, string> = {
  none: '', cultural: 'Culture and communities', religious: 'Religion', legal: 'Law', health: 'Health', adult: 'Adult', tradition: 'Traditional practice', wellbeing: 'Wellbeing',
};

function Line({ label, value, note, last }: { label: string; value: string; note?: string; last?: boolean }) {
  return (
    <View style={[styles.line, last && { borderBottomWidth: 0 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
        <Text style={[styles.body, { flex: 1 }]}>{label}</Text>
        <Text style={[styles.body, styles.value]}>{value}</Text>
      </View>
      {note ? <Text style={[styles.small, { marginTop: 2 }]}>{note}</Text> : null}
    </View>
  );
}

const open = (url: string) => { if (/^https?:\/\//.test(url)) Linking.openURL(url).catch(() => {}); };

export function DiscoveryAdmin({ canEdit, canReview }: { canEdit: boolean; canReview: boolean }) {
  const [tab, setTab] = useState<Tab>('progress');
  return (
    <View style={{ gap: space.lg }}>
      <UnderlineTabs value={tab} onChange={setTab} options={[
        { key: 'progress', label: 'Progress' }, { key: 'search', label: 'Search' }, { key: 'pages', label: 'Guides' }, { key: 'topics', label: 'Topics' },
        { key: 'kb', label: 'Knowledge base' }, { key: 'checks', label: 'Checks' }, { key: 'automation', label: 'Automation' },
      ]} />
      {tab === 'progress' ? <Progress canEdit={canEdit} /> : null}
      {tab === 'search' ? <Search canEdit={canEdit} /> : null}
      {tab === 'pages' ? <Pages canEdit={canEdit} canReview={canReview} /> : null}
      {tab === 'topics' ? <Topics canEdit={canEdit} /> : null}
      {tab === 'kb' ? <Knowledge /> : null}
      {tab === 'checks' ? <Checks /> : null}
      {tab === 'automation' ? <Automation /> : null}
    </View>
  );
}

// ---------------- Progress ----------------

function Progress({ canEdit }: { canEdit: boolean }) {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => DiscoveryAdminApi.overview());
  const [running, setRunning] = useState(false);
  const run = async () => {
    setRunning(true);
    try {
      const r = await DiscoveryAdminApi.run();
      const failed = r.ran.filter((x) => x.status === 'retry' || x.status === 'dead').length;
      toast.show(r.ran.length ? `${r.ran.length} jobs ran${failed ? `, ${failed} will be tried again` : ''}` : 'Nothing was due');
      reload();
    } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setRunning(false); }
  };
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const d = data as DiscoveryOverview;
  const space_ = d.topics.space;
  const views = d.traffic.rows.filter((r) => r.metric.startsWith('view:')).sort((a, b) => b.count - a.count);
  const signups = (k: string) => d.traffic.rows.find((r) => r.metric === k)?.count || 0;
  return (
    <View style={{ gap: space.lg }}>
      <Card>
        <Txt variant="section">Progress toward {d.target % 10000000 === 0 ? `${d.target / 10000000} crore pages (${d.target.toLocaleString('en-US')})` : `${d.target.toLocaleString('en-IN')} pages`}</Txt>
        <Text style={[styles.small, { marginTop: 4, marginBottom: space.sm }]}>
          A capacity the system is built for, not a quota. A page is written only where it helps people with a real question; nothing is padded or multiplied to reach a number. The five figures measure different things and are never added together.
        </Text>
        {d.progress.map((p, i) => <Line key={p.key} label={p.label} value={n(p.value)} note={p.note} last={i === d.progress.length - 1} />)}
        {space_ ? (
          <Text style={[styles.small, { marginTop: space.md }]}>
            The knowledge base allows {space_.space.toLocaleString('en-IN')} combinations of a relationship mode or way of meeting with a place, a language or an occupation ({space_.counts.modes} × {(space_.counts.places + space_.counts.languages + space_.counts.occupations).toLocaleString('en-IN')}). They are counted, not stored, and are not pages: most would only swap a name into the same text.
          </Text>
        ) : null}
      </Card>

      <Card>
        <Txt variant="section">Guides by state</Txt>
        {(Object.keys(PAGE_STATUS) as DiscoveryPageStatus[]).map((s, i, all) => <Line key={s} label={PAGE_STATUS[s]} value={n(d.pages[s] || 0)} last={i === all.length - 1} />)}
      </Card>

      <Card>
        <Txt variant="section">Search engines</Txt>
        <Line label="Google Search Console" value={d.gsc.connected ? 'Connected (read-only)' : 'Not connected'} note={d.gsc.connected ? `${d.gsc.property} · ${d.gsc.account}` : d.gsc.reason} />
        <Line label="Addresses Google inspected" value={d.gsc.connected ? n(d.gsc.inspected) : 'Unknown'} />
        <Line label="Indexed, by Google's own verdict" value={d.gsc.connected ? n(d.gsc.indexed) : 'Unknown'} />
        <Line label="Not indexed, by Google's own verdict" value={d.gsc.connected ? n(d.gsc.notIndexed) : 'Unknown'} />
        <Line label="IndexNow (Bing, Yandex, Seznam, Naver, Yep)" value={d.indexnow.configured ? 'Key set' : 'Not set'}
          note={d.indexnow.last ? `Last run ${new Date(d.indexnow.last.at).toLocaleString('en-IN')}: ${n(d.indexnow.last.sent)} sent${d.indexnow.last.status ? `, answer ${d.indexnow.last.status}${INDEXNOW_ANSWER[d.indexnow.last.status] ? ` (${INDEXNOW_ANSWER[d.indexnow.last.status]})` : ''}` : ', nothing new'}` : 'Not run yet.'} />
        <Line label="Addresses IndexNow received" value={n(d.indexnow.sent)} note="Received is not indexed: each engine decides for itself, and IndexNow reports nothing back." />
        <Line label="Removed addresses IndexNow was told about" value={n(d.indexnow.removed)} />
        <Line label="Guide addresses our crawl check read correctly" value={n(d.crawl.ok)} />
        <Line label="Guide addresses with a crawl problem" value={n(d.crawl.problems)} />
        <Line label="Cited sources that answer" value={n(d.links.ok)} />
        <Line label="Cited sources that refuse automated checks" value={n(d.links.blocked)} note="Often a site's bot protection; the page itself may be fine." />
        <Line label="Cited sources that stopped working" value={n(d.links.broken)} />
        <Line label="Cited sources that show an error page" value={n(d.links.errorPages || 0)} note="The site answers, but with an error page instead of the page cited, often while it is down for a while." last />
        {!d.gsc.connected ? (
          <InfoNote icon="information-circle" style={{ marginTop: space.md }}
            text={`${d.gsc.property ? `The property ${d.gsc.property} is already verified under the owner's Google account; it does not need verifying again. ` : ''}To connect the app (read-only): in Google Cloud, create a service account and enable the Search Console API; in Search Console → Settings → Users and permissions, add the service account's email (Restricted is enough); then set GSC_SERVICE_ACCOUNT (its JSON key) in the Vercel project${d.gsc.property ? '' : ', with GSC_PROPERTY (sc-domain:sambandh.online)'}. Until then, import Search Console's exports under Search. Bing Webmaster Tools has no connection yet.`} />
        ) : null}
      </Card>

      <Card>
        <Txt variant="section">Visits to guides, last 28 days</Txt>
        {views.length ? views.map((r) => <Line key={r.metric} label={FROM[r.metric.slice(5)] || r.metric.slice(5)} value={n(r.count)} />) : <Text style={[styles.small, { marginVertical: space.sm }]}>No visits counted yet.</Text>}
        <Line label="Sign-ups started from a guide" value={n(signups('signup_start'))} />
        <Line label="Sign-ups finished after starting from a guide" value={n(signups('signup_done'))} last />
        <Text style={[styles.small, { marginTop: space.md }]}>
          Counted without cookies or identifiers: only the guide, the day and the kind of place the visit came from. Visits by automated browsers, and from browsers that block scripts, are not counted. Search engine visits are known reliably only from Search Console.
        </Text>
      </Card>

      <Card>
        <Txt variant="section">Recent runs</Txt>
        {d.lastRuns.length ? d.lastRuns.map((r, i) => (
          <Line key={`${r.kind}${r.at}${i}`} label={`${r.kind.replace(/_/g, ' ')} · ${timeAgo(r.at)}`} value={r.status === 'done' ? 'Done' : r.status === 'queued' ? 'Waiting' : r.status === 'running' ? 'Running' : r.status === 'dead' ? 'Failed' : r.status}
            note={r.error ? r.error.slice(0, 200) : undefined} last={i === d.lastRuns.length - 1} />
        )) : <Text style={[styles.small, { marginVertical: space.sm }]}>Nothing has run yet. The checks run every morning (10:30 IST), or now with the button below.</Text>}
        {canEdit ? <Button title="Run the checks now" variant="secondary" size="sm" full={false} onPress={run} loading={running} style={{ alignSelf: 'flex-start', marginTop: space.md }} /> : null}
        {canEdit ? <Text style={[styles.small, { marginTop: 6 }]}>Runs for about 20 seconds; long work, such as the knowledge base import, continues on the next run.</Text> : null}
      </Card>

      <Card tone="soft">
        <Txt variant="section">Crawlers</Txt>
        <Text style={[styles.body, { marginTop: 4 }]}>{d.crawlers.policy}</Text>
      </Card>
    </View>
  );
}

// ---------------- Guides ----------------

const PAGE_FILTERS: { key: 'all' | DiscoveryPageStatus; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'published', label: 'Published' }, { key: 'in_review', label: 'Waiting for review' }, { key: 'approved', label: 'Approved' },
  { key: 'needs_update', label: 'Needs an update' }, { key: 'draft', label: 'Drafts' }, { key: 'withdrawn', label: 'Withdrawn' },
];

// The list comes from the server a page at a time; one row more than a page says whether there is a next page.
const PAGE_ROWS = 100;

function Pages({ canEdit, canReview }: { canEdit: boolean; canReview: boolean }) {
  const [status, setStatus] = useState<'all' | DiscoveryPageStatus>('all');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const { data, error, loading, reload } = useLoad(() => DiscoveryAdminApi.pages(status === 'all' ? undefined : status, { q: search, limit: PAGE_ROWS + 1, offset }), [status, search, offset]);
  const [openRow, setOpenRow] = useState<DiscoveryPageRow | null>(null);
  const rows = (data || []).slice(0, PAGE_ROWS);
  const more = (data || []).length > PAGE_ROWS;
  const pick = (s: 'all' | DiscoveryPageStatus) => { setStatus(s); setOffset(0); };
  return (
    <View style={{ gap: space.lg }}>
      <FilterPills value={status} onChange={pick} options={PAGE_FILTERS} />
      <TextField label="Find a guide" optional placeholder="Words in the title or address" value={query} onChangeText={setQuery} autoCapitalize="none"
        returnKeyType="search" onSubmitEditing={() => { setSearch(query.trim()); setOffset(0); }} onBlur={() => { if (query.trim() !== search) { setSearch(query.trim()); setOffset(0); } }} containerStyle={{ marginBottom: 0 }} />
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !rows.length ? (
        <Card><EmptyState icon="document-text-outline" title="No guides here" text={search ? 'No guide in this state has those words in its title or address.' : 'No guide is in this state.'} /></Card>
      ) : (
        <Card padded={false}>
          {rows.map((p, i) => <PageRow key={p.id} p={p} last={i === rows.length - 1} onPress={() => setOpenRow(p)} />)}
        </Card>
      )}
      {offset > 0 || more ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          {offset > 0 ? <Button title="Previous" variant="ghost" size="sm" full={false} onPress={() => setOffset(Math.max(0, offset - PAGE_ROWS))} /> : null}
          <Text style={styles.small}>Guides {(offset + 1).toLocaleString('en-IN')} to {(offset + rows.length).toLocaleString('en-IN')}</Text>
          {more ? <Button title="Next" variant="ghost" size="sm" full={false} onPress={() => setOffset(offset + PAGE_ROWS)} /> : null}
        </View>
      ) : null}
      <PageSheet row={openRow} onClose={() => setOpenRow(null)} onChanged={reload} canEdit={canEdit} canReview={canReview} />
    </View>
  );
}

function PageRow({ p, last, onPress }: { p: DiscoveryPageRow; last: boolean; onPress: () => void }) {
  const path = p.lang && p.lang !== 'en' ? `/guides/${p.lang}/${p.slug}` : `/guides/${p.slug}`;
  const facts = [
    PAGE_STATUS[p.status] || p.status,
    p.kind === 'hub' ? 'Section introduction' : p.kind === 'policy' ? 'Policy' : null,
    SENSITIVITY[p.sensitivity] ? `${SENSITIVITY[p.sensitivity]}${p.review_required ? ', needs review' : ''}` : null,
    p.quality.blocking ? `${p.quality.blocking} blocking problem${p.quality.blocking === 1 ? '' : 's'}` : null,
    p.quality.warnings ? `${p.quality.warnings} warning${p.quality.warnings === 1 ? '' : 's'}` : null,
    p.edited_by_team ? 'Edited by the team' : null,
  ].filter(Boolean).join('  ·  ');
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ hovered }: any) => [styles.row, !last && styles.border, hovered && { backgroundColor: colors.bgTint }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.name}>{p.title}</Text>
        <Text style={styles.small}>{path}</Text>
        <Text style={styles.small}>{facts}</Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={styles.small}>{p.views28.toLocaleString('en-IN')} visits</Text>
        <Text style={styles.small}>{p.signups28.toLocaleString('en-IN')} sign-ups started</Text>
      </View>
    </Pressable>
  );
}

function QualityList({ q }: { q: DiscoveryQuality }) {
  return (
    <View>
      {q.blocking.map((b, i) => <Text key={`b${i}`} style={[styles.body, { color: colors.danger, marginTop: 4 }]}>{b.text}</Text>)}
      {q.warnings.map((w, i) => <Text key={`w${i}`} style={[styles.small, { marginTop: 4 }]}>{w.text}</Text>)}
      {!q.blocking.length && !q.warnings.length ? <Text style={[styles.small, { marginTop: 4 }]}>Every check passed.</Text> : null}
      {q.metrics ? <Text style={[styles.small, { marginTop: 6 }]}>{q.metrics.words.toLocaleString('en-IN')} words · {q.metrics.sources} sources · {q.metrics.links} links</Text> : null}
    </View>
  );
}

function PageSheet({ row, onClose, onChanged, canEdit, canReview }: { row: DiscoveryPageRow | null; onClose: () => void; onChanged: () => void; canEdit: boolean; canReview: boolean }) {
  return (
    <Sheet visible={!!row} onClose={onClose} title={row ? row.title : 'Guide'} maxWidth={760}>
      <ScrollView style={{ maxHeight: 640 }} keyboardShouldPersistTaps="handled">
        {row ? <PageBody key={row.id} id={row.id} onChanged={onChanged} canEdit={canEdit} canReview={canReview} /> : null}
      </ScrollView>
    </Sheet>
  );
}

function PageBody({ id, onChanged, canEdit, canReview }: { id: string; onChanged: () => void; canEdit: boolean; canReview: boolean }) {
  const toast = useToast();
  const { data, error: loadError, reload } = useLoad(() => DiscoveryAdminApi.page(id), [id], { onFocus: false });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [mode, setMode] = useState<'view' | 'review' | 'withdraw' | 'edit'>('view');
  const [decision, setDecision] = useState<'approve' | 'changes' | 'reject'>('approve');
  const [evidence, setEvidence] = useState('');
  const [reviewer, setReviewer] = useState({ name: '', role: '' });
  const [reason, setReason] = useState('');
  // The content being edited; null while it is the saved content.
  const [json, setJson] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [checked, setChecked] = useState<DiscoveryQuality | null>(null);

  const act = async (key: string, fn: () => Promise<DiscoveryPage>, done: string) => {
    setBusy(key); setError(null);
    try { await fn(); toast.show(done); setMode('view'); setJson(null); setChecked(null); setNote(''); onChanged(); reload(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(null); }
  };

  if (!data) return loadError ? <InfoNote tone="red" icon="alert-circle" text={loadError} /> : <Loading />;
  const p = data;
  const c = p.content || {};
  const text = json ?? JSON.stringify(p.content, null, 2);
  const check = async () => {
    setBusy('check'); setError(null);
    try { setChecked(await DiscoveryAdminApi.check(text)); } catch (e) { setError(errorMessage(e)); } finally { setBusy(null); }
  };
  return (
    <View>
      <Pressable onPress={() => open(`${Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://www.sambandh.online'}${p.path}`)} accessibilityRole="link">
        <Text style={[styles.body, { color: colors.primary }]}>{p.path}</Text>
      </Pressable>
      <Line label="State" value={PAGE_STATUS[p.status] || p.status} note={p.status === 'withdrawn' && p.withdrawn_reason ? `Why: ${p.withdrawn_reason}` : undefined} />
      <Line label="Topic sensitivity" value={SENSITIVITY[p.sensitivity] || 'None'} note={p.review_required ? 'A person reviews it before it is published, and again after every change.' : undefined} />
      <Line label="Version" value={String(p.version)} note={p.edited_by_team ? 'Edited by the team: a newer version written with the code is not applied over it.' : undefined} />
      <Line label="Published" value={p.published_at ? formatDate(p.published_at) : 'Not yet'} />
      <Line label="Last substantive change" value={p.modified_at ? formatDate(p.modified_at) : '—'} />
      <Line label="Review due" value={p.review_due_at ? formatDate(p.review_due_at) : '—'} />
      <Line label="Reviewed" value={p.reviewed_at ? `${formatDate(p.reviewed_at)}${p.reviewer_name ? `, ${p.reviewer_name}` : ''}` : 'No'} last />
      {p.review_note ? <InfoNote icon="document-text-outline" tone="amber" text={p.review_note} style={{ marginTop: space.md }} /> : null}
      {p.blockers.length ? <InfoNote icon="alert-circle" tone="red" title="Cannot be published now" text={p.blockers.join(' ')} style={{ marginTop: space.md }} /> : null}
      {Array.isArray(c.reviewNotes) && c.reviewNotes.length ? (
        <View style={{ marginTop: space.md }}>
          <Text style={styles.label}>For the reviewer (never shown publicly)</Text>
          {c.reviewNotes.map((t: string, i: number) => <Text key={i} style={[styles.body, { marginTop: 2 }]}>• {t}</Text>)}
        </View>
      ) : null}

      <Text style={styles.label}>Checks</Text>
      <QualityList q={p.quality} />

      {p.links.length ? (
        <>
          <Text style={styles.label}>Cited sources</Text>
          {(c.sources || []).map((s: { url: string; title: string }) => {
            const l = p.links.find((x) => x.url === s.url);
            return (
              <Pressable key={s.url} onPress={() => open(s.url)} accessibilityRole="link" style={{ marginTop: 4 }}>
                <Text style={styles.body}>{s.title}</Text>
                <Text style={styles.small}>{l ? `${l.state === 'ok' ? 'Answers' : l.state === 'blocked' ? 'Refuses automated checks' : l.state === 'broken' ? `Broken (${l.detail?.status})` : l.state === 'soft_error' ? `Shows an error page: ${l.detail?.shown}` : 'Could not be reached'} · checked ${timeAgo(l.checked_at)}` : 'Not checked yet'}</Text>
              </Pressable>
            );
          })}
        </>
      ) : null}
      {p.checks.length ? (
        <>
          <Text style={styles.label}>Crawl and search</Text>
          {p.checks.map((k) => (
            <Text key={`${k.source}${k.url}`} style={[styles.small, { marginTop: 2 }]}>
              {k.source === 'crawl' ? 'Crawl check' : k.source === 'gsc' ? 'Google' : 'Google search'}: {k.state === 'ok' ? 'fine' : k.state.replace(/_/g, ' ')}{k.detail?.issues?.length ? ` — ${k.detail.issues.join('; ')}` : ''}{k.detail?.impressions !== undefined ? ` — ${k.detail.impressions} impressions, ${k.detail.clicks} clicks` : ''} · {timeAgo(k.checked_at)}
            </Text>
          ))}
        </>
      ) : null}

      {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginTop: space.md }} /> : null}

      {mode === 'view' ? (
        <View style={styles.actions}>
          {canReview && p.status !== 'published' && p.status !== 'withdrawn' ? <Button title="Review" size="sm" full={false} onPress={() => { setMode('review'); setDecision('approve'); }} /> : null}
          {canReview && p.status !== 'published' ? <Button title="Publish" variant="secondary" size="sm" full={false} loading={busy === 'publish'} onPress={() => act('publish', () => DiscoveryAdminApi.publish(p.id), 'Published')} /> : null}
          {canReview && p.status === 'published' ? <Button title="Withdraw" variant="ghost" size="sm" full={false} onPress={() => setMode('withdraw')} /> : null}
          {canEdit ? <Button title="Edit the content" variant="ghost" size="sm" full={false} onPress={() => setMode('edit')} /> : null}
        </View>
      ) : null}

      {mode === 'review' ? (
        <View style={{ marginTop: space.lg }}>
          <SelectField label="Decision" value={decision} onChange={(v) => setDecision(v as typeof decision)} options={[
            { value: 'approve', label: 'Approve', description: 'Every statement checked against its source; it can be published.' },
            { value: 'changes', label: 'Send back for changes', description: 'It goes back to draft.' },
            { value: 'reject', label: 'Reject', description: 'It goes back to draft with your reasons.' },
          ]} />
          <TextField label="What you checked" value={evidence} onChangeText={(t) => setEvidence(t.slice(0, 2000))} multiline counter={2000}
            helper="The sources, facts and wording you relied on. At least 20 characters. Kept in the audit log." />
          {decision === 'approve' ? (
            <>
              <TextField label="Reviewer's name as shown on the page" value={reviewer.name} onChangeText={(t) => setReviewer((r) => ({ ...r, name: t.slice(0, 80) }))}
                helper="The page says 'Reviewed by' this name. Leave empty to use your account's name." optional />
              <TextField label="Reviewer's role or qualification" value={reviewer.role} onChangeText={(t) => setReviewer((r) => ({ ...r, role: t.slice(0, 80) }))} optional
                helper="For example: Advocate, Delhi High Court; or Senior editor. Only what is true." />
            </>
          ) : null}
          <View style={styles.actions}>
            <Button title="Record the review" size="sm" full={false} disabled={evidence.trim().length < 20} loading={busy === 'review'}
              onPress={() => act('review', () => DiscoveryAdminApi.review(p.id, { decision, evidence: evidence.trim(), reviewerName: reviewer.name.trim() || undefined, reviewerRole: reviewer.role.trim() || undefined }), 'Review recorded')} />
            <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => setMode('view')} />
          </View>
        </View>
      ) : null}

      {mode === 'withdraw' ? (
        <View style={{ marginTop: space.lg }}>
          <TextField label="Why it is withdrawn" value={reason} onChangeText={(t) => setReason(t.slice(0, 300))} counter={300} multiline helper="Kept in the audit log. The address answers 'not found' and leaves the sitemap." />
          <View style={styles.actions}>
            <Button title="Withdraw the guide" variant="danger" size="sm" full={false} disabled={reason.trim().length < 5} loading={busy === 'withdraw'}
              onPress={() => act('withdraw', () => DiscoveryAdminApi.withdraw(p.id, reason.trim()), 'Withdrawn')} />
            <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => setMode('view')} />
          </View>
        </View>
      ) : null}

      {mode === 'edit' ? (
        <View style={{ marginTop: space.lg }}>
          <Text style={styles.small}>The page as JSON. Keep the slug. A published page that fails a check after your change leaves the public site until it is fixed; a sensitive page needs a new review.</Text>
          <TextInput value={text} onChangeText={(t) => { setJson(t); setChecked(null); }} multiline autoCapitalize="none" autoCorrect={false} spellCheck={false}
            style={[styles.code, Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)]} accessibilityLabel="Page content as JSON" />
          <TextField label="What changed" value={note} onChangeText={(t) => setNote(t.slice(0, 300))} counter={300} optional />
          {checked ? <View style={{ marginBottom: space.md }}><Text style={styles.label}>Result of the checks</Text><QualityList q={checked} /></View> : null}
          <View style={styles.actions}>
            <Button title="Check" variant="secondary" size="sm" full={false} loading={busy === 'check'} onPress={check} />
            <Button title="Save as a new version" size="sm" full={false} loading={busy === 'save'} onPress={() => act('save', () => DiscoveryAdminApi.save(p.id, text, note.trim()), 'Saved')} />
            <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => { setMode('view'); setJson(null); setChecked(null); }} />
          </View>
        </View>
      ) : null}

      {p.revisions.length ? (
        <>
          <Text style={styles.label}>Versions</Text>
          {p.revisions.map((r) => <Text key={r.version} style={[styles.small, { marginTop: 2 }]}>Version {r.version} · {formatDate(r.created_at)}{r.change_note ? ` · ${r.change_note}` : ''}</Text>)}
        </>
      ) : null}
    </View>
  );
}

// ---------------- Topics ----------------

const TOPIC_FILTERS = ['candidate', 'needs_evidence', 'covered', 'drafted', 'blocked', 'rejected'] as const;

function Topics({ canEdit }: { canEdit: boolean }) {
  const toast = useToast();
  const [status, setStatus] = useState<(typeof TOPIC_FILTERS)[number]>('candidate');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const { data, error, loading, reload } = useLoad(() => DiscoveryAdminApi.topics({ status, q: query, limit: 50, offset }), [status, query, offset]);
  const decide = async (t: DiscoveryTopic, decision: 'rejected' | 'candidate') => {
    try { await DiscoveryAdminApi.decideTopic({ key: t.key, decision }); toast.show(decision === 'rejected' ? 'Marked as not worth a guide' : 'Back among the candidates'); reload(); }
    catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  const counts = data?.summary.byStatus || {};
  return (
    <View style={{ gap: space.lg }}>
      <Text style={styles.body}>
        Topics are opportunities, not pages. Single topics come from the owner’s lists. A combination (a way of meeting in a city, marriage customs in a state) needs evidence first: queries people really type, from Search Console, and facts that differ there. Communities and religious traditions are never written about without reviewed sources and a review by people from them.
      </Text>
      <FilterPills value={status} onChange={(k) => { setStatus(k); setOffset(0); }} options={TOPIC_FILTERS.map((s) => ({ key: s, label: `${TOPIC_STATUS[s]} (${(counts[s] || 0).toLocaleString('en-IN')})` }))} />
      <View style={styles.search}>
        <Ionicons name="search" size={16} color={colors.faint} />
        <TextInput value={q} onChangeText={setQ} onSubmitEditing={() => { setQuery(q.trim()); setOffset(0); }} placeholder="Search topics, press Enter" placeholderTextColor={colors.faint}
          style={[styles.searchInput, Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)]} accessibilityLabel="Search topics" returnKeyType="search" />
      </View>
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data?.topics.length ? (
        <Card><EmptyState icon="compass-outline" title="No topics here" text={query ? 'No topic matches that search.' : 'The opportunity engine has found none in this state yet. It runs every morning.'} /></Card>
      ) : (
        <Card padded={false}>
          {data.topics.map((t, i) => (
            <View key={t.key} style={[styles.row, i < data.topics.length - 1 && styles.border]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.name}>{t.title}</Text>
                <Text style={styles.small}>{[t.hub, SENSITIVITY[t.sensitivity], t.page_slug ? `/guides/${t.page_slug}` : null].filter(Boolean).join('  ·  ')}</Text>
                {t.blocked_reason ? <Text style={styles.small}>{t.blocked_reason}</Text> : null}
                {t.evidence?.impressions ? <Text style={styles.small}>{t.evidence.impressions} impressions in Google for: {(t.evidence.queries || []).join(', ')}</Text> : null}
              </View>
              {canEdit && t.status === 'candidate' ? <Button title="Not worth a guide" variant="ghost" size="sm" full={false} onPress={() => decide(t, 'rejected')} /> : null}
              {canEdit && t.status === 'rejected' ? <Button title="Back to candidates" variant="ghost" size="sm" full={false} onPress={() => decide(t, 'candidate')} /> : null}
            </View>
          ))}
        </Card>
      )}
      {data && (offset > 0 || data.topics.length === 50) ? (
        <View style={styles.actions}>
          {offset > 0 ? <Button title="Previous" variant="ghost" size="sm" full={false} onPress={() => setOffset(Math.max(0, offset - 50))} /> : null}
          {data.topics.length === 50 ? <Button title="Next" variant="ghost" size="sm" full={false} onPress={() => setOffset(offset + 50)} /> : null}
        </View>
      ) : null}
    </View>
  );
}

// ---------------- Knowledge base ----------------

const KIND: Record<string, string> = {
  country: 'Countries', admin1: 'States and first-level divisions', admin2: 'Districts and second-level divisions', city: 'Cities (15,000 people or more)', continent: 'Continents',
  admin3: 'Subdistricts in India (tehsils, taluks, mandals)', town: 'Towns in India (under 15,000 people, by GeoNames)', locality: 'Localities and parts of cities in India', region: 'Named regions and coasts in India',
  languoid: 'Languages linked to India (Glottolog)', dialect: 'Dialects of those languages (Glottolog)', language_family: 'Language families (Glottolog)',
  isco_group: 'ISCO-08 occupation groups', occupation: 'ESCO occupations', relationship_mode: 'Relationship modes', discovery_method: 'Ways of meeting', astrology_concept: 'Astrology concepts',
  tradition: 'Religious traditions (research subjects)', community: 'Communities (research subjects)', language: 'Languages', interest: 'Interests', pen_topic: 'Pen topics',
  event_type: 'Event types', career_level: 'Career levels', industry: 'Industries', profession_focus: 'Professions in focus',
};
const ENTITY_STATUS: Record<string, string> = { sourced: 'as the source records it', reviewed: 'checked by a person', research_pending: 'names only, nothing claimed', retired: 'retired' };

function Knowledge() {
  const { data, error, loading, reload } = useLoad(() => DiscoveryAdminApi.kb());
  const [q, setQ] = useState('');
  const [found, setFound] = useState<KbEntity[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const search = async () => {
    setSearchError(null);
    try { setFound(q.trim() ? await DiscoveryAdminApi.entities({ q: q.trim() }) : null); } catch (e) { setSearchError(errorMessage(e)); }
  };
  const kinds = useMemo(() => {
    const m = new Map<string, { kind: string; total: number; parts: string[] }>();
    for (const k of data?.kinds || []) {
      const e = m.get(k.kind) || { kind: k.kind, total: 0, parts: [] };
      e.total += k.count; e.parts.push(`${k.count.toLocaleString('en-IN')} ${ENTITY_STATUS[k.status] || k.status}`);
      m.set(k.kind, e);
    }
    return [...m.values()].sort((a, b) => b.total - a.total);
  }, [data]);
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const d = data!;
  return (
    <View style={{ gap: space.lg }}>
      <Card>
        <Txt variant="section">Imports</Txt>
        <Text style={[styles.small, { marginTop: 4, marginBottom: space.sm }]}>Knowledge files bundled with the code, imported a little at a time by the daily run, each from where it stopped.</Text>
        {d.imports.map((f, i) => (
          <Line key={f.file} label={f.file.replace(/\.json$/, '')} last={i === d.imports.length - 1}
            value={f.total === null ? 'Not started' : f.status === 'done' ? `${f.done.toLocaleString('en-IN')} imported` : `${f.done.toLocaleString('en-IN')} of ${f.total.toLocaleString('en-IN')}`}
            note={f.lastError ? `Last error: ${f.lastError}` : f.updatedAt ? `${f.status === 'done' ? 'Finished' : 'Last batch'} ${timeAgo(f.updatedAt)}` : undefined} />
        ))}
      </Card>
      <Card>
        <Txt variant="section">India</Txt>
        <Line label="States and union territories" value={n(d.india.states)} />
        <Line label="Districts" value={n(d.india.districts)} />
        <Line label="Cities and towns of 15,000 people or more" value={n(d.india.cities)} />
        {d.india.subdistricts ? <Line label="Subdistricts (tehsils, taluks, mandals)" value={n(d.india.subdistricts)} /> : null}
        {d.india.towns ? <Line label="Towns under 15,000 people with a GeoNames population" value={n(d.india.towns)} /> : null}
        {d.india.localities ? <Line label="Localities and parts of cities" value={n(d.india.localities)} /> : null}
        {d.india.regions ? <Line label="Named regions and coasts" value={n(d.india.regions)} /> : null}
        {d.india.languages ? <Line label="Languages Glottolog links to India" value={n(d.india.languages)} note={`${n(d.india.dialects || 0)} dialects under them, in ${n(d.india.languageFamilies || 0)} families. Facts only; no topic is made from them.`} /> : null}
        <Line label="Villages" value="Not imported" note="They need the Local Government Directory (a data.gov.in key, or a bulk download), which the owner arranges." last />
      </Card>
      {d.storage ? (
        <Card>
          <Txt variant="section">Storage</Txt>
          <Text style={[styles.small, { marginTop: 4, marginBottom: space.sm }]}>Measured by the database now, indexes included. The whole knowledge base with its topics took about 35 MB in a local test.</Text>
          <Line label="The whole database" value={mb(d.storage.databaseBytes)} />
          <Line label="Knowledge base" value={mb(d.storage.kbBytes)} />
          <Line label="Topics" value={mb(d.storage.topicsBytes)} last />
        </Card>
      ) : null}
      <Card>
        <Txt variant="section">Everything, by kind · {n(d.total)}</Txt>
        {kinds.map((k, i) => <Line key={k.kind} label={KIND[k.kind] || k.kind} value={n(k.total)} note={k.parts.join(', ')} last={i === kinds.length - 1} />)}
      </Card>
      <Card>
        <Txt variant="section">Look something up</Txt>
        <View style={[styles.search, { marginTop: space.sm }]}>
          <Ionicons name="search" size={16} color={colors.faint} />
          <TextInput value={q} onChangeText={setQ} onSubmitEditing={search} placeholder="A place, an occupation, a mode... press Enter" placeholderTextColor={colors.faint}
            style={[styles.searchInput, Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)]} accessibilityLabel="Search the knowledge base" returnKeyType="search" />
        </View>
        {searchError ? <InfoNote tone="red" icon="alert-circle" text={searchError} style={{ marginTop: space.md }} /> : null}
        {found ? (found.length ? found.slice(0, 50).map((e) => (
          <View key={e.key} style={[styles.line]}>
            <Text style={[styles.body, { color: colors.text }]}>{e.name}{e.names?.length ? <Text style={styles.small}>  ·  {e.names.slice(0, 4).map((x: any) => (Array.isArray(x) ? x[1] : typeof x === 'string' ? x : x.name)).join(', ')}</Text> : null}</Text>
            <Text style={styles.small}>{KIND[e.kind] || e.kind} · {e.key}{e.attributes?.population ? ` · population ${Number(e.attributes.population).toLocaleString('en-IN')} (GeoNames)` : ''} · {ENTITY_STATUS[e.status] || e.status}</Text>
          </View>
        )) : <Text style={[styles.small, { marginTop: space.md }]}>Nothing matches.</Text>) : null}
      </Card>
      <Card>
        <Txt variant="section">Source register</Txt>
        {d.sources.map((s, i) => (
          <View key={s.id} style={[styles.line, i === d.sources.length - 1 && { borderBottomWidth: 0 }]}>
            <Pressable onPress={() => open(s.url)} accessibilityRole={/^https?:/.test(s.url) ? 'link' : undefined}>
              <Text style={[styles.body, { color: colors.text }]}>{s.title}</Text>
            </Pressable>
            <Text style={styles.small}>{[s.publisher, s.licence, s.geography].filter(Boolean).join(' · ')}</Text>
            <Text style={styles.small}>
              {s.review_status === 'not_retrieved' ? 'Not retrieved yet' : s.review_status === 'reviewed' ? 'Reviewed' : 'Not reviewed yet'}{s.retrieved_at ? ` · retrieved ${formatDate(s.retrieved_at)}` : ''} · used for: {s.used_for}
            </Text>
            {s.notes ? <Text style={styles.small}>{s.notes}</Text> : null}
          </View>
        ))}
      </Card>
    </View>
  );
}

// ---------------- Checks ----------------

const CHECK_SOURCES: { key: 'crawl' | 'link' | 'gsc' | 'gsc_perf'; label: string }[] = [
  { key: 'crawl', label: 'Crawl' }, { key: 'link', label: 'Cited sources' }, { key: 'gsc', label: 'Google indexing' }, { key: 'gsc_perf', label: 'Google search' },
];

function Checks() {
  const [source, setSource] = useState<'crawl' | 'link' | 'gsc' | 'gsc_perf'>('crawl');
  const { data, error, loading, reload } = useLoad(() => DiscoveryAdminApi.checks(source), [source]);
  const describe = (c: DiscoveryCheck) => {
    const d = c.detail || {};
    if (c.source === 'crawl') return c.state === 'ok' ? 'Read correctly' : (d.issues || []).join('; ');
    if (c.source === 'link') return `${c.state === 'ok' ? 'Answers' : c.state === 'blocked' ? 'Refuses automated checks' : c.state === 'broken' ? 'Broken' : c.state === 'soft_error' ? `Shows an error page, "${d.shown}"` : 'Could not be reached'}${d.status ? ` (${d.status})` : ''}${d.fails ? `, failed ${d.fails} times in a row` : ''} · cited on ${(d.pages || []).join(', ')}`;
    if (c.source === 'gsc') return `${c.state === 'indexed' ? 'Indexed' : c.state === 'not_indexed' ? 'Not indexed' : c.state}${d.coverageState ? `: ${d.coverageState}` : ''}`;
    return `${d.impressions ?? 0} impressions · ${d.clicks ?? 0} clicks · position ${d.position ? Number(d.position).toFixed(1) : '—'}`;
  };
  return (
    <View style={{ gap: space.lg }}>
      <FilterPills value={source} onChange={setSource} options={CHECK_SOURCES} />
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data?.length ? (
        <Card><EmptyState icon="pulse-outline" title="No results yet" text={source.startsWith('gsc') ? 'Search Console is not connected, or has not been read yet.' : 'The checks have not run yet. They run every morning, or from Progress → Run the checks now.'} /></Card>
      ) : (
        <Card padded={false}>
          {data.map((c, i) => (
            <View key={c.url} style={[styles.row, i < data.length - 1 && styles.border]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.body, { color: ['ok', 'indexed', 'measured'].includes(c.state) ? colors.text : c.state === 'blocked' ? colors.muted : colors.danger }]} numberOfLines={2}>
                  {c.source === 'link' ? c.url.replace(/^https?:\/\//, '') : c.url.replace(/^https?:\/\/[^/]+/, '') || c.url}
                </Text>
                <Text style={styles.small}>{describe(c)}</Text>
              </View>
              <Text style={styles.small}>{timeAgo(c.checked_at)}</Text>
            </View>
          ))}
        </Card>
      )}
    </View>
  );
}

// ---------------- Search (Search Console) ----------------

const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${(v * 100).toLocaleString('en-IN', { maximumFractionDigits: 1 })}%`);
const pos = (v: number | null | undefined) => (v === null || v === undefined ? '—' : v.toLocaleString('en-IN', { maximumFractionDigits: 1 }));
const totalsLine = (t: GscTotals) => `${n(t.clicks)} clicks · ${n(t.impressions)} impressions · CTR ${pct(t.ctr)} · position ${pos(t.position)}`;

/** A zip file chosen in the browser, as base64. The console's import runs on the web only. */
const pickZip = (): Promise<{ name: string; data: string } | null> => new Promise((resolve) => {
  if (Platform.OS !== 'web' || typeof document === 'undefined') { resolve(null); return; }
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.zip,application/zip';
  input.onchange = () => {
    const f = input.files && input.files[0];
    if (!f) { resolve(null); return; }
    const reader = new FileReader();
    reader.onload = () => resolve({ name: f.name, data: String(reader.result).replace(/^data:[^,]*,/, '') });
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(f);
  };
  input.click();
});

function Search({ canEdit }: { canEdit: boolean }) {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => DiscoveryAdminApi.searchConsole());
  const [busy, setBusy] = useState(false);
  const importFile = async () => {
    const file = await pickZip();
    if (!file) return;
    setBusy(true);
    try {
      const r = await DiscoveryAdminApi.importSearchConsole(file.name, file.data);
      toast.show(r.duplicate ? 'This export was already imported' : r.kind === 'coverage' ? 'Indexing export imported' : 'Performance export imported');
      reload();
    } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const d = data as DiscoverySearchConsole;
  const p = d.performance;
  const c = d.coverage;
  return (
    <View style={{ gap: space.lg }}>
      <Card>
        <Txt variant="section">Google Search Console</Txt>
        <Line label="Property" value={d.property || 'Not set'} note={d.ownership || 'GSC_PROPERTY is not set in the Vercel project.'} />
        <Line label="The app's own connection (read-only API)" value={d.api.connected ? 'Connected' : 'Not connected'} note={d.api.connected ? d.api.account : d.api.reason} last />
        <Text style={[styles.small, { marginTop: space.md }]}>
          Until the app is connected, Google’s figures come from exports: in Search Console open Performance (or Indexing → Pages), choose Export → Download CSV, and import the zip file here. Each import is kept, so later exports show the trend.
        </Text>
        {canEdit && Platform.OS === 'web' ? (
          <Button title="Import a Search Console export" variant="secondary" size="sm" full={false} onPress={importFile} loading={busy} style={{ alignSelf: 'flex-start', marginTop: space.md }} />
        ) : null}
      </Card>

      {p ? (
        <Card>
          <Txt variant="section">Google Search performance</Txt>
          <Text style={[styles.small, { marginBottom: space.sm }]}>{p.start} to {p.end}{p.searchType ? ` · ${p.searchType}` : ''} · imported {formatDate(p.importedAt)}</Text>
          <Line label="All searches" value={totalsLine(p)} />
          <Line label="Branded queries (Sambandh and its misspellings)" value={totalsLine(p.branded)} />
          <Line label="Non-branded queries" value={totalsLine(p.nonBranded)} note={p.nonBranded.impressions ? undefined : 'None among the queries Google listed: people find the site by its name so far.'} />
          <Line label="Impressions from queries Google does not list" value={n(p.unlistedImpressions)} note="Google leaves out rare queries to protect searchers' privacy, so they cannot be counted as branded or not." />
          <Line label={`Last ${p.trend.recent.days} days`} value={totalsLine(p.trend.recent)} />
          <Line label={`The ${p.trend.before.days} days before`} value={totalsLine(p.trend.before)} last />
        </Card>
      ) : (
        <Card><EmptyState icon="search-outline" title="No performance export yet" text="Import Search Console's Performance export to see clicks, impressions and queries here." /></Card>
      )}

      {p && p.queries.length ? (
        <Card padded={false}>
          <View style={styles.rowCol}><Txt variant="section">Queries Google listed</Txt></View>
          {p.queries.map((q, i) => (
            <View key={q.query} style={[styles.row, i < p.queries.length - 1 && styles.border]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.body} numberOfLines={2}>{q.query}</Text>
                <Text style={styles.small}>{q.branded ? 'Branded' : 'Not branded'} · position {pos(q.position)}</Text>
              </View>
              <Text style={styles.small}>{n(q.impressions)} impressions · {n(q.clicks)} clicks</Text>
            </View>
          ))}
        </Card>
      ) : null}

      {p ? (
        <Card>
          <Txt variant="section">Pages, countries and devices</Txt>
          {p.pages.map((r) => <Line key={r.page} label={r.page.replace(/^https?:\/\/[^/]+/, '') || '/'} value={`${n(r.impressions)} impressions · ${n(r.clicks)} clicks`} />)}
          {p.countries.slice(0, 8).map((r) => <Line key={r.country} label={r.country} value={`${n(r.impressions)} impressions · ${n(r.clicks)} clicks`} />)}
          {p.devices.map((r, i) => <Line key={r.device} label={r.device} value={`${n(r.impressions)} impressions · ${n(r.clicks)} clicks`} last={i === p.devices.length - 1} />)}
        </Card>
      ) : null}

      {p ? (
        <Card>
          <Txt variant="section">Searches no guide answers yet</Txt>
          {d.gaps.length ? d.gaps.map((g, i) => <Line key={g.query} label={g.query} value={`${n(g.impressions)} impressions`} last={i === d.gaps.length - 1} />)
            : <Text style={[styles.small, { marginTop: space.sm }]}>None among the non-branded queries Google listed.</Text>}
        </Card>
      ) : null}

      <Card>
        <Txt variant="section">Indexing, by Google’s Coverage report</Txt>
        {c ? (
          <>
            <Text style={[styles.small, { marginBottom: space.sm }]}>Data to {c.end} · imported {formatDate(c.importedAt)} · the whole site, not per guide</Text>
            <Line label="Indexed" value={n(c.indexed)} />
            <Line label="Not indexed" value={n(c.notIndexed)} last={!c.reasons.length} />
            {c.reasons.map((r, i) => <Line key={r.reason} label={`Not indexed: ${r.reason}`} value={n(r.pages)} note={r.validation ? `Validation: ${r.validation}` : undefined} last={i === c.reasons.length - 1} />)}
            <Text style={[styles.small, { marginTop: space.md }]}>The export gives counts only. Which addresses are affected is listed in Search Console under Indexing → Pages, by reason.</Text>
          </>
        ) : <Text style={[styles.small, { marginTop: space.sm }]}>No indexing export imported yet.</Text>}
      </Card>

      {d.imports.length ? (
        <Card>
          <Txt variant="section">Imports</Txt>
          {d.imports.map((im, i) => <Line key={im.id} label={`${im.kind === 'coverage' ? 'Indexing' : 'Performance'}: ${im.start_date || '?'} to ${im.end_date || '?'}`} value={formatDate(im.imported_at)} note={im.filename || undefined} last={i === d.imports.length - 1} />)}
        </Card>
      ) : null}
    </View>
  );
}

// ---------------- Automation ----------------

function Automation() {
  const { data, error, loading, reload } = useLoad(() => DiscoveryAdminApi.overview());
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  return (
    <View style={{ gap: space.lg }}>
      <Text style={styles.body}>What each automation may do on its own. Nothing acts at level 4; sensitive pages, payments and anything about a person always need a person.</Text>
      <Card padded={false}>
        {data!.automations.map((a, i) => (
          <View key={a.key} style={[styles.rowCol, i < data!.automations.length - 1 && styles.border]}>
            <Text style={styles.name}>{a.name}</Text>
            <Text style={[styles.small, { color: colors.text }]}>Level {a.level}: {LEVEL[a.level] || ''}</Text>
            <Text style={[styles.body, { marginTop: 2 }]}>{a.what}</Text>
            <Text style={styles.small}>Limits: {a.limits}</Text>
          </View>
        ))}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.textSoft },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  name: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  value: { color: colors.text, textAlign: 'right', flexShrink: 1, fontFamily: fonts.semibold },
  label: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text, marginTop: space.lg, marginBottom: 4 },
  line: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  rowCol: { paddingHorizontal: 16, paddingVertical: 12, gap: 2 },
  border: { borderBottomWidth: 1, borderBottomColor: colors.border },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: space.md },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, paddingHorizontal: 12, height: 46 },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: colors.text, height: 44 },
  code: {
    minHeight: 320, maxHeight: 520, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, padding: 12, marginVertical: space.md,
    fontFamily: Platform.OS === 'web' ? 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' : undefined, fontSize: 12.5, lineHeight: 18, color: colors.text, backgroundColor: '#fff',
  },
});
