/**
 * Team console → Mail. The team's mailboxes read over IMAP and answered over SMTP (services/mail on
 * the server): the platform mailbox from the server's settings and any employee mailboxes added here.
 * Messages are shown as plain text; attachments download, they never open inline.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  API_BASE, AdminApi, AdminMember, MailApi, MailDraft, MailFolder, MailMailbox, MailMailboxAdmin, MailMessage, MailPage, MailPerson, MailSummary,
  errorMessage, tokenStore,
} from '../../api';
import { useLayout } from '../../hooks/useLayout';
import { colors, fonts, radius, space } from '../../theme';
import { Button, ConfirmDialog, EmptyState, ErrorState, InfoNote, Loading, Sheet, TextField, Txt, useToast } from '../../ui';
import { formatDate, formatTime } from '../../utils/format';

const MAX_ATTACH = 2.5 * 1024 * 1024;
const who = (p?: MailPerson[]) => (p && p.length ? p.map((x) => x.name || x.address).join(', ') : '');
const fullWho = (p?: MailPerson[]) => (p && p.length ? p.map((x) => (x.name ? `${x.name} <${x.address}>` : x.address)).join(', ') : '');
const shortDate = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Date.now() - d.getTime() < 20 * 3600e3 && new Date().getDate() === d.getDate() ? formatTime(iso) : formatDate(iso);
};
const size = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Web: fetch with the session and save the file. Apps: not offered (the website downloads). */
async function download(path: string, filename: string) {
  if (Platform.OS !== 'web') throw new Error('Attachments download on the website.');
  const token = await tokenStore.get();
  const res = await fetch(`${API_BASE}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error('The attachment could not be downloaded.');
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function pickAnyFile(): Promise<{ filename: string; contentType: string; data: string; size: number } | null> {
  const DocumentPicker = await import('expo-document-picker');
  const result: any = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false, base64: true } as any);
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  let data: string = asset.base64 || '';
  if (!data && Platform.OS === 'web' && asset.file) {
    data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('The file could not be read.'));
      reader.readAsDataURL(asset.file);
    });
  }
  if (!data && Platform.OS !== 'web') {
    const { File } = require('expo-file-system');
    data = await new File(asset.uri).base64();
  }
  data = data.replace(/^data:[^,]*,/, '');
  if (!data) throw new Error('The file could not be read.');
  return { filename: asset.name || 'file', contentType: asset.mimeType || 'application/octet-stream', data, size: Number(asset.size) || Math.floor((data.length * 3) / 4) };
}

function limitLine(m: MailMailbox) {
  const l = m.limits;
  return `${l.usedLast24h} of ${l.perDay} sent in the last 24 hours · ${l.teamRemaining} left for the team (${l.systemReserve} kept for sign-in codes)`;
}

// ---------------- Main ----------------

export function MailAdmin() {
  const toast = useToast();
  const [data, setData] = useState<Awaited<ReturnType<typeof MailApi.overview>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [boxId, setBoxId] = useState<string | null>(null);
  const [manage, setManage] = useState(false);
  const [compose, setCompose] = useState<MailDraft | null>(null);

  const load = useCallback(() => MailApi.overview().then((d) => {
    setError(null);
    setData(d);
    setBoxId((cur) => (cur && d.mailboxes.some((m) => m.id === cur) ? cur : d.mailboxes[0]?.id || null));
  }).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!data) return <Loading />;
  const box = data.mailboxes.find((m) => m.id === boxId) || null;

  return (
    <View>
      {!data.platformMailConfigured && data.canManage ? (
        <InfoNote tone="amber" style={{ marginBottom: space.md }} text="The platform mailbox is not set on the server (SMTP_HOST, SMTP_USER, SMTP_PASS). Codes and account mail are not being sent." />
      ) : null}
      {data.mailboxes.length > 1 ? (
        <View style={styles.boxes} accessibilityRole="tablist" accessibilityLabel="Mailboxes">
          {data.mailboxes.map((m) => (
            <Pressable key={m.id} onPress={() => setBoxId(m.id)} accessibilityRole="tab" accessibilityState={{ selected: m.id === boxId }}>
              <Text style={[styles.boxLink, m.id === boxId && styles.boxLinkOn]}>{m.displayName ? `${m.displayName} · ` : ''}{m.address}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {box ? (
        <Mailbox key={box.id} box={box} onCompose={setCompose} onManage={data.canManage ? () => setManage(true) : undefined} />
      ) : (
        <EmptyState icon="mail-outline" title="No mailbox for you yet" text={data.canManage ? 'Add a mailbox to read and answer its mail here.' : 'Ask an owner of the console to give you a team mailbox.'}
          action={data.canManage ? 'Add a mailbox' : undefined} onAction={() => setManage(true)} />
      )}
      {compose && box ? (
        <Compose box={box} draft={compose} onClose={() => setCompose(null)} onSent={(limits) => {
          setCompose(null);
          toast.show('Sent');
          setData((d) => (d ? { ...d, mailboxes: d.mailboxes.map((m) => (m.id === box.id ? { ...m, limits } : m)) } : d));
        }} />
      ) : null}
      {manage ? <Manage onClose={() => { setManage(false); load(); }} /> : null}
    </View>
  );
}

// ---------------- One mailbox: folders, list, message ----------------

function Mailbox({ box, onCompose, onManage }: { box: MailMailbox; onCompose: (d: MailDraft) => void; onManage?: () => void }) {
  const toast = useToast();
  const { wide } = useLayout();
  const [folders, setFolders] = useState<MailFolder[] | null>(null);
  const [folder, setFolder] = useState('INBOX');
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [list, setList] = useState<MailPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<number | null>(null);

  const loadFolders = useCallback(() => MailApi.folders(box.id).then((r) => setFolders(r.folders)).catch((e) => setError(errorMessage(e))), [box.id]);
  const loadList = useCallback(() => MailApi.messages(box.id, folder, page, query)
    .then((r) => { setError(null); setList(r); })
    .catch((e) => setError(errorMessage(e)))
    .finally(() => setBusy(false)), [box.id, folder, page, query]);
  useEffect(() => { loadFolders(); }, [loadFolders]);
  useEffect(() => { loadList(); }, [loadList]);
  const refresh = () => { setBusy(true); setError(null); loadFolders(); loadList(); };
  const current = folders?.find((f) => f.path === folder);

  if (open !== null) {
    return (
      <Reader box={box} folder={folder} folders={folders || []} uid={open} onBack={() => { setOpen(null); refresh(); }} onCompose={onCompose}
        onGone={(msg) => { toast.show(msg); setOpen(null); refresh(); }} />
    );
  }

  return (
    <View>
      <View style={[styles.head, !wide && { flexDirection: 'column', alignItems: 'flex-start' }]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt variant="section">{box.displayName || box.address}</Txt>
          {box.displayName ? <Txt variant="caption">{box.address}</Txt> : null}
          <Txt variant="caption" style={{ marginTop: 2 }}>{limitLine(box)}</Txt>
        </View>
        <View style={styles.headActions}>
          {box.canSend ? <Button title="Write" icon="create-outline" size="sm" full={false} onPress={() => onCompose({ to: '', subject: '', text: '' })} /> : null}
          <Button title="Refresh" variant="ghost" size="sm" full={false} onPress={refresh} loading={busy} />
          {onManage ? <Button title="Mailboxes" variant="ghost" size="sm" full={false} onPress={onManage} /> : null}
        </View>
      </View>

      <View style={styles.folders} accessibilityRole="tablist" accessibilityLabel="Folders">
        {(folders || [{ path: 'INBOX', name: 'Inbox', specialUse: '\\Inbox', messages: null, unseen: null }]).map((f) => (
          <Pressable key={f.path} onPress={() => { if (f.path !== folder) setList(null); setFolder(f.path); setPage(1); setQuery(''); setQ(''); }} accessibilityRole="tab" accessibilityState={{ selected: f.path === folder }} hitSlop={4}>
            <Text style={[styles.folder, f.path === folder && styles.folderOn]}>{f.name}{f.unseen ? `  ${f.unseen}` : ''}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.search}>
        <Ionicons name="search" size={16} color={colors.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder={`Search ${current?.name || 'this folder'}`} placeholderTextColor={colors.faint}
          onSubmitEditing={() => { setPage(1); setQuery(q.trim()); }} returnKeyType="search" style={styles.searchInput} accessibilityLabel="Search mail" />
        {query ? <Text style={styles.clear} onPress={() => { setQ(''); setQuery(''); setPage(1); }} accessibilityRole="button">Clear</Text> : null}
      </View>

      {error ? <ErrorState message={error} onRetry={refresh} /> : !list ? <Loading /> : !list.items.length ? (
        <EmptyState icon="mail-open-outline" title={query ? 'Nothing found' : `${current?.name || 'This folder'} is empty`} text={query ? `No message in ${current?.name || 'this folder'} matches “${query}”.` : undefined} />
      ) : (
        <View style={styles.list}>
          {list.items.map((m, i) => <Row key={m.uid} m={m} sent={current?.specialUse === '\\Sent'} last={i === list.items.length - 1} onPress={() => setOpen(m.uid)} />)}
        </View>
      )}
      {list && list.total > list.pageSize ? (
        <View style={styles.pager}>
          <Button title="Newer" variant="ghost" size="sm" full={false} disabled={page <= 1} onPress={() => setPage((p) => Math.max(1, p - 1))} />
          <Txt variant="caption">{(list.page - 1) * list.pageSize + 1}–{Math.min(list.total, list.page * list.pageSize)} of {list.total}</Txt>
          <Button title="Older" variant="ghost" size="sm" full={false} disabled={page >= list.totalPages} onPress={() => setPage((p) => p + 1)} />
        </View>
      ) : null}
    </View>
  );
}

function Row({ m, sent, last, onPress }: { m: MailSummary; sent: boolean; last: boolean; onPress: () => void }) {
  const people = sent ? `To: ${who(m.to) || '—'}` : who(m.from) || '(unknown sender)';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${m.seen ? '' : 'Unread. '}${people}. ${m.subject || '(no subject)'}`}
      style={({ hovered, pressed }: any) => [styles.row, !last && styles.rule, (hovered || pressed) && { backgroundColor: colors.bgTint }]}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
        <Text style={[styles.rowWho, !m.seen && styles.unread]} numberOfLines={1}>{people}</Text>
        {m.hasAttachments ? <Ionicons name="attach" size={14} color={colors.muted} accessibilityLabel="Has attachments" /> : null}
        {m.answered ? <Ionicons name="arrow-undo-outline" size={13} color={colors.muted} accessibilityLabel="Answered" /> : null}
        <Text style={styles.rowDate}>{shortDate(m.date)}</Text>
      </View>
      <Text style={[styles.rowSubject, !m.seen && styles.unread]} numberOfLines={1}>{m.subject || '(no subject)'}</Text>
    </Pressable>
  );
}

