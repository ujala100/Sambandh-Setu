import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius, space } from '../../theme';
import { useLoad } from '../../hooks/useAsync';
import { ToggleRow, useToast } from '../../ui';
import { Hiring } from '../../careers/api';
import { formatDate } from '../../careers/format';
import type { HiringSettings, MessageTemplate, StaffMe } from '../../careers/types';
import { Banner, Button, ConsoleLayout, DataRow, EmptyState, ErrorState, Panel, Section, SkeletonList, TextField, careersStyles, fieldError } from '../../careers/ui';
import { Badge, Columns, FormSheet, Inline, RowList, formError, holds, permissionName } from '../../careers/ui/admin-kit';

type Form = { contactEmail: string; emailCandidates: boolean; alertEmails: boolean; closingSoonDays: string; retentionMonths: string; privacyResponseDays: string };
type NumberField = 'closingSoonDays' | 'retentionMonths' | 'privacyResponseDays';

/** The ranges common.js updateSettings accepts. */
const RANGES: Record<NumberField, [number, number]> = { closingSoonDays: [1, 30], retentionMonths: [1, 60], privacyResponseDays: [1, 90] };
const SETTING_FIELDS = ['contactEmail', 'emailCandidates', 'alertEmails', 'closingSoonDays', 'retentionMonths', 'privacyResponseDays'];
const PLACEHOLDERS: { token: string; what: string }[] = [
  { token: '{{name}}', what: "the candidate's first name" },
  { token: '{{role}}', what: "the role's title" },
  { token: '{{stage}}', what: 'the name of their stage, as the candidate sees it' },
  { token: '{{when}}', what: 'the date and time of their next scheduled interview, in its time zone' },
];
const KEY_PATTERN = /^[a-z][a-z0-9_]{2,39}$/;

const toForm = (s: HiringSettings): Form => ({
  contactEmail: s.contactEmail || '', emailCandidates: !!s.emailCandidates, alertEmails: !!s.alertEmails, closingSoonDays: String(s.closingSoonDays),
  retentionMonths: String(s.retentionMonths), privacyResponseDays: String(s.privacyResponseDays),
});
const same = (a: Form, b: Form) => JSON.stringify(a) === JSON.stringify(b);

export function ConsoleSettings() {
  return (
    <ConsoleLayout section="settings" title="Settings" subtitle="Hiring settings for the whole careers site, and the message templates the hiring team starts from.">
      {(staff) => <SettingsPage staff={staff} />}
    </ConsoleLayout>
  );
}

function SettingsPage({ staff }: { staff: StaffMe }) {
  const showTemplates = holds(staff, 'templates.manage') || holds(staff, 'applications.manage');
  return (
    <View>
      <SettingsForm staff={staff} />
      {showTemplates ? <Templates staff={staff} /> : null}
    </View>
  );
}

