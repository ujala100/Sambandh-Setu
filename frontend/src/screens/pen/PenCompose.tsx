import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ApiError, errorMessage } from '../../api';
import { useLayout } from '../../hooks/useLayout';
import { colors, fonts, radius, space } from '../../theme';
import { Button, CheckRow, Chip, ConfirmDialog, EmptyState, InfoNote, Loading, RadioRow, SelectField, Sheet, TextField, useToast } from '../../ui';
import { formatDate, formatTime, timeAgo } from '../../utils/format';
import { PenMarkdown, serif } from '../../pen/Markdown';
import { PenApi, PenConfig, PenDraftInput, PenEditor, PenRevision, penRoute } from '../../pen/api';
import { labelOf, usePen, usePenConfig } from '../../pen/session';
import { CARD_KINDS, PenDesign, PenFrame, PenHeading, TextChoices, VERSE_KINDS, penStyles } from '../../pen/ui';
import { CARD_CHARS, DESIGNS, pen, plainLength } from '../../pen/theme';

type Form = Required<Pick<PenDraftInput, 'kind' | 'title' | 'body' | 'summary' | 'language' | 'topics' | 'themes' | 'audience' | 'selected' | 'indexConsent' | 'responses' | 'ownership' | 'sourceCredit' | 'aiAssistance'>> & { template: string | null };

const EMPTY: Form = {
  kind: 'post', title: '', body: '', summary: '', language: 'en', topics: [], themes: [], template: null, audience: 'members', selected: [], indexConsent: false,
  responses: 'everyone', ownership: 'original', sourceCredit: '', aiAssistance: 'none',
};
const PUBLIC = ['public', 'public_indexed'];
const CREDIT_REQUIRED = ['permission', 'quoted'];
const TEXT_FIELDS: (keyof Form)[] = ['title', 'body', 'summary', 'topics', 'themes'];

const fromEditor = (e: PenEditor): Form => ({
  kind: e.kind, title: e.title, body: e.body, summary: e.summary, language: e.language, topics: e.topics, themes: e.themes || [], template: e.template, audience: e.audience,
  selected: e.selected, indexConsent: e.indexConsent, responses: e.responses, ownership: e.ownership, sourceCredit: e.sourceCredit, aiAssistance: e.aiAssistance,
});

