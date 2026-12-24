import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { colors, fonts, space } from '../../theme';
import { useLoad } from '../../hooks/useAsync';
import { CheckRow, ConfirmDialog, Segmented, useToast } from '../../ui';
import { ApiError, csvText, DOWNLOADS_ON_WEB, errorMessage, Hiring, pickDocument } from '../../careers/api';
import { fileSize, formatDate, formatDateTime } from '../../careers/format';
import type { ImportColumn, ImportPreview, Paged, StaffMe } from '../../careers/types';
import {
  Banner, Button, ConsoleLayout, DataRow, EmptyState, ErrorState, FilterChips, KeyValueList, Pager, Panel, Section, SkeletonList, StatusPill,
  TextField, careersStyles,
} from '../../careers/ui';
import { BackLink, Badge, Inline, NoAccess, RowList, Stat, StatGrid, Table, Tone, holds, permissionName } from '../../careers/ui/admin-kit';

// Shapes from services/hiring/imports.js (importColumns, listImports, getImport, applyImport, rollbackImport).
type ColumnsInfo = {
  columns: ImportColumn[];
  exportOnly?: ImportColumn[];
  limits?: { importRows: number; importBytes: number; previewRows: number };
  exampleMark?: string;
};
type ImportCounts = { rows: number; valid: number; invalid: number; duplicates: number; warnings?: number; created?: number };
type ImportRow = { line: number; title: string; status: string; messages: string[]; result?: { roleId?: string; ref?: string; skipped?: string } };
type ImportSummary = {
  id: string; filename: string; status: string; counts: ImportCounts; createdBy?: string; createdAt?: string;
  appliedBy?: string; appliedAt?: string | null; rolledBackBy?: string; rolledBackAt?: string | null;
};
type ImportView = ImportSummary & {
  rows: ImportRow[];
  /** Only in the response that created the import: the headings that were read. */
  columns?: { key: string; label: string; ignored: boolean }[];
  roles?: { id: string; ref: string; title: string; status: string; statusName?: string; removed: boolean }[];
};
type ApplyResult = { importId: string; status: string; created: { line: number; id: string; ref: string; title: string }[]; skipped: { line: number; title: string; reason: string }[]; counts: { created: number; skipped: number } };
type RollbackResult = { importId: string; status: string; removed: { id: string; ref: string; title: string }[]; kept: { id: string; ref: string; title: string; status: string; reason: string }[]; alreadyDeleted: number };

const WEB = Platform.OS === 'web';
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const by = (name?: string) => (name ? ` by ${name}` : '');

const IMPORT_STATUS: Record<string, { label: string; tone: Tone }> = {
  previewed: { label: 'Checked, not imported yet', tone: 'info' },
  applied: { label: 'Imported as drafts', tone: 'good' },
  rolled_back: { label: 'Rolled back', tone: 'muted' },
};
const importStatus = (s: string) => IMPORT_STATUS[s] || { label: s, tone: 'neutral' as Tone };

const ROW_STATUS: Record<string, { label: string; tone: Tone }> = {
  ok: { label: 'Ready', tone: 'good' },
  warning: { label: 'Ready, with notes', tone: 'warn' },
  duplicate: { label: 'Possible duplicate', tone: 'warn' },
  error: { label: 'Has errors', tone: 'bad' },
};
const rowStatus = (s: string) => ROW_STATUS[s] || { label: s, tone: 'neutral' as Tone };

const fromPreview = (p: ImportPreview): ImportView => ({ id: p.importId, filename: p.filename, status: p.status, counts: p.counts, rows: p.rows, columns: p.columns });

/** Rows the API lists when nothing could be imported (409 NOTHING_TO_IMPORT details). */
const skippedRows = (e: unknown): { line: number; title?: string; reason: string }[] =>
  e instanceof ApiError ? (e.details || []).filter((d: any) => d && typeof d.line === 'number' && typeof d.reason === 'string') : [];