function SettingsForm({ staff }: { staff: StaffMe }) {
  const toast = useToast();
  const view = useLoad(() => Hiring.settings(), []);
  const [base, setBase] = useState<Form | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [local, setLocal] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const dirty = !!form && !!base && !same(form, base);

  // A reload (for example when the page comes back into focus) replaces the form only when nothing was changed in it.
  useEffect(() => {
    if (!view.data) return;
    const fresh = toForm(view.data.settings);
    if (!form || !dirty) {
      setBase(fresh);
      setForm(fresh);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.data]);

  if (!view.data || !form) {
    return (
      <View style={{ marginBottom: space.xl }}>
        {view.loading || !view.error ? <SkeletonList rows={5} /> : <ErrorState message={view.error} onRetry={view.reload} />}
      </View>
    );
  }
  const { canEdit, emailConfigured } = view.data;
  const set = <K extends keyof Form>(key: K) => (value: Form[K]) => setForm((f) => (f ? { ...f, [key]: value } : f));

  const save = async () => {
    const errs: Partial<Record<keyof Form, string>> = {};
    const email = form.contactEmail.trim();
    if (email && !/^\S+@\S+\.\S+$/.test(email)) errs.contactEmail = 'Enter a valid email address, or leave it empty.';
    (Object.keys(RANGES) as NumberField[]).forEach((k) => {
      const [min, max] = RANGES[k];
      const n = Number(form[k]);
      if (!/^\d+$/.test(form[k].trim()) || n < min || n > max) errs[k] = `Enter a whole number from ${min} to ${max}.`;
    });
    setLocal(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setError(null);
    try {
      const r = await Hiring.saveSettings({
        contactEmail: email, emailCandidates: form.emailCandidates, alertEmails: form.alertEmails, closingSoonDays: Number(form.closingSoonDays),
        retentionMonths: Number(form.retentionMonths), privacyResponseDays: Number(form.privacyResponseDays),
      });
      view.setData(r);
      const fresh = toForm(r.settings);
      setBase(fresh);
      setForm(fresh);
      toast.show('Settings saved');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const err = (k: keyof Form) => local[k] || fieldError(error, k);
  const general = formError(error, SETTING_FIELDS);
  return (
    <View>
      {!canEdit ? (
        <Banner tone="info" style={{ marginBottom: space.lg }}
          text={`You can read these settings. Changing them needs the permission "${permissionName(staff, 'settings.manage')}".`} />
      ) : null}

      <Section title="Contact">
        <Panel>
          <TextField label="Contact email" optional value={form.contactEmail} onChangeText={set('contactEmail')} editable={canEdit} keyboardType="email-address"
            autoCapitalize="none" autoCorrect={false} placeholder="careers@example.com" error={err('contactEmail')} containerStyle={{ marginBottom: 0 }}
            helper="Shown on the careers site and in the privacy notice candidates read, and used for every role without a contact email of its own. A role needs one of the two before it can be submitted for approval. Leave it empty to show none." />
        </Panel>
      </Section>

      <Section title="Email to candidates">
        <Panel style={{ gap: space.sm }}>
          <ToggleRow title="Email candidates a copy of each message" value={form.emailCandidates} onChange={set('emailCandidates')} disabled={!canEdit}
            description="Messages always appear in the candidate's careers account. When this is on, a copy is also emailed to candidates who have not turned email off. It is off by default." />
          <ToggleRow title="Email job alerts" value={form.alertEmails} onChange={set('alertEmails')} disabled={!canEdit} last
            description="Candidates who saved a job alert always see new matching roles in their careers account. When this is on, a daily run also emails them, at most once a day, if their address is confirmed and they have not turned email off. These emails stop short of the mailbox's daily reserve for sign-in codes. It is off by default." />
          {emailConfigured ? (
            <Text style={careersStyles.caption}>Email delivery is set up for this site.</Text>
          ) : (
            <Banner tone={form.emailCandidates || form.alertEmails ? 'warning' : 'info'}
              text="Email delivery is not set up for this site, so nothing is emailed, even with these on. Messages and new roles still appear in candidates' careers accounts." />
          )}
          {err('emailCandidates') ? <Text style={styles.error}>{err('emailCandidates')}</Text> : null}
          {err('alertEmails') ? <Text style={styles.error}>{err('alertEmails')}</Text> : null}
        </Panel>
      </Section>

      <Section title="Listings">
        <Panel>
          <TextField label='Days before the deadline to show "Closing soon"' value={form.closingSoonDays} onChangeText={set('closingSoonDays')} editable={canEdit}
            keyboardType="number-pad" maxLength={2} error={err('closingSoonDays')} containerStyle={{ marginBottom: 0, maxWidth: 420 }}
            helper="1 to 30. From this many days before its application deadline, an open role shows as Closing soon on the careers site." />
        </Panel>
      </Section>

      <Section title="Privacy and retention">
        <Panel style={{ gap: space.md }}>
          <Banner tone="warning" text="The retention period and the answer time need review by a qualified person for each country you hire in." />
          <Columns>
            <TextField label="Keep closed applications for (months)" value={form.retentionMonths} onChangeText={set('retentionMonths')} editable={canEdit}
              keyboardType="number-pad" maxLength={2} error={err('retentionMonths')} containerStyle={{ marginBottom: 0 }}
              helper="1 to 60. When an application closes, it is kept this long and then erased by retention. Applications that closed already keep the date set when they closed. The privacy notice quotes this period." />
            <TextField label="Answer privacy requests within (days)" value={form.privacyResponseDays} onChangeText={set('privacyResponseDays')} editable={canEdit}
              keyboardType="number-pad" maxLength={2} error={err('privacyResponseDays')} containerStyle={{ marginBottom: 0 }}
              helper="1 to 90. Sets the answer date of new privacy requests. The privacy notice quotes it." />
          </Columns>
        </Panel>
      </Section>

      {canEdit ? (
        <View style={{ gap: space.sm, marginBottom: space.x3 }}>
          {general ? <Banner tone="error" text={general} /> : null}
          <Inline gap={space.sm}>
            <Button title="Save settings" icon="save-outline" full={false} loading={busy} disabled={!dirty} onPress={save} />
            {dirty ? <Button title="Undo changes" variant="ghost" full={false} onPress={() => { if (base) setForm(base); setLocal({}); setError(null); }} /> : null}
          </Inline>
          <Text style={careersStyles.caption}>Saved changes apply straight away and are recorded in the audit log.</Text>
        </View>
      ) : null}
    </View>
  );
}

// ---------------- Message templates ----------------

function Templates({ staff }: { staff: StaffMe }) {
  const toast = useToast();
  const canManage = holds(staff, 'templates.manage');
  const list = useLoad(() => Hiring.messageTemplates(), []);
  const [open, setOpen] = useState<MessageTemplate | 'new' | null>(null);
  const items = list.data?.items || [];

  return (
    <Section title="Message templates" subtitle="A template only fills the message editor. The person sending a message reads and edits it before it goes."
      action={canManage ? <Button title="New template" icon="add-circle-outline" variant="outline" size="sm" full={false} onPress={() => setOpen('new')} /> : undefined}>
      <Panel style={{ gap: space.sm, marginBottom: space.md }}>
        <Text style={careersStyles.label}>Placeholders</Text>
        {PLACEHOLDERS.map((p) => (
          <Text key={p.token} style={careersStyles.body}><Text style={styles.code}>{p.token}</Text> {p.what}</Text>
        ))}
        <Text style={careersStyles.caption}>
          A placeholder with nothing to fill it, such as {'{{when}}'} without a scheduled interview, becomes [when]. A message cannot be sent while it has text in [square brackets], so use square brackets for anything the sender must write.
        </Text>
      </Panel>
      {!canManage ? (
        <Text style={[careersStyles.caption, { marginBottom: space.md }]}>You can read the templates. Changing them needs the permission "{permissionName(staff, 'templates.manage')}".</Text>
      ) : null}
      {list.loading && !list.data ? <SkeletonList rows={3} /> : list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : !items.length ? (
        <EmptyState icon="mail-outline" title="No message templates yet" text={canManage ? 'Create one for messages the team often sends.' : undefined}
          action={canManage ? 'New template' : undefined} onAction={canManage ? () => setOpen('new') : undefined} />
      ) : (
        <RowList label="Message templates">
          {items.map((t) => (
            <DataRow key={t.key} title={t.name} onPress={() => setOpen(t)} accessibilityLabel={`${t.name}. ${canManage ? 'Edit' : 'Read'}`}
              subtitle={`${t.subject}${t.updatedAt ? ` · changed ${formatDate(t.updatedAt)}` : ''}`}
              meta={t.builtIn ? <Badge label="Built in" tone="muted" /> : undefined} />
          ))}
        </RowList>
      )}
      {open ? (
        <TemplateSheet template={open === 'new' ? null : open} keys={items.map((t) => t.key)} canManage={canManage} onClose={() => setOpen(null)}
          onSaved={(next, name) => { list.setData({ items: next }); setOpen(null); toast.show(`Template "${name}" saved`); }} />
      ) : null}
    </Section>
  );
}

type Sel = { start: number; end: number };

function TemplateSheet({ template, keys, canManage, onClose, onSaved }: {
  template: MessageTemplate | null; keys: string[]; canManage: boolean; onClose: () => void; onSaved: (items: MessageTemplate[], name: string) => void;
}) {
  const isNew = !template;
  const [key, setKey] = useState('');
  const [name, setName] = useState(template?.name || '');
  const [subject, setSubject] = useState(template?.subject || '');
  const [body, setBody] = useState(template?.body || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [target, setTarget] = useState<'subject' | 'body'>('body');
  const sel = useRef<{ subject: Sel; body: Sel }>({ subject: { start: subject.length, end: subject.length }, body: { start: body.length, end: body.length } });

  const keyError = isNew && key
    ? !KEY_PATTERN.test(key) ? 'Use 3 to 40 lowercase letters, numbers or underscores, starting with a letter.'
      : keys.includes(key) ? 'A template with this key exists. Open it from the list to change it.' : undefined
    : undefined;
  const ready = canManage && name.trim().length >= 3 && !!subject.trim() && !!body.trim() && (!isNew || (!!key && !keyError));

  const insert = (token: string) => {
    const value = target === 'subject' ? subject : body;
    const s = sel.current[target];
    const start = Math.min(s.start, value.length);
    const end = Math.min(Math.max(s.end, start), value.length);
    const next = value.slice(0, start) + token + value.slice(end);
    sel.current[target] = { start: start + token.length, end: start + token.length };
    if (target === 'subject') setSubject(next); else setBody(next);
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await Hiring.saveMessageTemplate(isNew ? key : template!.key, { name: name.trim(), subject: subject.trim(), body: body.trim() });
      onSaved(r.items, name.trim());
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const general = formError(error, ['name', 'subject', 'message']);
  const title = isNew ? 'New message template' : canManage ? `Edit "${template?.name}"` : template?.name || 'Message template';
  return (
    <FormSheet visible title={title} onClose={onClose} maxWidth={640}
      subtitle={!isNew && template?.builtIn ? 'A built-in template. You can change its wording.' : undefined}
      footer={canManage ? (
        <>
          <Button title="Cancel" variant="ghost" full={false} onPress={onClose} />
          <Button title={isNew ? 'Create the template' : 'Save the template'} full={false} loading={busy} disabled={!ready} onPress={save} />
        </>
      ) : <Button title="Close" variant="ghost" full={false} onPress={onClose} />}>
      {isNew ? (
        <TextField label="Key" required value={key} onChangeText={(v) => setKey(v.trim().toLowerCase())} autoCapitalize="none" autoCorrect={false} maxLength={40}
          placeholder="interview_reminder" error={keyError} helper="A short name for the system. It cannot be changed later." />
      ) : null}
      <TextField label="Name" required value={name} onChangeText={setName} editable={canManage} maxLength={60} error={fieldError(error, 'name')}
        helper="What the team sees when choosing a template. 3 to 60 characters." />
      <TextField label="Subject" required value={subject} onChangeText={setSubject} editable={canManage} maxLength={160} error={fieldError(error, 'subject')}
        onFocus={() => setTarget('subject')} onSelectionChange={(e) => { sel.current.subject = e.nativeEvent.selection; }} />
      <TextField label="Message" required value={body} onChangeText={setBody} editable={canManage} multiline maxLength={5000} counter={5000} error={fieldError(error, 'message')}
        onFocus={() => setTarget('body')} onSelectionChange={(e) => { sel.current.body = e.nativeEvent.selection; }} style={{ minHeight: 180 }} />
      {canManage ? (
        <View style={{ marginBottom: space.md, gap: 6 }}>
          <Text style={careersStyles.label}>Insert a placeholder into the {target === 'subject' ? 'subject' : 'message'}</Text>
          <Inline gap={space.sm}>
            {PLACEHOLDERS.map((p) => (
              <Pressable key={p.token} onPress={() => insert(p.token)} accessibilityRole="button" accessibilityLabel={`Insert ${p.token}: ${p.what}`}
                style={({ hovered }: any) => [styles.token, hovered && { borderColor: colors.primaryLine }]}>
                <Text style={styles.code}>{p.token}</Text>
              </Pressable>
            ))}
          </Inline>
        </View>
      ) : null}
      {general ? <Banner tone="error" text={general} /> : null}
    </FormSheet>
  );
}

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, Consolas, monospace' });

const styles = StyleSheet.create({
  code: { fontFamily: MONO, fontSize: 13, color: colors.text },
  token: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.surface },
  error: { fontFamily: fonts.regular, fontSize: 13, color: colors.danger },
});