/** Same normalisation as the server: lowercase, words joined by hyphens, letters and numbers only. */
const topicOf = (raw: string) => raw.normalize('NFKC').trim().replace(/^#+/, '').toLowerCase().replace(/[\s_]+/g, '-')
  .replace(/[^\p{L}\p{M}\p{N}-]+/gu, '').replace(/-+/g, '-').replace(/^-|-$/g, '');

/**
 * Writing on Pen. Drafts save themselves a moment after you stop typing; published work changes only
 * when you press "Save changes" (each change keeps a revision). Co-authors edit the text only.
 */
export function PenCompose({ route, navigation }: any) {
  return (
    <PenFrame title="Write" back="PenMine" maxWidth={1100} variant="center">
      <Composer route={route} navigation={navigation} />
    </PenFrame>
  );
}

function Composer({ route, navigation }: any) {
  const session = usePen();
  const cfg = usePenConfig();
  const toast = useToast();
  const { wide } = useLayout();
  const [id, setId] = useState<string | null>(route.params?.id || null);
  const [ed, setEd] = useState<PenEditor | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState<{ state: 'idle' | 'saving' | 'saved' | 'error'; at?: string; message?: string }>({ state: 'idle' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<'write' | 'preview'>('write');
  const [sheet, setSheet] = useState<null | 'kind' | 'audience' | 'schedule' | 'revisions' | 'contributors'>(null);
  const [confirm, setConfirm] = useState<null | 'delete' | 'unpublish'>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const dirty = useRef(false);
  const timer = useRef<any>(null);
  const saving = useRef<Promise<PenEditor | null> | null>(null);
  const formRef = useRef<Form | null>(form);
  formRef.current = form;
  const idRef = useRef<string | null>(id);

  // Load the draft, or start a new one with the member's defaults.
  useEffect(() => {
    let live = true;
    // After the first autosave the address gains the new draft's id: nothing to load then.
    if (route.params?.id && route.params.id === idRef.current && formRef.current) return;
    if (route.params?.id) {
      idRef.current = route.params.id;
      PenApi.edit(route.params.id).then((e) => { if (live) { setEd(e); setForm(fromEditor(e)); } }).catch((e) => { if (live) setLoadError(errorMessage(e)); });
    } else if (session.profile && !form) {
      // "Share a moment", "Dedicate something" and the other shortcuts on Pen's home start with a kind.
      const kind = typeof route.params?.kind === 'string' && /^[a-z_]{2,40}$/.test(route.params.kind) ? route.params.kind : EMPTY.kind;
      setForm({ ...EMPTY, kind, audience: session.profile.defaultAudience || 'members', responses: session.profile.defaultResponses || 'everyone' });
      if (route.params?.pick) setSheet('kind');
    }
    return () => { live = false; };
  }, [route.params?.id, session.profile?.handle]);

  const role = ed?.role || 'author';
  const live = ed?.status === 'published' || ed?.status === 'scheduled';
  const liveRef = useRef(live);
  liveRef.current = live;
  const removed = ed?.status === 'removed';
  const verse = !!form && VERSE_KINDS.includes(form.kind);
  const cardKinds = cfg?.cardKinds || CARD_KINDS;
  const designable = !!form && cardKinds.includes(form.kind);

  const payload = useCallback((f: Form): PenDraftInput => {
    const all: PenDraftInput = { ...f, template: (cfg?.cardKinds || CARD_KINDS).includes(f.kind) ? f.template : null };
    if (role === 'coauthor') return Object.fromEntries(TEXT_FIELDS.map((k) => [k, (f as any)[k]])) as PenDraftInput;
    // An audience the server would refuse yet (search indexing without consent) waits until it is confirmed.
    if (all.audience === 'public_indexed' && !all.indexConsent) { delete all.audience; delete all.indexConsent; }
    return all;
  }, [role, cfg]);

  /** Saves now (creates the draft the first time). Returns the editor view, or null on failure. */
  const saveNow = useCallback(async (f: Form | null = formRef.current): Promise<PenEditor | null> => {
    if (!f) return null;
    clearTimeout(timer.current);
    if (saving.current) await saving.current.catch(() => null);
    const run = (async () => {
      setStatus({ state: 'saving' });
      try {
        const e = idRef.current ? await PenApi.update(idRef.current, payload(f)) : await PenApi.create(payload(f));
        if (!idRef.current) { idRef.current = e.id; setId(e.id); navigation.setParams({ id: e.id }); }
        dirty.current = false;
        setEd((old) => ({ ...e, role: old?.role || e.role }));
        setErrors({});
        setStatus({ state: 'saved', at: new Date().toISOString() });
        return e;
      } catch (err) {
        if (session.handle(err)) { setStatus({ state: 'idle' }); return null; }
        const field = err instanceof ApiError ? err.field : undefined;
        if (field) setErrors((s) => ({ ...s, [field]: errorMessage(err) }));
        setStatus({ state: 'error', message: errorMessage(err) });
        return null;
      }
    })();
    saving.current = run;
    const out = await run;
    saving.current = null;
    return out;
  }, [payload]);

  // Drafts save themselves 1.5 seconds after the last change, and once more when leaving.
  const set = (patch: Partial<Form>) => {
    const base = formRef.current;
    if (!base) return;
    const next = { ...base, ...patch };
    formRef.current = next;
    setForm(next);
    dirty.current = true;
    setErrors((e) => { const c = { ...e }; Object.keys(patch).forEach((k) => delete c[k]); return c; });
    if (!liveRef.current && !removed) {
      clearTimeout(timer.current);
      if (next.body.trim() || next.title.trim() || idRef.current) timer.current = setTimeout(() => saveNow(next), 1500);
    }
  };
  useEffect(() => () => {
    clearTimeout(timer.current);
    if (dirty.current && !liveRef.current && formRef.current && (idRef.current || formRef.current.body.trim() || formRef.current.title.trim())) saveNow(formRef.current);
  }, []);

  const publish = async (at?: string) => {
    const f = formRef.current;
    if (!f || !cfg) return;
    const problems: Record<string, string> = {};
    if (!f.body.trim()) problems.body = 'Write something before publishing.';
    if (cfg.titleRequired.includes(f.kind) && !f.title.trim()) problems.title = 'Give it a title before publishing.';
    if (CREDIT_REQUIRED.includes(f.ownership) && !f.sourceCredit.trim()) problems.sourceCredit = 'Name the original creator or source.';
    if (f.audience === 'selected' && !f.selected.length) problems.selected = 'Choose at least one person.';
    if (f.audience === 'public_indexed' && !f.indexConsent) problems.indexConsent = 'Confirm that search engines may list it, or choose another audience.';
    if (Object.keys(problems).length) { setErrors(problems); toast.show(Object.values(problems)[0], 'error'); return; }
    setBusy('publish');
    try {
      const saved = await saveNow(f);
      if (!saved) return;
      const done = await PenApi.publish(saved.id, at);
      toast.show(done.status === 'scheduled' ? `Scheduled for ${formatDate(done.publishedAt)}, ${formatTime(done.publishedAt)}` : 'Published');
      setSheet(null);
      const r = penRoute(done.path);
      if (r && navigation.replace) navigation.replace(r.name, r.params);
      else if (r) navigation.navigate(r.name, r.params);
    } catch (e) {
      if (!session.handle(e)) {
        const field = e instanceof ApiError ? e.field : undefined;
        if (field) setErrors((s) => ({ ...s, [field]: errorMessage(e) }));
        toast.show(errorMessage(e), 'error');
      }
    } finally { setBusy(null); }
  };

  const saveChanges = async () => {
    setBusy('save');
    const e = await saveNow();
    setBusy(null);
    if (e) toast.show('Changes saved. The earlier text is kept in revision history.');
  };

  const doConfirm = async () => {
    if (!id) return;
    setBusy('confirm');
    try {
      if (confirm === 'delete') { await PenApi.remove(id); dirty.current = false; toast.show('Deleted'); navigation.navigate('PenMine'); }
      if (confirm === 'unpublish') { const e = await PenApi.unpublish(id); setEd((o) => ({ ...e, role: o?.role })); toast.show('Moved back to your drafts'); }
    } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(null); setConfirm(null); }
  };

  if (loadError) return <EmptyState icon="document-text-outline" tint="slate" title="This draft is not available" text={loadError} />;
  if (!session.me) return <Loading />;
  if (!session.profile && !route.params?.id) {
    return (
      <EmptyState icon="create-outline" tint="green" title="Choose how you appear on Pen first" text="Pick a pen name and handle. They are separate from your dating profile."
        action="Choose a pen name" onAction={() => session.ready(() => {}, 'write')} />
    );
  }
  if (!form || !cfg) return <Loading />;

  const kindLabel = cfg.kindGroups.flatMap((g) => g.kinds).find((k) => k.key === form.kind)?.label || 'Short post';
  const statusText = removed ? 'Removed by our team'
    : live ? (ed?.status === 'scheduled' ? `Scheduled for ${formatDate(ed.publishedAt)}, ${formatTime(ed.publishedAt)}` : `Published ${formatDate(ed?.publishedAt)}`) + (dirty.current ? ' · unsaved changes' : '')
    : status.state === 'saving' ? 'Saving…' : status.state === 'error' ? `Not saved: ${status.message}` : status.state === 'saved' ? `Draft saved ${timeAgo(status.at)}` : id ? 'Draft' : 'New draft';

  const editor = (
    <View style={{ flex: 1, minWidth: 0 }}>
      <View style={styles.topRow}>
        <Text style={[penStyles.meta, status.state === 'error' && { color: colors.danger }]} accessibilityLiveRegion="polite">{statusText}</Text>
        <TextChoices options={[{ key: 'write', label: 'Write' }, { key: 'preview', label: 'Preview' }]} value={mode} onChange={setMode} label="Editor mode" />
      </View>
      {removed ? (
        <InfoNote tone="amber" icon="alert-circle-outline" title="Our team removed this publication" text={`${ed?.removedReason ? `${ed.removedReason} ` : ''}It is not shown to anyone. You can ask us to look again from Requests for review.`} style={{ marginBottom: space.lg }}>
          <Button title="Requests for review" variant="text" size="sm" full={false} onPress={() => navigation.navigate('Appeals')} />
        </InfoNote>
      ) : null}
      {role === 'coauthor' ? <InfoNote icon="people-outline" text="You are a co-author: you can edit the title, text, summary and topics. The author decides who can read it and when it is published." style={{ marginBottom: space.lg }} /> : null}
      {mode === 'preview' ? (
        <View style={styles.preview}>
          <Text style={styles.kind}>{kindLabel}</Text>
          {form.title ? <Text style={penStyles.pageTitle}>{form.title}</Text> : null}
          <View style={{ marginTop: space.lg }}>
            {designable && form.body.trim() && plainLength(form.body) <= CARD_CHARS
              ? <PenDesign item={{ body: form.body, template: form.template, rtl: cfg.rtlLanguages.includes(form.language), kind: form.kind, sourceCredit: form.sourceCredit, author: session.profile }} page />
              : <PenMarkdown text={form.body || '_Nothing written yet._'} tone={verse ? 'verse' : 'reading'} rtl={cfg.rtlLanguages.includes(form.language)} />}
          </View>
        </View>
      ) : (
        <View>
          <Pressable onPress={() => role === 'author' && !removed && setSheet('kind')} accessibilityRole="button" accessibilityLabel={`Kind: ${kindLabel}. Change`} style={styles.kindBtn}>
            <Text style={styles.kind}>{kindLabel}</Text>
            {role === 'author' && !removed ? <Ionicons name="chevron-down" size={14} color={colors.muted} /> : null}
          </Pressable>
          <TextField value={form.title} onChangeText={(t) => set({ title: t.slice(0, cfg.limits.title) })} placeholder={cfg.titleRequired.includes(form.kind) ? 'Title' : 'Title (optional)'}
            accessibilityLabel="Title" editable={!removed} error={errors.title} style={styles.titleInput} containerStyle={{ marginBottom: space.md }} />
          <TextField value={form.body} onChangeText={(t) => set({ body: t.slice(0, cfg.limits.body) })} multiline placeholder={verse ? 'Write your verse. Line breaks are kept.' : 'Begin writing'}
            accessibilityLabel="Text" editable={!removed} error={errors.body} style={[styles.bodyInput, { minHeight: wide ? 380 : 260 }, cfg.rtlLanguages.includes(form.language) && styles.rtl]} containerStyle={{ marginBottom: 6 }} />
          <Text style={[penStyles.meta, { marginBottom: space.lg }]}>Formatting: **bold**, *italic*, &gt; quotation, - list, [link](https://…), footnote[^1]. Line breaks are kept.</Text>
          <TextField label="Summary" optional value={form.summary} onChangeText={(t) => set({ summary: t.slice(0, cfg.limits.summary) })} counter={cfg.limits.summary} multiline
            helper="Shown in feeds and link previews. Leave empty to use the opening lines." editable={!removed} error={errors.summary} />
        </View>
      )}
    </View>
  );

  const settings = role === 'author' ? (
    <Settings cfg={cfg} form={form} set={set} errors={errors} ed={ed} disabled={removed} onAudience={() => setSheet('audience')} />
  ) : (
    <>
      <TopicsField cfg={cfg} topics={form.topics} onChange={(topics) => set({ topics })} error={errors.topics} disabled={removed} />
      <ThemesField cfg={cfg} themes={form.themes} onChange={(themes) => set({ themes })} error={errors.themes} disabled={removed} />
    </>
  );

  const actions = removed ? null : (
    <View style={{ gap: 10 }}>
      {role === 'author' ? (
        live ? (
          <>
            <Button title="Save changes" onPress={saveChanges} loading={busy === 'save'} disabled={!dirty.current && status.state !== 'error'} />
            <Button title="View publication" variant="ghost" onPress={() => { const r = ed && penRoute(ed.path); if (r) navigation.navigate(r.name, r.params); }} />
            <Button title="Unpublish" variant="ghost" onPress={() => setConfirm('unpublish')} />
          </>
        ) : (
          <>
            <Button title="Publish" onPress={() => publish()} loading={busy === 'publish'} />
            <Button title="Schedule for later" variant="ghost" icon="time-outline" onPress={() => setSheet('schedule')} />
          </>
        )
      ) : (
        <Button title="Save" onPress={saveChanges} loading={busy === 'save'} />
      )}
      <Text style={[penStyles.meta, { textAlign: 'center' }]}>
        {labelOf(cfg.audiences, form.audience)}{form.audience === 'selected' ? ` (${form.selected.length})` : ''}  ·  Responses: {labelOf(cfg.responses, form.responses).toLowerCase()}
      </Text>
    </View>
  );

  const extras = id ? (
    <View style={{ marginTop: space.lg }}>
      {role === 'author' ? <Text style={styles.extraLink} onPress={() => setSheet('contributors')} accessibilityRole="button">Co-authors{ed?.contributors.length ? ` (${ed.contributors.length})` : ''}</Text> : null}
      <Text style={styles.extraLink} onPress={() => setSheet('revisions')} accessibilityRole="button">Revision history</Text>
      {role === 'author' ? <Text style={[styles.extraLink, { color: colors.dangerStrong }]} onPress={() => setConfirm('delete')} accessibilityRole="button">Delete</Text> : null}
    </View>
  ) : null;

  return (
    <View>
      {wide ? (
        <View style={{ flexDirection: 'row', gap: 32, alignItems: 'flex-start' }}>
          {editor}
          <View style={{ width: 320 }}>
            {actions}
            <View style={{ marginTop: space.lg }}>{settings}</View>
            {extras}
          </View>
        </View>
      ) : (
        <View>
          {editor}
          <PenHeading title="Settings" />
          <View style={{ marginTop: space.md }}>{settings}</View>
          {extras}
          <View style={{ marginTop: space.xl }}>{actions}</View>
        </View>
      )}

      <KindSheet visible={sheet === 'kind'} cfg={cfg} value={form.kind} first={route.params?.pick === 'ideas' ? 'ideas' : undefined} onClose={() => setSheet(null)}
        onChange={(kind) => { setSheet(null); set({ kind, template: cardKinds.includes(kind) ? form.template : null }); }} />
      <AudienceSheet visible={sheet === 'audience'} cfg={cfg} form={form} onClose={() => setSheet(null)} onDone={(patch) => { setSheet(null); set(patch); }} />
      <ScheduleSheet visible={sheet === 'schedule'} busy={busy === 'publish'} onClose={() => setSheet(null)} onSchedule={(at) => publish(at)} />
      {id ? <RevisionsSheet visible={sheet === 'revisions'} id={id} onClose={() => setSheet(null)} onRestored={(e) => { setEd((o) => ({ ...e, role: o?.role })); setForm(fromEditor(e)); dirty.current = false; setSheet(null); toast.show('Restored. The text you replaced is kept as a revision.'); }} /> : null}
      {id && ed ? <ContributorsSheet visible={sheet === 'contributors'} id={id} ed={ed} onClose={() => setSheet(null)} onChanged={async () => { const e = await PenApi.edit(id); setEd(e); }} /> : null}
      <ConfirmDialog visible={confirm === 'delete'} title="Delete this publication?" message="The text, its revisions, responses and appreciations are deleted. This cannot be undone." confirmLabel="Delete" destructive icon="trash-outline"
        busy={busy === 'confirm'} onCancel={() => setConfirm(null)} onConfirm={doConfirm} />
      <ConfirmDialog visible={confirm === 'unpublish'} title="Unpublish?" message="It leaves every feed, page and profile at once and goes back to your drafts." confirmLabel="Unpublish" icon="eye-off-outline"
        busy={busy === 'confirm'} onCancel={() => setConfirm(null)} onConfirm={doConfirm} />
    </View>
  );
}

// ---------------- Settings column ----------------

function Settings({ cfg, form, set, errors, ed, disabled, onAudience }: { cfg: PenConfig; form: Form; set: (p: Partial<Form>) => void; errors: Record<string, string>; ed: PenEditor | null; disabled: boolean; onAudience: () => void }) {
  const designable = (cfg.cardKinds || CARD_KINDS).includes(form.kind);
  const lang = cfg.languages.map((l) => ({ value: l.key, label: l.label }));
  return (
    <View>
      <Text style={styles.fieldLabel}>Who can read it</Text>
      <Pressable onPress={disabled ? undefined : onAudience} accessibilityRole="button" style={({ hovered }: any) => [styles.field, hovered && !disabled && { borderColor: colors.primaryLine }, (errors.selected || errors.indexConsent || errors.audience) && { borderColor: colors.danger }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.fieldValue}>{labelOf(cfg.audiences, form.audience)}{form.audience === 'selected' ? ` (${form.selected.length})` : ''}</Text>
          <Text style={penStyles.meta}>{cfg.audiences.find((a) => a.key === form.audience)?.description}</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={colors.faint} />
      </Pressable>
      {errors.selected || errors.indexConsent || errors.audience ? <Text style={styles.error}>{errors.selected || errors.indexConsent || errors.audience}</Text> : null}
      {ed?.indexEligible ? <Text style={[penStyles.meta, { marginTop: 6 }]}>Search engines may list it.</Text> : null}

      <View style={{ height: space.lg }} />
      <SelectField label="Who can respond" value={form.responses} options={cfg.responses.map((o) => ({ value: o.key, label: o.label }))} onChange={(v) => set({ responses: v })} />
      <TopicsField cfg={cfg} topics={form.topics} onChange={(topics) => set({ topics })} error={errors.topics} disabled={disabled} />
      <ThemesField cfg={cfg} themes={form.themes} onChange={(themes) => set({ themes })} error={errors.themes} disabled={disabled} />
      <SelectField label="Language" value={form.language} options={lang} onChange={(v) => set({ language: v })} title="Language of the text" />
      {designable ? (
        <View style={{ marginBottom: space.lg }}>
          <Text style={styles.fieldLabel}>Card design</Text>
          <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel="Card design">
            {cfg.templates.map((t) => {
              const on = (form.template || 'paper') === t.key;
              return (
                <Pressable key={t.key} onPress={disabled ? undefined : () => set({ template: t.key === 'paper' ? null : t.key })} accessibilityRole="radio" aria-checked={on} disabled={!!disabled} accessibilityLabel={t.label}
                  style={styles.swatchItem}>
                  <Swatch design={t.key} on={on} />
                  <Text style={[styles.swatchLabel, on && { color: pen.ink, fontFamily: fonts.semibold }]}>{t.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={penStyles.meta}>Short pieces (up to about {CARD_CHARS} characters) are shown as a card in this design. See it in Preview.</Text>
        </View>
      ) : null}
      <SelectField label="Whose work is it" value={form.ownership} options={cfg.ownership.map((o) => ({ value: o.key, label: o.label }))} onChange={(v) => set({ ownership: v })} error={errors.ownership} />
      {CREDIT_REQUIRED.includes(form.ownership) || form.ownership === 'public_domain' || form.kind === 'quote' ? (
        <TextField label={CREDIT_REQUIRED.includes(form.ownership) ? 'Original creator or source' : 'Credit'} optional={!CREDIT_REQUIRED.includes(form.ownership)} value={form.sourceCredit}
          onChangeText={(t) => set({ sourceCredit: t.slice(0, cfg.limits.sourceCredit) })} placeholder="For example: Mirza Ghalib" error={errors.sourceCredit} />
      ) : null}
      <SelectField label="AI assistance" value={form.aiAssistance} options={cfg.aiAssistance.map((o) => ({ value: o.key, label: o.label }))} onChange={(v) => set({ aiAssistance: v })} />
      <Text style={[penStyles.meta, { marginTop: -6 }]}>Shown under your work so readers know how it was made. Share only work you have the right to share.</Text>
    </View>
  );
}

function TopicsField({ cfg, topics, onChange, error, disabled }: { cfg: PenConfig; topics: string[]; onChange: (t: string[]) => void; error?: string; disabled?: boolean }) {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const add = () => {
    const t = topicOf(text);
    if (!t) return;
    if (t.length > cfg.limits.topic) return setProblem(`Topics can have at most ${cfg.limits.topic} characters.`);
    if (topics.includes(t)) { setText(''); return; }
    if (topics.length >= cfg.limits.topics) return setProblem(`Choose at most ${cfg.limits.topics} topics.`);
    onChange([...topics, t]);
    setText(''); setProblem(null);
  };
  return (
    <View style={{ marginBottom: space.sm }}>
      <TextField label="Topics" optional value={text} onChangeText={(t) => { setText(t.slice(0, 40)); setProblem(null); }} onSubmitEditing={add} returnKeyType="done" editable={!disabled}
        placeholder="Add a topic and press Enter" error={problem || error} helper={`Up to ${cfg.limits.topics}. Readers can follow topics.`}
        right={text.trim() ? <Pressable onPress={add} accessibilityRole="button" accessibilityLabel="Add topic" hitSlop={8}><Ionicons name="add" size={20} color={colors.primary} /></Pressable> : undefined} containerStyle={{ marginBottom: space.sm }} />
      {topics.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: space.md }}>{topics.map((t) => <Chip key={t} label={`#${t}`} size="sm" onRemove={disabled ? undefined : () => onChange(topics.filter((x) => x !== t))} />)}</View> : null}
    </View>
  );
}

/**
 * Themes from Knowledge & traditions: up to three approved concepts (the server checks). Hidden while no
 * concept is approved. A theme withdrawn later simply drops off.
 */
const MAX_THEMES = 3;
function ThemesField({ cfg, themes, onChange, error, disabled }: { cfg: PenConfig; themes: string[]; onChange: (t: string[]) => void; error?: string; disabled?: boolean }) {
  const all = cfg.themes || [];
  if (!all.length || (disabled && !themes.length)) return null;
  const chosen = themes.filter((k) => all.some((t) => t.key === k));
  const name = (k: string) => { const t = all.find((x) => x.key === k); return t ? (t.devanagari ? `${t.label} (${t.devanagari})` : t.label) : k; };
  return (
    <View style={{ marginBottom: space.sm }}>
      {chosen.length < MAX_THEMES && !disabled ? (
        <SelectField label="Traditional themes" optional value="" placeholder="Add a theme" onChange={(k) => { if (k && !chosen.includes(k)) onChange([...chosen, k]); }}
          options={all.filter((t) => !chosen.includes(t.key)).map((t) => ({ value: t.key, label: name(t.key) }))} error={error}
          footnote="Up to three, from traditional concepts approved in Sambandh's Knowledge & traditions. Readers can open each one's description." />
      ) : <Text style={[styles.fieldValue, { marginBottom: 8 }]}>Traditional themes</Text>}
      {chosen.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: space.md }}>{chosen.map((k) => <Chip key={k} label={name(k)} size="sm" onRemove={disabled ? undefined : () => onChange(chosen.filter((x) => x !== k))} />)}</View> : null}
    </View>
  );
}

// ---------------- Sheets ----------------

/** A small sample of a card design: its colour or gradient, a frame or quotation mark where it has one. */
function Swatch({ design, on }: { design: string; on: boolean }) {
  const d = DESIGNS[design] || DESIGNS.paper;
  return (
    <View style={[styles.swatch, on && styles.swatchOn]}>
      <View style={[styles.swatchFill, { backgroundColor: d.bg }]}>
        {d.to ? <View style={[StyleSheet.absoluteFill, { backgroundColor: d.to, opacity: 0.55, top: '45%' as any }]} /> : null}
        {d.frame ? <View style={[StyleSheet.absoluteFill, { margin: 4, borderWidth: 1, borderColor: pen.wine }]} /> : null}
        <Text style={[styles.swatchText, { color: d.ink }]}>{d.mark ? '“' : 'Aa'}</Text>
      </View>
    </View>
  );
}

function KindSheet({ visible, cfg, value, first, onClose, onChange }: { visible: boolean; cfg: PenConfig; value: string; first?: string; onClose: () => void; onChange: (k: string) => void }) {
  const groups = first ? [...cfg.kindGroups.filter((g) => g.key === first), ...cfg.kindGroups.filter((g) => g.key !== first)] : cfg.kindGroups;
  return (
    <Sheet visible={visible} onClose={onClose} title={first === 'ideas' ? 'Showcase your talent' : 'What are you writing?'} maxWidth={520}>
      <ScrollView style={{ maxHeight: 480 }}>
        {groups.map((g) => (
          <View key={g.key} style={{ marginBottom: space.md }}>
            <Text style={styles.groupLabel}>{g.label}</Text>
            {g.kinds.map((k) => <RadioRow key={k.key} label={k.label} selected={value === k.key} onPress={() => onChange(k.key)} boxed={false} />)}
          </View>
        ))}
        <Text style={[penStyles.meta, { marginBottom: space.md }]}>Pictures, audio and video are not available on Pen yet.</Text>
      </ScrollView>
    </Sheet>
  );
}

/** The nine audiences, with what each needs: people for "Selected", consents for public work. */
function AudienceSheet({ visible, cfg, form, onClose, onDone }: { visible: boolean; cfg: PenConfig; form: Form; onClose: () => void; onDone: (p: Partial<Form>) => void }) {
  const session = usePen();
  const toast = useToast();
  const [audience, setAudience] = useState(form.audience);
  const [selected, setSelected] = useState<string[]>(form.selected);
  const [indexConsent, setIndexConsent] = useState(form.indexConsent);
  const [publicOk, setPublicOk] = useState(false);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ handle: string; displayName: string }[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) { setAudience(form.audience); setSelected(form.selected); setIndexConsent(form.indexConsent); setPublicOk(false); setQ(''); setFound([]); } }, [visible]);
  useEffect(() => {
    const term = q.trim().replace(/^@+/, '');
    if (term.length < 2) { setFound([]); return; }
    const t = setTimeout(() => PenApi.handles(term).then((r) => setFound(r.items)).catch(() => setFound([])), 250);
    return () => clearTimeout(t);
  }, [q]);
  const needsPublicConsent = PUBLIC.includes(audience) && !session.profile?.publicConsent;
  const ready = (!needsPublicConsent || publicOk) && (audience !== 'public_indexed' || indexConsent);
  const done = async () => {
    setBusy(true);
    try {
      if (needsPublicConsent) { await PenApi.saveMe({ publicConsent: true }); await session.reloadMe(); }
      onDone({ audience, selected: audience === 'selected' ? selected : form.selected, indexConsent: audience === 'public_indexed' ? indexConsent : false });
    } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Who can read it" maxWidth={560}>
      <ScrollView style={{ maxHeight: Platform.OS === 'web' ? 520 : 460 }} keyboardShouldPersistTaps="handled">
        {cfg.audiences.map((a) => (
          <View key={a.key}>
            <RadioRow label={a.label} description={a.description} selected={audience === a.key} onPress={() => setAudience(a.key)} />
            {audience === a.key && a.key === 'selected' ? (
              <View style={styles.sub}>
                <TextField label="Add people by handle or pen name" value={q} onChangeText={setQ} autoCapitalize="none" placeholder="@handle" containerStyle={{ marginBottom: space.sm }} />
                {found.filter((f) => !selected.includes(f.handle)).map((f) => (
                  <Pressable key={f.handle} onPress={() => { setSelected((s) => [...s, f.handle].slice(0, cfg.limits.selected)); setQ(''); }} accessibilityRole="button" style={({ hovered }: any) => [styles.found, hovered && { backgroundColor: colors.bgTint }]}>
                    <Text style={styles.fieldValue}>{f.displayName}</Text><Text style={penStyles.meta}>  @{f.handle}</Text>
                  </Pressable>
                ))}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
                  {selected.map((h) => <Chip key={h} label={`@${h}`} size="sm" onRemove={() => setSelected((s) => s.filter((x) => x !== h))} />)}
                </View>
                {!selected.length ? <Text style={penStyles.meta}>Only people who have set up Pen can be chosen.</Text> : null}
              </View>
            ) : null}
            {audience === a.key && a.key === 'public_indexed' ? (
              <View style={styles.sub}>
                <CheckRow label="Search engines may list this publication" description="Google and others may show it in search results. You can change this later; removal from search engines can take time." checked={indexConsent} onPress={() => setIndexConsent((v) => !v)} />
              </View>
            ) : null}
            {audience === a.key && needsPublicConsent ? (
              <View style={styles.sub}>
                <CheckRow label="I understand what public means" description="Anyone with the link can read it, signed in or not, including people who do not use Sambandh. Your pen name and handle are shown; nothing from your dating profile is." checked={publicOk} onPress={() => setPublicOk((v) => !v)} />
              </View>
            ) : null}
          </View>
        ))}
      </ScrollView>
      <Button title="Done" onPress={done} disabled={!ready} loading={busy} style={{ marginTop: space.md }} />
    </Sheet>
  );
}

function ScheduleSheet({ visible, busy, onClose, onSchedule }: { visible: boolean; busy: boolean; onClose: () => void; onSchedule: (at: string) => void }) {
  const pad = (n: number) => String(n).padStart(2, '0');
  const [date, setDate] = useState(() => {
    const tomorrow = new Date(Date.now() + 864e5);
    return `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}`;
  });
  const [time, setTime] = useState('09:00');
  const [error, setError] = useState<string | null>(null);
  const go = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return setError('Use the date as YYYY-MM-DD and the time as HH:MM (24-hour).');
    const at = new Date(`${date}T${time}:00`);
    if (Number.isNaN(at.getTime())) return setError('Choose a valid date and time.');
    if (at.getTime() < Date.now() + 2 * 60000) return setError('Choose a time at least a few minutes from now.');
    if (at.getTime() > Date.now() + 365 * 864e5) return setError('Schedule at most a year ahead.');
    setError(null);
    onSchedule(at.toISOString());
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Schedule for later" maxWidth={420}>
      <TextField label="Date" value={date} onChangeText={(t) => setDate(t.slice(0, 10))} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" />
      <TextField label="Time (your time zone, 24-hour)" value={time} onChangeText={(t) => setTime(t.slice(0, 5))} placeholder="HH:MM" keyboardType="numbers-and-punctuation" error={error} />
      <Text style={[penStyles.meta, { marginBottom: space.md }]}>Until then it is hidden from everyone but you. You can change or unpublish it before it appears.</Text>
      <Button title="Schedule" onPress={go} loading={busy} />
    </Sheet>
  );
}

function RevisionsSheet({ visible, id, onClose, onRestored }: { visible: boolean; id: string; onClose: () => void; onRestored: (e: PenEditor) => void }) {
  const toast = useToast();
  const [items, setItems] = useState<PenRevision[] | null>(null);
  const [open, setOpen] = useState<PenRevision | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) { setItems(null); setOpen(null); PenApi.revisions(id).then((r) => setItems(r.items)).catch((e) => { toast.show(errorMessage(e), 'error'); setItems([]); }); } }, [visible, id]);
  const restore = async () => {
    if (!open) return;
    setBusy(true);
    try { onRestored(await PenApi.restore(id, open.id)); } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={open ? `${formatDate(open.createdAt)}, ${formatTime(open.createdAt)}` : 'Revision history'} maxWidth={620}>
      {items === null ? <Loading /> : open ? (
        <View>
          <ScrollView style={{ maxHeight: 380, marginBottom: space.md }}>
            {open.title ? <Text style={penStyles.pageTitleSmall}>{open.title}</Text> : null}
            <View style={{ marginTop: space.md }}><PenMarkdown text={open.body} size={16} /></View>
          </ScrollView>
          <View style={{ gap: 10 }}>
            <Button title="Restore this version" onPress={restore} loading={busy} />
            <Button title="Back to the list" variant="ghost" onPress={() => setOpen(null)} />
          </View>
        </View>
      ) : !items.length ? <Text style={penStyles.body}>No revisions yet. One is kept when you publish and each time you change published work.</Text> : (
        <ScrollView style={{ maxHeight: 440 }}>
          {items.map((r) => (
            <Pressable key={r.id} onPress={() => setOpen(r)} accessibilityRole="button" style={({ hovered }: any) => [styles.revision, hovered && { backgroundColor: colors.bgTint }]}>
              <Text style={styles.fieldValue}>{formatDate(r.createdAt)}, {formatTime(r.createdAt)}{r.note ? `  ·  ${r.note}` : ''}</Text>
              <Text style={penStyles.meta} numberOfLines={2}>{r.title ? `${r.title}: ` : ''}{r.body.slice(0, 160)}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </Sheet>
  );
}

function ContributorsSheet({ visible, id, ed, onClose, onChanged }: { visible: boolean; id: string; ed: PenEditor; onClose: () => void; onChanged: () => Promise<void> }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ handle: string; displayName: string }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    const term = q.trim().replace(/^@+/, '');
    if (term.length < 2) { setFound([]); return; }
    const t = setTimeout(() => PenApi.handles(term).then((r) => setFound(r.items)).catch(() => setFound([])), 250);
    return () => clearTimeout(t);
  }, [q]);
  const run = async (key: string, fn: () => Promise<any>, done: string) => {
    setBusy(key);
    try { await fn(); await onChanged(); toast.show(done); setQ(''); } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(null); }
  };
  const STATUS: Record<string, string> = { invited: 'Invited', accepted: 'Co-author', declined: 'Declined' };
  return (
    <Sheet visible={visible} onClose={onClose} title="Co-authors" maxWidth={520}>
      <Text style={[penStyles.body, { marginBottom: space.md }]}>Co-authors can edit the title, text, summary and topics, and appear in the byline once they accept. You decide who can read it and when it is published.</Text>
      {ed.contributors.map((c) => (
        <View key={c.handle} style={styles.contributor}>
          <View style={{ flex: 1 }}><Text style={styles.fieldValue}>{c.displayName}</Text><Text style={penStyles.meta}>@{c.handle}  ·  {STATUS[c.status] || c.status}</Text></View>
          <Button title="Remove" variant="ghost" size="sm" full={false} loading={busy === c.handle} onPress={() => run(c.handle, () => PenApi.uninvite(id, c.handle), `${c.displayName} removed`)} />
        </View>
      ))}
      <TextField label="Invite by handle or pen name" value={q} onChangeText={setQ} autoCapitalize="none" placeholder="@handle" containerStyle={{ marginTop: space.md, marginBottom: space.sm }} />
      {found.filter((f) => !ed.contributors.some((c) => c.handle === f.handle && c.status !== 'declined')).map((f) => (
        <Pressable key={f.handle} onPress={() => run(f.handle, () => PenApi.invite(id, f.handle), `Invitation sent to ${f.displayName}`)} accessibilityRole="button" style={({ hovered }: any) => [styles.found, hovered && { backgroundColor: colors.bgTint }]}>
          <Text style={styles.fieldValue}>{f.displayName}</Text><Text style={penStyles.meta}>  @{f.handle}  ·  invite</Text>
        </Pressable>
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: space.sm },
  kindBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 36, marginBottom: 4 },
  kind: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 1.1, textTransform: 'uppercase', color: colors.muted },
  titleInput: { fontFamily: serif, fontSize: 24, fontWeight: '700', color: colors.navy },
  bodyInput: { fontFamily: serif, fontSize: 17.5, lineHeight: 28, color: colors.text },
  rtl: { writingDirection: 'rtl', textAlign: 'right' },
  preview: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, padding: 24, minHeight: 300 },
  fieldLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text, marginBottom: 8 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, backgroundColor: colors.surface, paddingHorizontal: 14, paddingVertical: 10, minHeight: 48 },
  fieldValue: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  error: { fontFamily: fonts.medium, fontSize: 12, color: colors.danger, marginTop: 6 },
  extraLink: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.primaryText, paddingVertical: 7 },
  groupLabel: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 1.1, textTransform: 'uppercase', color: colors.navy, marginBottom: 2 },
  sub: { marginLeft: 12, marginBottom: 12, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: colors.border },
  found: { flexDirection: 'row', alignItems: 'center', minHeight: 40, paddingHorizontal: 8, borderRadius: radius.sm },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 8 },
  swatchItem: { alignItems: 'center', width: 58, gap: 4 },
  swatch: { width: 48, height: 48, borderRadius: 12, padding: 2, borderWidth: 2, borderColor: 'transparent' },
  swatchOn: { borderColor: pen.rose },
  swatchFill: { flex: 1, borderRadius: 9, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: pen.line },
  swatchText: { fontFamily: serif, fontSize: 15, fontWeight: '700' },
  swatchLabel: { fontFamily: fonts.regular, fontSize: 11.5, color: pen.muted },
  revision: { paddingVertical: 10, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: colors.border, gap: 2 },
  contributor: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
});