export function ConsoleImports() {
  const route = useRoute<any>();
  const id: string | undefined = route.params?.id || undefined;
  return (
    <ConsoleLayout section="imports" title={id ? 'Role import' : 'Import roles'}
      subtitle={id ? undefined : 'Create draft roles from a spreadsheet saved as a CSV file.'}>
      {(staff) => (holds(staff, 'roles.bulk') ? <ImportsPage staff={staff} id={id} /> : <NoAccess staff={staff} permissions={['roles.bulk']} />)}
    </ConsoleLayout>
  );
}

function ImportsPage({ staff, id }: { staff: StaffMe; id?: string }) {
  const nav = useNavigation<any>();
  const [fresh, setFresh] = useState<ImportView | null>(null);
  const open = (importId?: string) => nav.setParams({ id: importId });
  if (id) return <ImportDetail staff={staff} id={id} fresh={fresh?.id === id ? fresh : null} onBack={() => open(undefined)} />;
  return <ImportStart staff={staff} onPreview={(v) => { setFresh(v); open(v.id); }} onOpen={open} />;
}

// ---------------- Template, upload, column guide, past imports ----------------

function ImportStart({ staff, onPreview, onOpen }: { staff: StaffMe; onPreview: (v: ImportView) => void; onOpen: (id: string) => void }) {
  const canCreate = holds(staff, 'roles.edit');
  const info = useLoad(async () => (await Hiring.importColumns()) as ColumnsInfo, []);
  const [page, setPage] = useState(1);
  const past = useLoad(async () => (await Hiring.imports({ page })) as unknown as Paged<ImportSummary>, [page]);
  const [showColumns, setShowColumns] = useState(false);
  const [templateError, setTemplateError] = useState<string | null>(null);

  const [mode, setMode] = useState<'file' | 'paste'>('file');
  const [file, setFile] = useState<{ name: string; size: number; text: string } | null>(null);
  const [pasted, setPasted] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const limits = info.data?.limits;
  const maxBytes = limits?.importBytes ?? 2 * 1024 * 1024;
  const required = (info.data?.columns || []).filter((c) => c.required);

  const downloadTemplate = async () => {
    setTemplateError(null);
    try { await Hiring.downloadImportTemplate(); } catch (e) { setTemplateError(errorMessage(e)); }
  };

  const choose = async () => {
    setError(null);
    try {
      const picked = await pickDocument('csv');
      if (!picked) return;
      if (/\.(xlsx?|ods|numbers)$/i.test(picked.name)) {
        setError(new Error(`${picked.name} is a spreadsheet file, not CSV. In your spreadsheet app use "Save as" or "Download as", choose CSV, then pick that file.`));
        return;
      }
      if (picked.size > maxBytes) {
        setError(new Error(`${picked.name} is ${fileSize(picked.size)}. The limit is ${fileSize(maxBytes)}: split it into smaller files.`));
        return;
      }
      setFile({ name: picked.name, size: picked.size, text: csvText(picked) });
    } catch (e) {
      setError(e);
    }
  };

  const check = async () => {
    const csv = mode === 'file' ? file?.text || '' : pasted;
    if (!csv.trim()) {
      setError(new Error(mode === 'file' ? 'Choose a CSV file first.' : 'Paste the CSV text first, starting with the heading line.'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const preview = await Hiring.createImport({ filename: mode === 'file' && file ? file.name : 'pasted-roles.csv', csv });
      onPreview(fromPreview(preview));
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <Banner tone="info" title="Imported roles are always drafts" style={{ marginBottom: space.xl }}
        text="Every role in the file is created as a Draft. Drafts are not public: each one then needs the normal review and approval before it can be published, and pay ranges from the file are saved as drafts that need approval too." />

      <Section title="1. Get the template" subtitle={info.data?.exampleMark
        ? `The template has every column heading and one example row marked "${info.data.exampleMark}". Delete that row before you upload: it is refused if it is left in.`
        : 'The template has every column heading and one example row. Delete the example row before you upload.'}>
        <Button title="Download the template (CSV)" icon="download-outline" variant="outline" full={false} onPress={downloadTemplate} disabled={!WEB} />
        {!WEB ? <Text style={[careersStyles.caption, { marginTop: 6 }]}>{DOWNLOADS_ON_WEB}</Text> : null}
        {templateError ? <Banner tone="error" text={templateError} style={{ marginTop: space.md }} /> : null}
      </Section>

      <Section title="2. Check your file" subtitle={limits
        ? `Up to ${limits.importRows.toLocaleString('en')} roles and ${fileSize(limits.importBytes)} per file. Nothing is created until you confirm the result of the check.`
        : 'Nothing is created until you confirm the result of the check.'}>
        {!canCreate ? (
          <Banner tone="warning" title="You can look at imports, but not start one"
            text={`Importing creates draft roles, so it also needs the permission "${permissionName(staff, 'roles.edit')}".`} />
        ) : (
          <Panel>
            <Segmented value={mode} onChange={(v) => { setMode(v); setError(null); }} style={{ alignSelf: 'flex-start', minWidth: 300, maxWidth: '100%' }}
              options={[{ key: 'file', label: 'Choose a file' }, { key: 'paste', label: 'Paste CSV text' }]} />
            <View style={{ marginTop: space.lg }}>
              {mode === 'file' ? (
                <View style={{ gap: space.sm }}>
                  <Inline gap={space.md}>
                    <Button title={file ? 'Choose another file' : 'Choose a CSV file'} icon="document-attach-outline" variant="ghost" full={false} onPress={choose} />
                    {file ? <Text style={careersStyles.body} accessibilityLiveRegion="polite">{file.name} · {fileSize(file.size)}</Text> : null}
                  </Inline>
                  <Text style={careersStyles.caption}>Save the spreadsheet as CSV (UTF-8) first. Excel and Numbers files cannot be read directly.</Text>
                </View>
              ) : (
                <TextField label="CSV text" value={pasted} onChangeText={setPasted} multiline placeholder={'title,family,level\nProduct designer,design_research,mid'}
                  autoCapitalize="none" autoCorrect={false} style={styles.mono} helper="Start with the heading line. Put any text that contains a comma inside double quotes." />
              )}
            </View>
            {error ? <Banner tone="error" title="The file could not be checked" text={errorMessage(error)} style={{ marginTop: space.md }} /> : null}
            <View style={{ marginTop: space.lg }}>
              <Button title="Check the file" icon="checkmark-done-outline" full={false} loading={busy} onPress={check}
                disabled={mode === 'file' ? !file : !pasted.trim()} />
            </View>
          </Panel>
        )}
      </Section>

      <Section title="Columns" subtitle={required.length
        ? `Required: ${required.map((c) => c.key).join(' and ')}. Headings can be the column keys below or their labels. Lists inside one cell are separated with " | ".`
        : undefined}>
        {info.loading && !info.data ? <SkeletonList rows={2} /> : info.error && !info.data ? <ErrorState message={info.error} onRetry={info.reload} /> : info.data ? (
          <View style={{ gap: space.md }}>
            <Button title={showColumns ? 'Hide the column guide' : `Show all ${info.data.columns.length} columns`} icon={showColumns ? 'chevron-up' : 'chevron-down'}
              variant="ghost" size="sm" full={false} onPress={() => setShowColumns((v) => !v)} />
            {showColumns ? (
              <Table label="Import columns" rows={info.data.columns} rowKey={(c) => c.key}
                columns={[
                  { key: 'col', label: 'Column', flex: 1.1, render: (c) => (
                    <View>
                      <Text style={styles.code} selectable>{c.key}</Text>
                      <Text style={careersStyles.caption}>{c.label}</Text>
                    </View>
                  ) },
                  { key: 'req', label: 'Required', width: 92, render: (c) => (c.required ? <Badge label="Required" tone="info" /> : <Text style={careersStyles.caption}>Optional</Text>) },
                  { key: 'desc', label: 'What to put in it', flex: 2.6, render: (c) => <Text style={styles.small}>{c.description}</Text> },
                  { key: 'ex', label: 'Example', flex: 1.3, render: (c) => (c.example ? <Text style={styles.code} selectable>{c.example}</Text> : <Text style={careersStyles.caption}>–</Text>) },
                ]} />
            ) : null}
            {info.data.exportOnly?.length ? (
              <Text style={careersStyles.caption}>
                Also accepted and ignored: {info.data.exportOnly.map((c) => c.key).join(', ')}. They come from the role export, so an exported file can be edited and imported again. An import always creates new drafts.
              </Text>
            ) : null}
          </View>
        ) : null}
      </Section>

      <Section title="Past imports">
        {past.loading && !past.data ? <SkeletonList rows={3} /> : past.error && !past.data ? <ErrorState message={past.error} onRetry={past.reload} /> : !past.data?.items.length ? (
          <EmptyState icon="cloud-upload-outline" title="No imports yet" text="Files you check appear here, whether or not you import them." />
        ) : (
          <View style={{ gap: space.md }}>
            <RowList label="Past imports">
              {past.data.items.map((i) => {
                const st = importStatus(i.status);
                const parts = [plural(i.counts.rows, 'row'), `checked ${formatDate(i.createdAt)}${by(i.createdBy)}`];
                if (i.appliedAt) parts.push(`${plural(i.counts.created ?? 0, 'draft')} created ${formatDate(i.appliedAt)}`);
                if (i.rolledBackAt) parts.push(`rolled back ${formatDate(i.rolledBackAt)}`);
                return (
                  <DataRow key={i.id} title={i.filename} subtitle={parts.join(' · ')} meta={<Badge label={st.label} tone={st.tone} />}
                    onPress={() => onOpen(i.id)} accessibilityLabel={`${i.filename}, ${st.label}. Open`} />
                );
              })}
            </RowList>
            <Pager page={past.data.page} totalPages={past.data.totalPages} onChange={setPage} label="Past imports pages" />
          </View>
        )}
      </Section>
    </View>
  );
}

// ---------------- One import ----------------

const ROWS_PER_PAGE = 50;

function ImportDetail({ staff, id, fresh, onBack }: { staff: StaffMe; id: string; fresh: ImportView | null; onBack: () => void }) {
  const nav = useNavigation<any>();
  const toast = useToast();
  const detail = useLoad(async () => (await Hiring.importDetail(id)) as unknown as ImportView, [id]);
  const [filter, setFilter] = useState('');
  const [rowPage, setRowPage] = useState(1);
  const [includeDuplicates, setIncludeDuplicates] = useState(false);
  const [confirm, setConfirm] = useState<'apply' | 'rollback' | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ action: 'apply' | 'rollback'; error: unknown } | null>(null);
  const [applied, setApplied] = useState<ApplyResult | null>(null);
  const [rolledBack, setRolledBack] = useState<RollbackResult | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const view: ImportView | null = detail.data ? { ...detail.data, columns: detail.data.columns ?? fresh?.columns } : fresh;
  const back = <BackLink label="All imports" onPress={onBack} />;
  if (!view) {
    return (
      <View>
        {back}
        {detail.loading ? <SkeletonList rows={4} /> : <ErrorState message={detail.error} onRetry={detail.reload} />}
      </View>
    );
  }

  const canCreate = holds(staff, 'roles.edit');
  const counts = view.counts;
  const st = importStatus(view.status);
  const countOf = (s: string) => view.rows.filter((r) => r.status === s).length;
  const shown = filter ? view.rows.filter((r) => r.status === filter) : view.rows;
  const pages = Math.max(1, Math.ceil(shown.length / ROWS_PER_PAGE));
  const page = Math.min(rowPage, pages);
  const pageRows = shown.slice((page - 1) * ROWS_PER_PAGE, page * ROWS_PER_PAGE);
  const hasResults = view.rows.some((r) => r.result);
  const importable = counts.valid + (includeDuplicates ? counts.duplicates : 0);
  const problems = counts.invalid + counts.duplicates;
  const read = (view.columns || []).filter((c) => !c.ignored).map((c) => c.label);
  const ignored = (view.columns || []).filter((c) => c.ignored).map((c) => c.label);
  const skipped = failure ? skippedRows(failure.error) : [];
  const openRole = (roleId: string) => nav.navigate('ConsoleRole', { id: roleId });

  const run = async (action: 'apply' | 'rollback') => {
    setBusy(true);
    setFailure(null);
    try {
      if (action === 'apply') {
        const r = (await Hiring.applyImport(id, { includeDuplicates })) as unknown as ApplyResult;
        setApplied(r);
        toast.show(`Created ${plural(r.counts.created, 'draft role')}`);
      } else {
        const r = (await Hiring.rollbackImport(id)) as unknown as RollbackResult;
        setRolledBack(r);
        toast.show(`Removed ${plural(r.removed.length, 'draft')}`);
      }
    } catch (e) {
      setFailure({ action, error: e });
    } finally {
      setBusy(false);
      setConfirm(null);
      detail.reload();
    }
  };

  const downloadProblems = async () => {
    setDownloadError(null);
    try { await Hiring.downloadImportErrors(id); } catch (e) { setDownloadError(errorMessage(e)); }
  };

  const resultColumn = {
    key: 'result', label: 'Result', flex: 1.2,
    render: (r: ImportRow) => (r.result?.roleId ? (
      <Pressable onPress={() => openRole(r.result!.roleId!)} accessibilityRole="link" accessibilityLabel={`Open draft ${r.result.ref || ''}`}>
        <Text style={careersStyles.link}>Created {r.result.ref}</Text>
      </Pressable>
    ) : r.result ? <Text style={styles.small}>{r.result.skipped ? `Skipped: ${r.result.skipped}` : 'Skipped'}</Text> : <Text style={careersStyles.caption}>–</Text>),
  };

  return (
    <View>
      {back}
      <Panel style={{ marginBottom: space.xl }}>
        <Inline gap={space.sm} style={{ marginBottom: space.md }}>
          <Text style={careersStyles.h3} accessibilityRole="header">{view.filename}</Text>
          <Badge label={st.label} tone={st.tone} />
        </Inline>
        <KeyValueList items={[
          { label: 'Checked', value: view.createdAt ? `${formatDateTime(view.createdAt)}${by(view.createdBy)}` : 'Just now' },
          { label: 'Imported', value: view.appliedAt ? `${formatDateTime(view.appliedAt)}${by(view.appliedBy)}` : undefined },
          { label: 'Rolled back', value: view.rolledBackAt ? `${formatDateTime(view.rolledBackAt)}${by(view.rolledBackBy)}` : undefined },
          { label: 'Columns read', value: read.length ? read.join(', ') : undefined },
          { label: 'Ignored columns', value: ignored.length ? `${ignored.join(', ')} (export only)` : undefined },
        ]} />
      </Panel>

      <StatGrid style={{ marginBottom: space.sm }}>
        <Stat label="Rows" value={counts.rows} />
        <Stat label="Ready to import" value={counts.valid} tone="good" />
        <Stat label="Possible duplicates" value={counts.duplicates} tone={counts.duplicates ? 'warn' : 'neutral'} />
        <Stat label="With errors" value={counts.invalid} tone={counts.invalid ? 'bad' : 'neutral'} />
        {view.status !== 'previewed' && counts.created !== undefined ? <Stat label="Drafts created" value={counts.created} tone="good" /> : null}
      </StatGrid>
      <Text style={[careersStyles.caption, { marginBottom: space.xl }]}>
        {counts.warnings ? `${plural(counts.warnings, 'row')} can be imported with notes: things the draft still needs, or would benefit from, before it can be submitted for approval. ` : ''}
        Rows with errors are never imported.
      </Text>

      {failure ? (
        <Banner tone="error" title={failure.action === 'apply' ? 'Nothing was imported' : 'The import was not rolled back'} text={errorMessage(failure.error)} style={{ marginBottom: space.lg }}>
          {skipped.length ? (
            <View style={{ marginTop: 6, gap: 2 }}>
              {skipped.slice(0, 50).map((r) => <Text key={r.line} style={styles.small}>Line {r.line}{r.title ? ` (${r.title})` : ''}: {r.reason}</Text>)}
            </View>
          ) : null}
        </Banner>
      ) : null}

      {applied ? (
        <Banner tone="success" title={`Created ${plural(applied.counts.created, 'draft role')}`} style={{ marginBottom: space.lg }}
          text={`${applied.counts.skipped ? `${plural(applied.counts.skipped, 'row was', 'rows were')} skipped: the table below shows each reason. ` : ''}The drafts are not public. Each one needs review and approval before it can be published.`}
          action="See the drafts" onAction={() => nav.navigate('ConsoleRoles', { import: id })} />
      ) : null}

      {rolledBack ? (
        <Panel style={{ marginBottom: space.lg, gap: space.sm }}>
          <Banner tone="success" title={`Removed ${plural(rolledBack.removed.length, 'untouched draft')}`}
            text={rolledBack.kept.length ? `${plural(rolledBack.kept.length, 'role was', 'roles were')} kept, each for the reason shown.` : 'No role had to be kept.'} />
          {rolledBack.kept.length ? (
            <RowList label="Roles kept">
              {rolledBack.kept.map((k) => <DataRow key={k.id} title={`${k.ref} · ${k.title}`} subtitle={k.reason} onPress={() => openRole(k.id)} />)}
            </RowList>
          ) : null}
          {rolledBack.alreadyDeleted ? <Text style={careersStyles.caption}>{plural(rolledBack.alreadyDeleted, 'role')} from this import had already been deleted.</Text> : null}
        </Panel>
      ) : null}

      {view.status === 'previewed' ? (
        <Section title="Create the drafts">
          <Panel style={{ gap: space.md }}>
            <Text style={careersStyles.body}>
              Every role is created as a Draft, owned by the person named in the file or by you. Drafts are not public: each one needs the normal review and approval before it can be published, and imported pay ranges need approval like any other.
            </Text>
            {counts.duplicates ? (
              <CheckRow checked={includeDuplicates} onPress={() => setIncludeDuplicates((v) => !v)}
                label={`Also import the ${plural(counts.duplicates, 'possible duplicate')}`}
                description="Possible duplicates are skipped unless you tick this. Check them first: each one matches a role that already exists or another line of this file." />
            ) : null}
            <Text style={careersStyles.caption}>The rows are checked again when you import, because people, partners and roles may have changed since this check.</Text>
            {canCreate ? (
              <View style={{ gap: 6 }}>
                <Button title={importable ? `Create ${plural(importable, 'draft role')}` : 'Nothing can be imported'} icon="add-circle-outline" full={false}
                  disabled={!importable} onPress={() => { setFailure(null); setConfirm('apply'); }} />
                {!importable ? (
                  <Text style={careersStyles.caption}>No row in this file can be imported{counts.duplicates ? ' unless you include the possible duplicates' : ''}. Fix the file and check it again.</Text>
                ) : null}
              </View>
            ) : (
              <Text style={careersStyles.caption}>Importing creates draft roles, so it also needs the permission "{permissionName(staff, 'roles.edit')}".</Text>
            )}
          </Panel>
        </Section>
      ) : null}

      <Section title="What the check found" subtitle={problems ? `${plural(problems, 'row')} with errors or possible duplicates.` : 'No row has errors or possible duplicates.'}>
        {problems ? (
          <View style={{ marginBottom: space.md, gap: 4 }}>
            <Button title="Download the rows with problems (CSV)" icon="download-outline" variant="ghost" size="sm" full={false} onPress={downloadProblems} disabled={!WEB} />
            <Text style={careersStyles.caption}>{WEB ? 'It lists each of these rows by line number with its problems, so you can fix them in your file and check it again. The download is logged.' : DOWNLOADS_ON_WEB}</Text>
          </View>
        ) : null}
        {downloadError ? <Banner tone="error" text={downloadError} style={{ marginBottom: space.md }} /> : null}
        <View style={{ marginBottom: space.md }}>
          <FilterChips label="Show rows" value={filter} onChange={(v) => { setFilter(v); setRowPage(1); }}
            options={[
              { key: '', label: 'All', count: view.rows.length },
              { key: 'ok', label: 'Ready', count: countOf('ok') },
              { key: 'warning', label: 'With notes', count: countOf('warning') },
              { key: 'duplicate', label: 'Possible duplicates', count: countOf('duplicate') },
              { key: 'error', label: 'With errors', count: countOf('error') },
            ].filter((o) => o.key === '' || o.count)} />
        </View>
        {!pageRows.length ? <EmptyState icon="funnel-outline" title="No rows here" text="Choose another filter." /> : (
          <Table label="Rows in the file" rows={pageRows} rowKey={(r) => String(r.line)}
            columns={[
              { key: 'line', label: 'Line', width: 52, render: (r) => String(r.line) },
              { key: 'title', label: 'Title', flex: 1.3, render: (r) => r.title || 'No title' },
              { key: 'status', label: 'Status', width: 150, render: (r) => { const s = rowStatus(r.status); return <Badge label={s.label} tone={s.tone} />; } },
              { key: 'messages', label: 'Notes', flex: 3, render: (r) => (r.messages.length ? (
                <View style={{ gap: 3 }}>{r.messages.map((m, i) => <Text key={i} style={styles.small}>• {m}</Text>)}</View>
              ) : <Text style={careersStyles.caption}>Nothing to fix.</Text>) },
              ...(hasResults ? [resultColumn] : []),
            ]} />
        )}
        <View style={{ marginTop: space.md }}>
          <Pager page={page} totalPages={pages} onChange={setRowPage} label="Rows pages" />
        </View>
      </Section>

      {view.roles?.length ? (
        <Section title="Roles from this import" action={<Button title="Open in the role list" variant="ghost" size="sm" full={false} onPress={() => nav.navigate('ConsoleRoles', { import: id })} />}>
          <RowList label="Roles from this import">
            {view.roles.map((r) => (
              <DataRow key={r.id} title={`${r.ref} · ${r.title}`} onPress={r.removed ? undefined : () => openRole(r.id)}
                subtitle={r.removed ? 'Removed when the import was rolled back' : undefined}
                meta={r.removed ? <Badge label="Removed" tone="muted" /> : <StatusPill status={r.status} label={r.statusName || r.status} />} />
            ))}
          </RowList>
        </Section>
      ) : null}

      {view.status === 'applied' ? (
        <Section title="Roll back this import">
          <Panel style={{ gap: space.md }}>
            <Text style={careersStyles.body}>
              Rolling back removes the drafts this import created that nobody has touched since: still a draft, not edited, and without applications. Roles that were edited, moved on from draft or have applications are kept, and you will see each one with the reason. The import stays in the list as rolled back.
            </Text>
            <Button title="Roll back this import" icon="arrow-undo-outline" variant="dangerOutline" full={false} onPress={() => { setFailure(null); setConfirm('rollback'); }} />
          </Panel>
        </Section>
      ) : null}

      {view.status === 'rolled_back' ? (
        <Banner tone="info" title="This import was rolled back" text="To import these roles again, check the file again: that starts a new import." />
      ) : null}

      <ConfirmDialog visible={confirm === 'apply'} title={`Create ${plural(importable, 'draft role')}?`} confirmLabel="Create drafts" busy={busy} icon="add-circle-outline"
        message="They are drafts and are not public. Each one still needs review and approval before it can be published. While the drafts are untouched, you can roll the import back."
        onConfirm={() => run('apply')} onCancel={() => setConfirm(null)} />
      <ConfirmDialog visible={confirm === 'rollback'} title="Roll back this import?" confirmLabel="Roll back" destructive busy={busy} icon="arrow-undo-outline"
        message="Untouched drafts from this import are removed. Roles that were edited, moved on from draft or have applications are kept."
        onConfirm={() => run('rollback')} onCancel={() => setConfirm(null)} />
    </View>
  );
}

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, Consolas, monospace' });

const styles = StyleSheet.create({
  mono: { fontFamily: MONO, fontSize: 13, minHeight: 160 },
  code: { fontFamily: MONO, fontSize: 12.5, lineHeight: 18, color: colors.text },
  small: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.textSoft },
});