const quote = (m: MailMessage) => {
  const lines = m.text.slice(0, 6000).split('\n').map((l) => `> ${l}`).join('\n');
  return `\n\nOn ${m.date ? `${formatDate(m.date)} ${formatTime(m.date)}` : 'an earlier date'}, ${m.from[0]?.name || m.from[0]?.address || 'they'} wrote:\n${lines}`;
};
const re = (s: string, prefix: 'Re' | 'Fwd') => (new RegExp(`^${prefix}:`, 'i').test(s.trim()) ? s : `${prefix}: ${s || '(no subject)'}`);

function Reader({ box, folder, folders, uid, onBack, onCompose, onGone }: {
  box: MailMailbox; folder: string; folders: MailFolder[]; uid: number; onBack: () => void; onCompose: (d: MailDraft) => void; onGone: (msg: string) => void;
}) {
  const toast = useToast();
  const [m, setM] = useState<MailMessage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const use = folders.find((f) => f.path === folder)?.specialUse || (folder === 'INBOX' ? '\\Inbox' : null);
  const load = useCallback(() => { MailApi.message(box.id, folder, uid).then((r) => { setError(null); setM(r); }).catch((e) => setError(errorMessage(e))); }, [box.id, folder, uid]);
  useEffect(() => { load(); }, [load]);

  const act = async (key: string, fn: () => Promise<any>, done: string) => {
    setBusy(key);
    try { await fn(); onGone(done); } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(null); }
  };
  if (error) return <View><BackLink onPress={onBack} /><ErrorState message={error} onRetry={load} /></View>;
  if (!m) return <View><BackLink onPress={onBack} /><Loading /></View>;

  const replyTarget = m.replyTo.length ? m.replyTo : m.from;
  const replyRef = { folder, uid: m.uid, messageId: m.messageId, references: m.references };
  const reply = (all: boolean) => {
    const others = all ? [...m.to, ...m.cc].filter((p) => p.address && p.address !== box.address && !replyTarget.some((r) => r.address === p.address)) : [];
    onCompose({ to: replyTarget.map((p) => p.address).join(', '), cc: others.map((p) => p.address).join(', '), subject: re(m.subject, 'Re'), text: quote(m), replyTo: replyRef });
  };
  const forward = () => onCompose({
    to: '', subject: re(m.subject, 'Fwd'),
    text: `\n\n---------- Forwarded message ----------\nFrom: ${fullWho(m.from)}\nDate: ${m.date ? `${formatDate(m.date)} ${formatTime(m.date)}` : ''}\nSubject: ${m.subject}\nTo: ${fullWho(m.to)}\n\n${m.text.slice(0, 20000)}`,
  });

  return (
    <View>
      <BackLink onPress={onBack} />
      <Text style={styles.subject} accessibilityRole="header">{m.subject || '(no subject)'}</Text>
      <View style={{ marginTop: 8, gap: 2 }}>
        <Meta label="From" value={fullWho(m.from)} />
        <Meta label="To" value={fullWho(m.to)} />
        {m.cc.length ? <Meta label="Cc" value={fullWho(m.cc)} /> : null}
        {m.date ? <Meta label="Date" value={`${formatDate(m.date)}, ${formatTime(m.date)}`} /> : null}
      </View>
      <View style={styles.actions}>
        {box.canSend ? (
          <>
            <Button title="Reply" icon="arrow-undo-outline" size="sm" full={false} onPress={() => reply(false)} />
            {m.to.length + m.cc.length > 1 ? <Button title="Reply all" variant="ghost" size="sm" full={false} onPress={() => reply(true)} /> : null}
            <Button title="Forward" variant="ghost" size="sm" full={false} onPress={forward} />
          </>
        ) : null}
        {use !== '\\Archive' ? <Button title="Archive" variant="ghost" size="sm" full={false} loading={busy === 'archive'} onPress={() => act('archive', () => MailApi.move(box.id, folder, m.uid, 'archive'), 'Archived')} /> : null}
        {use === '\\Junk' ? <Button title="Not spam" variant="ghost" size="sm" full={false} loading={busy === 'inbox'} onPress={() => act('inbox', () => MailApi.move(box.id, folder, m.uid, 'inbox'), 'Moved to Inbox')} />
          : use !== '\\Sent' ? <Button title="Spam" variant="ghost" size="sm" full={false} loading={busy === 'spam'} onPress={() => act('spam', () => MailApi.move(box.id, folder, m.uid, 'spam'), 'Moved to Spam')} /> : null}
        {use === '\\Trash' || use === '\\Junk'
          ? <Button title="Delete for good" variant="ghost" size="sm" full={false} onPress={() => setConfirmDelete(true)} />
          : <Button title="Trash" variant="ghost" size="sm" full={false} loading={busy === 'trash'} onPress={() => act('trash', () => MailApi.move(box.id, folder, m.uid, 'trash'), 'Moved to Trash')} />}
        <Button title="Mark unread" variant="ghost" size="sm" full={false} loading={busy === 'unread'} onPress={() => act('unread', () => MailApi.flags(box.id, folder, m.uid, { seen: false }), 'Marked unread')} />
      </View>
      {m.hadHtml ? <Txt variant="caption" style={{ marginBottom: 8 }}>Shown as plain text. Pictures from the sender are not loaded.</Txt> : null}
      <View style={styles.body}>
        <Text style={styles.bodyText} selectable>{m.text || '(This message has no text.)'}</Text>
      </View>
      {m.attachments.length ? (
        <View style={{ marginTop: space.md }}>
          <Txt variant="overline">Attachments</Txt>
          {m.attachments.map((a) => (
            <Pressable key={a.index} accessibilityRole="link" style={styles.attachment}
              onPress={() => download(MailApi.attachmentPath(box.id, folder, m.uid, a.index), a.filename).catch((e) => toast.show(errorMessage(e), 'error'))}>
              <Ionicons name="download-outline" size={16} color={colors.primaryText} />
              <Text style={styles.attachmentText}>{a.filename}</Text>
              <Text style={styles.rowDate}>{size(a.size)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <ConfirmDialog visible={confirmDelete} title="Delete this message for good?" message="It is removed from the mailbox and cannot be brought back." confirmLabel="Delete" destructive icon="trash-outline"
        onCancel={() => setConfirmDelete(false)} onConfirm={() => { setConfirmDelete(false); act('delete', () => MailApi.remove(box.id, folder, m.uid), 'Deleted'); }} />
    </View>
  );
}

const BackLink = ({ onPress }: { onPress: () => void }) => (
  <Pressable onPress={onPress} accessibilityRole="button" style={styles.back} hitSlop={6}>
    <Ionicons name="chevron-back" size={18} color={colors.primaryText} />
    <Text style={styles.backText}>Back to the list</Text>
  </Pressable>
);
const Meta = ({ label, value }: { label: string; value: string }) => (
  <Text style={styles.meta} selectable><Text style={styles.metaLabel}>{label}  </Text>{value}</Text>
);

// ---------------- Compose ----------------

function Compose({ box, draft, onClose, onSent }: { box: MailMailbox; draft: MailDraft; onClose: () => void; onSent: (limits: MailMailbox['limits']) => void }) {
  const [to, setTo] = useState(draft.to);
  const [cc, setCc] = useState(draft.cc || '');
  const [bcc, setBcc] = useState(draft.bcc || '');
  const [showCc, setShowCc] = useState(Boolean(draft.cc || draft.bcc));
  const [subject, setSubject] = useState(draft.subject);
  const [text, setText] = useState(draft.text);
  const [files, setFiles] = useState<{ filename: string; contentType: string; data: string; size: number }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const total = files.reduce((n, f) => n + f.size, 0);

  const attach = async () => {
    setError(null);
    try {
      const f = await pickAnyFile();
      if (!f) return;
      if (total + f.size > MAX_ATTACH) { setError('Attachments can be 2.5 MB in total.'); return; }
      setFiles((s) => [...s, f]);
    } catch (e) { setError(errorMessage(e)); }
  };
  const send = async () => {
    setError(null);
    setBusy(true);
    try {
      const r = await MailApi.send(box.id, {
        to, cc: showCc ? cc : '', bcc: showCc ? bcc : '', subject, text, replyTo: draft.replyTo,
        attachments: files.map(({ filename, contentType, data }) => ({ filename, contentType, data })),
      });
      onSent(r.limits);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <Sheet visible onClose={onClose} title={draft.replyTo ? 'Reply' : 'New message'} maxWidth={680}>
      <ScrollView style={{ maxHeight: 640 }} keyboardShouldPersistTaps="handled">
        <Txt variant="caption" style={{ marginBottom: space.sm }}>From {box.displayName ? `${box.displayName} <${box.address}>` : box.address}</Txt>
        <TextField label="To" value={to} onChangeText={setTo} placeholder="name@example.in, another@example.in" autoCapitalize="none" keyboardType="email-address" containerStyle={styles.field} />
        {showCc ? (
          <>
            <TextField label="Cc" value={cc} onChangeText={setCc} autoCapitalize="none" keyboardType="email-address" containerStyle={styles.field} />
            <TextField label="Bcc" value={bcc} onChangeText={setBcc} autoCapitalize="none" keyboardType="email-address" containerStyle={styles.field} />
          </>
        ) : <Text style={styles.inlineLink} onPress={() => setShowCc(true)} accessibilityRole="button">Add Cc or Bcc</Text>}
        <TextField label="Subject" value={subject} onChangeText={setSubject} maxLength={250} containerStyle={styles.field} />
        <TextField label="Message" value={text} onChangeText={setText} multiline style={{ minHeight: 220, textAlignVertical: 'top' }} containerStyle={styles.field} />
        {files.map((f, i) => (
          <View key={`${f.filename}-${i}`} style={styles.fileRow}>
            <Ionicons name="attach" size={16} color={colors.muted} />
            <Text style={styles.attachmentText} numberOfLines={1}>{f.filename}</Text>
            <Text style={styles.rowDate}>{size(f.size)}</Text>
            <Text style={styles.inlineLink} onPress={() => setFiles((s) => s.filter((_, j) => j !== i))} accessibilityRole="button">Remove</Text>
          </View>
        ))}
        <Text style={styles.inlineLink} onPress={attach} accessibilityRole="button">Attach a file</Text>
        {!draft.replyTo && /^Fwd:/i.test(draft.subject) ? <Txt variant="caption" style={{ marginTop: 6 }}>Attachments of the original message are not included; download and attach the ones you need.</Txt> : null}
        <Txt variant="caption" style={{ marginTop: space.md }}>
          {box.limits.teamRemaining} of the team’s {Math.max(0, box.limits.perDay - box.limits.systemReserve)} messages left in the last 24 hours. Each person in To, Cc and Bcc counts as one; at most {box.limits.maxRecipients} a message.
        </Txt>
        {error ? <InfoNote tone="red" text={error} style={{ marginTop: space.sm }} /> : null}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: space.md, marginBottom: space.sm }}>
          <Button title="Send" icon="send-outline" full={false} onPress={send} loading={busy} disabled={!to.trim() || !text.trim()} />
          <Button title="Cancel" variant="ghost" full={false} onPress={onClose} />
        </View>
      </ScrollView>
    </Sheet>
  );
}

// ---------------- Managing mailboxes ----------------

function Manage({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [data, setData] = useState<MailMailboxAdmin[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [people, setPeople] = useState<string | null>(null);
  const [password, setPassword] = useState<string | null>(null);
  const [removing, setRemoving] = useState<MailMailboxAdmin | null>(null);
  const load = useCallback(() => { MailApi.mailboxes().then((r) => { setError(null); setData(r.mailboxes); }).catch((e) => setError(errorMessage(e))); }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <Sheet visible onClose={onClose} title="Team mailboxes" maxWidth={720}>
      <ScrollView style={{ maxHeight: 640 }} keyboardShouldPersistTaps="handled">
        {error ? <ErrorState message={error} onRetry={load} /> : !data ? <Loading /> : (
          <View>
            {data.map((m) => (
              <View key={m.id} style={[styles.manageBox, styles.rule]}>
                <Txt variant="label">{m.displayName ? `${m.displayName} · ` : ''}{m.address}</Txt>
                <Txt variant="caption">{m.system ? 'Platform mailbox (sign-in codes and account mail go out from here). Set on the server.' : `Added mailbox · incoming ${m.incoming} · outgoing ${m.outgoing}`}</Txt>
                <Txt variant="caption">{limitLine(m)}</Txt>
                <View style={{ marginTop: 8 }}>
                  {m.people.length ? m.people.map((p) => (
                    <View key={p.userId} style={styles.personRow}>
                      <Text style={styles.personText}>{p.name} · {p.email} · {p.canSend ? 'reads and sends' : 'reads only'}</Text>
                      <Text style={styles.inlineLink} accessibilityRole="button" onPress={() => MailApi.revoke(m.id, p.userId).then(load).catch((e) => toast.show(errorMessage(e), 'error'))}>Remove</Text>
                    </View>
                  )) : <Txt variant="caption">Only people who manage team mail open this mailbox.</Txt>}
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 6 }}>
                  <Text style={styles.inlineLink} onPress={() => setPeople(m.id)} accessibilityRole="button">Give someone access</Text>
                  {!m.system ? <Text style={styles.inlineLink} onPress={() => setPassword(m.id)} accessibilityRole="button">Change password</Text> : null}
                  {!m.system ? <Text style={[styles.inlineLink, { color: colors.dangerStrong }]} onPress={() => setRemoving(m)} accessibilityRole="button">Remove mailbox</Text> : null}
                </View>
              </View>
            ))}
            {adding ? <AddMailbox onDone={() => { setAdding(false); load(); }} onCancel={() => setAdding(false)} />
              : <Button title="Add a mailbox" icon="add" variant="secondary" full={false} onPress={() => setAdding(true)} style={{ marginTop: space.md }} />}
          </View>
        )}
      </ScrollView>
      {people ? <GrantSheet mailboxId={people} onClose={() => { setPeople(null); load(); }} /> : null}
      {password ? <PasswordSheet mailboxId={password} onClose={() => { setPassword(null); load(); }} /> : null}
      <ConfirmDialog visible={!!removing} title={`Remove ${removing?.address}?`} message="The console stops reading and sending from this mailbox. The mailbox itself and its mail stay with your mail provider." confirmLabel="Remove" destructive icon="trash-outline"
        onCancel={() => setRemoving(null)} onConfirm={() => { const r = removing!; setRemoving(null); MailApi.removeMailbox(r.id).then(() => { toast.show('Mailbox removed'); load(); }).catch((e) => toast.show(errorMessage(e), 'error')); }} />
    </Sheet>
  );
}

function AddMailbox({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [f, setF] = useState({ address: '', password: '', displayName: '', smtpHost: 'smtpout.secureserver.net', smtpPort: '465', imapHost: 'imap.secureserver.net', imapPort: '993', dailyLimit: '500' });
  const [advanced, setAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [k]: v }));
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await MailApi.addMailbox({ address: f.address.trim(), password: f.password, displayName: f.displayName.trim(), smtpHost: f.smtpHost.trim(), smtpPort: Number(f.smtpPort), imapHost: f.imapHost.trim(), imapPort: Number(f.imapPort), dailyLimit: Number(f.dailyLimit) });
      onDone();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <View style={styles.addBox}>
      <Txt variant="label" style={{ marginBottom: 4 }}>Add a mailbox</Txt>
      <Txt variant="caption" style={{ marginBottom: space.sm }}>For example an employee’s own address. The address and password are checked with the mail servers before anything is saved; the password is stored encrypted and never shown again.</Txt>
      <TextField label="Email address" value={f.address} onChangeText={set('address')} autoCapitalize="none" keyboardType="email-address" containerStyle={styles.field} />
      <TextField label="Mailbox password" value={f.password} onChangeText={set('password')} secureTextEntry autoCapitalize="none" containerStyle={styles.field} />
      <TextField label="Name shown to recipients" optional value={f.displayName} onChangeText={set('displayName')} placeholder="Priya from Sambandh Setu" containerStyle={styles.field} />
      {advanced ? (
        <>
          <TextField label="Outgoing server (SMTP)" value={f.smtpHost} onChangeText={set('smtpHost')} autoCapitalize="none" containerStyle={styles.field} />
          <TextField label="Outgoing port" value={f.smtpPort} onChangeText={set('smtpPort')} keyboardType="number-pad" containerStyle={styles.field} />
          <TextField label="Incoming server (IMAP)" value={f.imapHost} onChangeText={set('imapHost')} autoCapitalize="none" containerStyle={styles.field} />
          <TextField label="Incoming port" value={f.imapPort} onChangeText={set('imapPort')} keyboardType="number-pad" containerStyle={styles.field} />
          <TextField label="Messages a day allowed by the provider" value={f.dailyLimit} onChangeText={set('dailyLimit')} keyboardType="number-pad" helper="GoDaddy Professional Email: 500 a day per mailbox over SMTP." containerStyle={styles.field} />
        </>
      ) : <Text style={styles.inlineLink} onPress={() => setAdvanced(true)} accessibilityRole="button">Servers: GoDaddy (smtpout and imap.secureserver.net). Change</Text>}
      {error ? <InfoNote tone="red" text={error} style={{ marginTop: space.sm }} /> : null}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: space.md }}>
        <Button title="Check and add" full={false} onPress={save} loading={busy} disabled={!f.address.trim() || !f.password} />
        <Button title="Cancel" variant="ghost" full={false} onPress={onCancel} />
      </View>
    </View>
  );
}

function GrantSheet({ mailboxId, onClose }: { mailboxId: string; onClose: () => void }) {
  const toast = useToast();
  const [staff, setStaff] = useState<AdminMember[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [canSend, setCanSend] = useState(true);
  useEffect(() => { AdminApi.members({ role: 'staff' }).then((r) => setStaff(r.items)).catch((e) => setError(errorMessage(e))); }, []);
  const give = (m: AdminMember) => MailApi.grant(mailboxId, m.id, canSend).then(() => { toast.show(`${m.name} can open this mailbox`); onClose(); }).catch((e) => setError(errorMessage(e)));
  return (
    <Sheet visible onClose={onClose} title="Give someone access" maxWidth={520}>
      <Txt variant="caption" style={{ marginBottom: space.sm }}>People on the team (a role with console access). Their role needs the “mail.use” permission, which Support and Admin have.</Txt>
      <View style={{ flexDirection: 'row', gap: 16, marginBottom: space.sm }}>
        <Text style={[styles.folder, canSend && styles.folderOn]} onPress={() => setCanSend(true)} accessibilityRole="radio" accessibilityState={{ checked: canSend }}>Reads and sends</Text>
        <Text style={[styles.folder, !canSend && styles.folderOn]} onPress={() => setCanSend(false)} accessibilityRole="radio" accessibilityState={{ checked: !canSend }}>Reads only</Text>
      </View>
      {error ? <InfoNote tone="red" text={error} style={{ marginBottom: space.sm }} /> : null}
      <ScrollView style={{ maxHeight: 380 }}>
        {staff === null ? <Loading /> : staff.length ? staff.map((m, i) => (
          <Pressable key={m.id} onPress={() => give(m)} accessibilityRole="button" style={({ hovered }: any) => [styles.row, i < staff.length - 1 && styles.rule, hovered && { backgroundColor: colors.bgTint }]}>
            <Text style={styles.rowWho}>{m.name}</Text>
            <Text style={styles.rowSubject}>{m.email} · {m.role.replace('_', ' ')}</Text>
          </Pressable>
        )) : <Txt variant="caption">Nobody on the team yet. Give a member a role in Members first.</Txt>}
      </ScrollView>
    </Sheet>
  );
}

function PasswordSheet({ mailboxId, onClose }: { mailboxId: string; onClose: () => void }) {
  const toast = useToast();
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    try { await MailApi.updateMailbox(mailboxId, { password: pw }); toast.show('Password checked and saved'); onClose(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible onClose={onClose} title="Change the mailbox password" maxWidth={460}>
      <Txt variant="caption" style={{ marginBottom: space.sm }}>Use the password set with your mail provider. It is checked before it is saved.</Txt>
      <TextField label="New password" value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" containerStyle={styles.field} />
      {error ? <InfoNote tone="red" text={error} style={{ marginTop: space.sm }} /> : null}
      <Button title="Check and save" onPress={save} loading={busy} disabled={!pw} style={{ marginTop: space.md }} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  boxes: { flexDirection: 'row', flexWrap: 'wrap', gap: 18, marginBottom: space.md },
  boxLink: { fontFamily: fonts.medium, fontSize: 14, color: colors.muted, paddingVertical: 4 },
  boxLinkOn: { color: colors.text, fontFamily: fonts.semibold, textDecorationLine: 'underline' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: space.md },
  headActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  folders: { flexDirection: 'row', flexWrap: 'wrap', gap: 18, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 8, marginBottom: space.md },
  folder: { fontFamily: fonts.medium, fontSize: 14, color: colors.muted, paddingVertical: 4 },
  folderOn: { color: colors.primaryText, fontFamily: fonts.semibold },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: 12, minHeight: 42, marginBottom: space.md, backgroundColor: colors.surface },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: colors.text, paddingVertical: 8, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null) },
  clear: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primaryText },
  list: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.surface },
  row: { paddingVertical: 12, paddingHorizontal: 14 },
  rule: { borderBottomWidth: 1, borderBottomColor: colors.border },
  rowWho: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  rowSubject: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.textSoft, marginTop: 2 },
  rowDate: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted },
  unread: { fontFamily: fonts.bold, color: colors.text },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.md },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: space.md, minHeight: 32 },
  backText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primaryText },
  subject: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 28, color: colors.text },
  meta: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.textSoft },
  metaLabel: { fontFamily: fonts.semibold, color: colors.muted },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: space.md },
  body: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.md },
  bodyText: { fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 23, color: colors.text },
  attachment: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  attachmentText: { flexShrink: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.primaryText },
  field: { marginBottom: space.sm },
  inlineLink: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.primaryText, paddingVertical: 6 },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  manageBox: { paddingVertical: space.md },
  personRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 2 },
  personText: { flex: 1, fontFamily: fonts.regular, fontSize: 13, color: colors.textSoft },
  addBox: { marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
});
