import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { colors, fonts, radius, space } from '../../theme';
import { useLoad } from '../../hooks/useAsync';
import { Chip, ConfirmDialog, RadioRow, useToast } from '../../ui';
import { errorMessage, Hiring } from '../../careers/api';
import { formatDate, formatDateTime, timeAgo } from '../../careers/format';
import type { InviteResult, RoleOption, StaffMe, TeamMember } from '../../careers/types';
import {
  Banner, Button, ConsoleLayout, DataRow, EmptyState, ErrorState, FilterChips, KeyValueList, Pager, Panel, SearchBar, Select, SkeletonList, TextField,
  careersStyles, fieldError, isCode,
} from '../../careers/ui';
import { BackLink, Badge, Columns, FormSheet, Inline, NoAccess, RowList, Split, Tone, copyToClipboard, formError, holds, useSplit } from '../../careers/ui/admin-kit';

// Shapes from services/hiring/staff.js (viewMember, removeMember / leftWithout).
type Member = TeamMember & { partner: { id: string; name: string; status?: string } | null };
type NeedsAttention = {
  roles: { id: string; ref: string; title: string; status: string; statusName?: string; missing: string[] }[];
  applications: { id: string; ref: string; role: { id: string; ref: string; title: string }; missing: string[] }[];
  interviews: { id: string; title: string; startsAt: string; applicationId: string; applicationRef: string; role: { id: string; title: string }; panelLeft: number }[];
};
type Removal = { removed: boolean; member: Member; needsAttention: NeedsAttention };
type StatusAction = 'suspend' | 'reactivate' | 'restore' | 'remove';
type Dialog = { kind: 'invite' } | { kind: 'resend'; member: Member } | { kind: 'role'; member: Member } | { kind: 'confirm'; action: StatusAction; member: Member };
type OpenScreen = 'ConsoleRole' | 'ConsoleApplication';

/** staff.js INVITE_DAYS: an invitation link works once, for this many days. */
const INVITE_DAYS = 14;
const STATUS_TONE: Record<string, Tone> = { active: 'good', invited: 'info', suspended: 'warn', removed: 'muted' };
const PARTNER_STATUS: Record<string, string> = { pending: 'waiting for approval', approved: 'approved', suspended: 'suspended' };
const DUTY: Record<string, string> = { owner: 'an owner', recruiter: 'a recruiter', hiring_manager: 'a hiring manager' };
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const needs = (missing: string[]) => `Needs ${missing.map((m) => DUTY[m] || m).join(' and ')}`;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export function ConsoleTeam() {
  return (
    <ConsoleLayout section="team" title="Team" subtitle="Everyone who can use the hiring console, and the hiring role that decides what each person can do.">
      {(staff) => (holds(staff, 'team.manage') ? <TeamPage staff={staff} /> : <NoAccess staff={staff} permissions={['team.manage']} />)}
    </ConsoleLayout>
  );
}

function StatusBadge({ member }: { member: Member }) {
  if (member.status === 'invited' && member.inviteExpired) return <Badge label="Invitation expired" tone="warn" />;
  return <Badge label={member.statusName || member.status} tone={STATUS_TONE[member.status] || 'neutral'} />;
}

function confirmCopy(action: StatusAction, m: Member) {
  if (action === 'suspend') {
    return {
      title: `Suspend ${m.name}?`, confirm: 'Suspend', destructive: true, cancel: 'Cancel',
      message: `${m.name} cannot use the hiring console while suspended. Their hiring role, places on hiring teams and interview seats stay as they are, and you can reactivate them later.`,
    };
  }
  if (action === 'reactivate') return { title: `Reactivate ${m.name}?`, confirm: 'Reactivate', destructive: false, cancel: 'Cancel', message: `${m.name} can use the hiring console again as ${m.roleName}.` };
  if (action === 'restore') return { title: `Restore ${m.name}'s hiring access?`, confirm: 'Restore access', destructive: false, cancel: 'Cancel', message: `Their access comes back as ${m.roleName}, through their Sambandh Setu admin role.` };
  if (m.status === 'invited') {
    return { title: `Cancel the invitation for ${m.name}?`, confirm: 'Cancel the invitation', destructive: true, cancel: 'Keep the invitation', message: 'The invitation link stops working. You can invite them again later.' };
  }
  return {
    title: `Remove ${m.name} from the hiring team?`, confirm: 'Remove', destructive: true, cancel: 'Cancel',
    message: `They lose access to the hiring console. Their places on hiring teams and their seats on interviews still to come are removed. Nothing is reassigned automatically: you will see what needs a new person.${m.platformAdmin ? ' You can restore their access later.' : ' To give them access again, you would invite them again.'}`,
  };
}

function TeamPage({ staff }: { staff: StaffMe }) {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const toast = useToast();
  const split = useSplit();
  const params = route.params || {};
  const q = str(params.q);
  const status = str(params.status);
  const role = str(params.role);
  const source = str(params.source);
  const partnerId = str(params.partnerId);
  const page = Math.max(1, Number(params.page) || 1);
  const setFilters = (next: Record<string, string | undefined>) => nav.setParams({ ...next, page: undefined });
  const clearFilters = () => nav.setParams({ q: undefined, status: undefined, role: undefined, source: undefined, partnerId: undefined, page: undefined });

  const [search, setSearch] = useState(q);
  useEffect(() => setSearch(q), [q]);
  const list = useLoad(() => Hiring.team({ q, status, role, source, partnerId, page }), [q, status, role, source, partnerId, page]);
  const [selected, setSelected] = useState<Member | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<unknown>(null);
  const [removal, setRemoval] = useState<Removal | null>(null);

  const items = (list.data?.items || []) as Member[];
  // Keep the open person in step with the list after a reload.
  useEffect(() => {
    if (!selected) return;
    const fresh = items.find((m) => m.id === selected.id);
    if (fresh) setSelected(fresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.data]);

  const roles: RoleOption[] = list.data?.roles?.length ? list.data.roles : staff.roles;
  const grantable = roles.filter((r) => r.grantable);
  const roleOf = (key: string) => roles.find((r) => r.key === key);
  const by = list.data?.byStatus || {};
  const filtered = Boolean(q || status || role || source || partnerId);
  const partnerName = partnerId ? items.find((m) => m.partner?.id === partnerId)?.partner?.name : undefined;

  const choose = (m: Member) => {
    setSelected(m);
    setActionError(null);
    if (removal && removal.member.id !== m.id) setRemoval(null);
  };
  const updated = (m: Member, message: string) => {
    setSelected(m);
    toast.show(message);
    list.reload();
  };

  const runConfirm = async () => {
    if (dialog?.kind !== 'confirm') return;
    const { action, member } = dialog;
    setBusy(true);
    setActionError(null);
    try {
      if (action === 'remove') {
        const r = (await Hiring.removeMember(member.id)) as unknown as Removal;
        setRemoval(r);
        updated(r.member, member.status === 'invited' ? 'Invitation cancelled' : `${member.name} was removed from the hiring team`);
      } else {
        const r = (await Hiring.updateMember(member.id, { status: action === 'suspend' ? 'suspended' : 'active' })) as unknown as { member: Member };
        updated(r.member, action === 'suspend' ? `${member.name} is suspended` : `${member.name} can use the hiring console again`);
      }
    } catch (e) {
      setActionError(e);
    } finally {
      setBusy(false);
      setDialog(null);
    }
  };

  const listView = (
    <View>
      <View style={{ gap: space.md, marginBottom: space.lg }}>
        <Inline gap={space.sm} style={{ justifyContent: 'space-between' }}>
          <Text style={careersStyles.meta} accessibilityLiveRegion="polite">{list.data ? plural(list.data.total, 'person', 'people') : ' '}</Text>
          {grantable.length ? <Button title="Invite someone" icon="person-add-outline" size="sm" full={false} onPress={() => setDialog({ kind: 'invite' })} /> : null}
        </Inline>
        <SearchBar value={search} onChangeText={setSearch} onSubmit={() => setFilters({ q: search.trim() || undefined })} placeholder="Name or email address" label="Search the team" />
        <FilterChips label="Status" value={status} onChange={(v) => setFilters({ status: v || undefined })}
          options={[
            { key: '', label: 'Current', count: (by.active || 0) + (by.invited || 0) + (by.suspended || 0) },
            { key: 'active', label: 'Active', count: by.active || 0 },
            { key: 'invited', label: 'Invited', count: by.invited || 0 },
            { key: 'suspended', label: 'Suspended', count: by.suspended || 0 },
            { key: 'removed', label: 'Removed', count: by.removed || 0 },
          ]} />
        <Columns>
          <Select label="Hiring role" value={role} onChange={(v) => setFilters({ role: v || undefined })}
            options={[{ value: '', label: 'Any hiring role' }, ...roles.map((r) => ({ value: r.key, label: r.name, description: r.scopeName }))]} />
          <Select label="Access through" value={source} onChange={(v) => setFilters({ source: v || undefined })}
            options={[{ value: '', label: 'Any' }, { value: 'careers', label: 'An invitation to the hiring team' }, { value: 'platform', label: 'A Sambandh Setu admin role' }]} />
        </Columns>
        {partnerId ? (
          <Inline>
            <Chip label={`Partner: ${partnerName || 'one partner organisation'}`} selected onRemove={() => setFilters({ partnerId: undefined })} />
          </Inline>
        ) : null}
      </View>

      {list.loading && !list.data ? <SkeletonList rows={5} /> : list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : !items.length ? (
        filtered
          ? <EmptyState icon="search-outline" title="Nobody matches these filters" text="Try another search, or clear the filters." action="Clear filters" onAction={clearFilters} />
          : <EmptyState icon="people-outline" title="Nobody on the hiring team yet" text="Invite the people who will work on hiring." />
      ) : (
        <View style={{ gap: space.md }}>
          {list.error ? <Banner tone="warning" text={`The list could not be refreshed: ${list.error}`} action="Try again" onAction={list.reload} /> : null}
          <RowList label="People on the hiring team">
            {items.map((m) => (
              <DataRow key={m.id} title={m.name || m.email} selected={selected?.id === m.id} onPress={() => choose(m)}
                subtitle={[m.email, m.roleName, m.partner?.name].filter(Boolean).join(' · ')}
                accessibilityLabel={`${m.name}, ${m.roleName}, ${m.statusName}. Open`}
                meta={(
                  <Inline>
                    <StatusBadge member={m} />
                    {m.platformAdmin ? <Badge label="Platform admin" tone="info" icon="key-outline" /> : null}
                    {m.id === staff.actor.id ? <Badge label="You" /> : null}
                  </Inline>
                )} />
            ))}
          </RowList>
          <Pager page={list.data?.page || 1} totalPages={list.data?.totalPages || 1} onChange={(n) => nav.setParams({ page: n > 1 ? n : undefined })} label="Team pages" />
        </View>
      )}
    </View>
  );

  const detail = selected ? (
    <MemberDetail staff={staff} member={selected} role={roleOf(selected.role)} removal={removal?.member.id === selected.id ? removal : null}
      error={actionError} onReload={() => { setActionError(null); list.reload(); }} onBack={split ? undefined : () => setSelected(null)}
      onOpen={(screen, id) => nav.navigate(screen, { id })}
      onAction={(action) => {
        setActionError(null);
        if (action === 'role' || action === 'resend') setDialog({ kind: action, member: selected });
        else setDialog({ kind: 'confirm', action, member: selected });
      }} />
  ) : (
    <Panel><Text style={careersStyles.meta}>Choose a person to see their access and what you can change.</Text></Panel>
  );

  const copy = dialog?.kind === 'confirm' ? confirmCopy(dialog.action, dialog.member) : null;
  return (
    <View>
      <Split list={listView} detail={detail} showDetail={!!selected} />
      {dialog?.kind === 'invite' ? (
        <InviteSheet roles={grantable} onClose={() => setDialog(null)} onInvited={(m) => { setSelected(m); list.reload(); }}
          onPartners={() => { setDialog(null); nav.navigate('ConsolePartners'); }} />
      ) : null}
      {dialog?.kind === 'resend' ? <ResendSheet member={dialog.member} onClose={() => setDialog(null)} onSent={(m) => { setSelected(m); list.reload(); }} /> : null}
      {dialog?.kind === 'role' ? (
        <RoleSheet member={dialog.member} roles={grantable} onClose={() => setDialog(null)}
          onSaved={(m) => { setDialog(null); updated(m, `${m.name} is now ${m.roleName}`); }}
          onPartners={() => { setDialog(null); nav.navigate('ConsolePartners'); }} />
      ) : null}
      <ConfirmDialog visible={!!copy} title={copy?.title || ''} message={copy?.message} confirmLabel={copy?.confirm || 'Confirm'} cancelLabel={copy?.cancel}
        destructive={copy?.destructive} busy={busy} onConfirm={runConfirm} onCancel={() => setDialog(null)} />
    </View>
  );
}

// ---------------- One person ----------------

function MemberDetail({ staff, member, role, removal, error, onReload, onBack, onAction, onOpen }: {
  staff: StaffMe; member: Member; role?: RoleOption; removal: Removal | null; error: unknown; onReload: () => void; onBack?: () => void;
  onAction: (action: 'role' | 'resend' | StatusAction) => void; onOpen: (screen: OpenScreen, id: string) => void;
}) {
  const self = member.id === staff.actor.id;
  const can = member.can || { changeRole: false, changeStatus: false, resendInvite: false, remove: false };
  const reasons: string[] = [];
  if (self) reasons.push('This is you. Another person who manages the team has to change your own hiring role or access.');
  else if (role && !role.grantable) reasons.push(`Your hiring role (${staff.actor.roleName}) cannot change people who are ${role.name}.`);
  else {
    if (member.platformAdmin && member.status !== 'removed') reasons.push('Their hiring role comes from their Sambandh Setu admin role, so it is changed in the admin console, not here.');
    if (member.status === 'invited') reasons.push('They have not accepted the invitation yet, so they cannot be suspended. Send a new link or cancel the invitation.');
    if (member.status === 'removed' && !member.platformAdmin) reasons.push('They were removed from the hiring team. To give them access again, invite them again.');
  }
  const partner = member.partner;
  const partnerWaiting = !!partner?.status && partner.status !== 'approved';

  const buttons: React.ReactNode[] = [];
  if (can.changeRole) buttons.push(<Button key="role" title="Change hiring role" icon="swap-horizontal-outline" variant="outline" size="sm" full={false} onPress={() => onAction('role')} />);
  if (can.resendInvite) buttons.push(<Button key="resend" title="Send a new invitation link" icon="mail-outline" variant="outline" size="sm" full={false} onPress={() => onAction('resend')} />);
  if (can.changeStatus && member.status === 'suspended') buttons.push(<Button key="reactivate" title="Reactivate" icon="play-circle-outline" variant="outline" size="sm" full={false} onPress={() => onAction('reactivate')} />);
  if (can.changeStatus && member.status === 'removed') buttons.push(<Button key="restore" title="Restore access" icon="refresh-outline" variant="outline" size="sm" full={false} onPress={() => onAction('restore')} />);
  if (can.changeStatus && member.status === 'active') buttons.push(<Button key="suspend" title="Suspend" icon="pause-circle-outline" variant="dangerOutline" size="sm" full={false} onPress={() => onAction('suspend')} />);
  if (can.remove) {
    buttons.push(<Button key="remove" title={member.status === 'invited' ? 'Cancel the invitation' : 'Remove from the team'} icon="person-remove-outline" variant="dangerOutline" size="sm" full={false} onPress={() => onAction('remove')} />);
  }

  return (
    <View style={{ gap: space.md }}>
      {onBack ? <BackLink label="All people" onPress={onBack} /> : null}
      <Panel style={{ gap: space.md }}>
        <View style={{ gap: 2 }}>
          <Text style={careersStyles.h3} accessibilityRole="header">{member.name || member.email}</Text>
          <Text style={careersStyles.meta} selectable>{member.email}</Text>
          <Inline style={{ marginTop: 6 }}>
            <StatusBadge member={member} />
            {member.platformAdmin ? <Badge label="Platform admin" tone="info" icon="key-outline" /> : null}
            {self ? <Badge label="You" /> : null}
          </Inline>
        </View>
        <KeyValueList items={[
          { label: 'Hiring role', value: member.roleName },
          { label: 'Can see', value: role?.scopeName },
          { label: 'Partner', value: partner ? `${partner.name || 'Partner organisation'}${partnerWaiting ? ` (${PARTNER_STATUS[partner.status || ''] || partner.status})` : ''}` : undefined },
          { label: 'Invited by', value: member.invitedBy || undefined },
          { label: 'Invitation', value: member.status === 'invited' ? (member.inviteExpired ? 'The link has expired. Send a new one.' : `The link works until ${formatDate(member.inviteExpiresAt)}`) : undefined },
          { label: 'Last active', value: member.lastActiveAt ? timeAgo(member.lastActiveAt) : member.status === 'active' ? 'Not yet' : undefined },
          { label: 'Added', value: member.createdAt ? formatDate(member.createdAt) : undefined },
        ]} />
        {role?.permissions.length ? (
          <View>
            <Text style={careersStyles.label}>What this hiring role can do</Text>
            <Text style={careersStyles.caption}>{role.permissions.map((p) => p.label).join(' · ')}</Text>
          </View>
        ) : null}
        {partnerWaiting ? (
          <Banner tone="warning" text={`${partner?.name || 'Their partner organisation'} is ${PARTNER_STATUS[partner?.status || ''] || partner?.status}, so ${member.name} cannot open the hiring console until the partner is approved.`} />
        ) : null}
        {error ? (
          <Banner tone="error" text={errorMessage(error)} action={isCode(error, 'CHANGED', 'REMOVED', 'ALREADY_REMOVED', 'NOT_INVITED', 'NOT_ACCEPTED') ? 'Reload' : undefined} onAction={onReload} />
        ) : null}
        {buttons.length ? <Inline gap={space.sm}>{buttons}</Inline> : null}
        {reasons.map((r) => <Text key={r} style={careersStyles.caption}>{r}</Text>)}
        {buttons.length ? <Text style={careersStyles.caption}>Changes apply from the next thing they do in the console.</Text> : null}
      </Panel>
      {removal ? <RemovalPanel removal={removal} onOpen={onOpen} /> : null}
    </View>
  );
}

function RemovalPanel({ removal, onOpen }: { removal: Removal; onOpen: (screen: OpenScreen, id: string) => void }) {
  const left = removal.needsAttention || { roles: [], applications: [], interviews: [] };
  const roles = left.roles || [];
  const apps = left.applications || [];
  const interviews = left.interviews || [];
  const nothing = !roles.length && !apps.length && !interviews.length;
  return (
    <Panel style={{ gap: space.md }}>
      <Text style={careersStyles.h3} accessibilityRole="header">{nothing ? 'Nothing was left without a person' : 'What now needs a person'}</Text>
      <Text style={careersStyles.caption}>
        {nothing ? 'No current role, active application or upcoming interview was left without a person.' : 'Nothing is reassigned automatically. Open each one and choose who takes over.'}
      </Text>
      {roles.length ? (
        <View style={{ gap: 6 }}>
          <Text style={careersStyles.label}>{plural(roles.length, 'role')}</Text>
          <RowList label="Roles that need a person">
            {roles.map((r) => (
              <DataRow key={r.id} title={`${r.ref} · ${r.title}`} subtitle={`${r.statusName || r.status} · ${needs(r.missing)}`} onPress={() => onOpen('ConsoleRole', r.id)} />
            ))}
          </RowList>
        </View>
      ) : null}
      {apps.length ? (
        <View style={{ gap: 6 }}>
          <Text style={careersStyles.label}>{plural(apps.length, 'active application')}</Text>
          <RowList label="Applications that need a person">
            {apps.map((a) => (
              <DataRow key={a.id} title={`${a.ref} · ${a.role?.title || ''}`} subtitle={needs(a.missing)} onPress={() => onOpen('ConsoleApplication', a.id)} />
            ))}
          </RowList>
        </View>
      ) : null}
      {interviews.length ? (
        <View style={{ gap: 6 }}>
          <Text style={careersStyles.label}>{plural(interviews.length, 'upcoming interview')}</Text>
          <RowList label="Interviews that lost an interviewer">
            {interviews.map((i) => (
              <DataRow key={i.id} title={`${i.title} · ${formatDateTime(i.startsAt)}`} onPress={() => onOpen('ConsoleApplication', i.applicationId)}
                subtitle={`${i.role?.title || ''} · application ${i.applicationRef} · ${i.panelLeft ? `${plural(i.panelLeft, 'interviewer')} left on the panel` : 'Nobody is left on the panel'}`} />
            ))}
          </RowList>
        </View>
      ) : null}
    </Panel>
  );
}

// ---------------- Forms ----------------

function RolePicker({ roles, value, onChange, error }: { roles: RoleOption[]; value: string; onChange: (key: string) => void; error?: string }) {
  const chosen = roles.find((r) => r.key === value);
  return (
    <View style={{ marginBottom: space.lg }}>
      <Text style={[careersStyles.label, { marginBottom: 6 }]}>Hiring role<Text style={{ color: colors.dangerStrong }}> *</Text></Text>
      {roles.length ? (
        <View style={{ gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel="Hiring role">
          {roles.map((r) => <RadioRow key={r.key} label={r.name} description={r.scopeName} selected={value === r.key} onPress={() => onChange(r.key)} />)}
        </View>
      ) : <Text style={careersStyles.caption}>Your hiring role cannot give any hiring role.</Text>}
      {chosen ? (
        <Text style={[careersStyles.caption, { marginTop: space.sm }]}>
          {chosen.name}: {chosen.permissions.length ? chosen.permissions.map((p) => lower(p.label)).join('; ') : 'no permissions'}.
        </Text>
      ) : null}
      {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}
    </View>
  );
}

function PartnerPicker({ value, onChange, error, onPartners }: { value: string; onChange: (id: string) => void; error?: string; onPartners: () => void }) {
  const partners = useLoad(() => Hiring.partners(), [], { onFocus: false });
  const items = partners.data?.items || [];
  const chosen = items.find((p) => p.id === value);
  if (partners.loading && !partners.data) return <View style={{ marginBottom: space.lg }}><SkeletonList rows={1} /></View>;
  if (partners.error && !partners.data) return <Banner tone="error" title="The partner list could not be loaded" text={partners.error} action="Try again" onAction={partners.reload} style={{ marginBottom: space.lg }} />;
  if (!items.length) {
    return (
      <Banner tone="warning" style={{ marginBottom: space.lg }} title="There are no hiring partners yet"
        text="Add the partner organisation on the Partners page first, then invite its people." action="Go to Partners" onAction={onPartners} />
    );
  }
  return (
    <View>
      <Select label="Partner organisation" required value={value} onChange={onChange} placeholder="Choose the partner" error={error}
        options={items.map((p) => ({ value: p.id, label: p.status === 'approved' ? p.name : `${p.name} (${p.statusName})`, description: p.kindName }))} />
      {chosen && chosen.status !== 'approved' ? (
        <Banner tone="warning" style={{ marginBottom: space.lg }}
          text={`${chosen.name} is not approved. This person can accept the invitation, but can open the hiring console only once the partner is approved.`} />
      ) : null}
    </View>
  );
}

function InviteLink({ result, resent }: { result: InviteResult; resent?: boolean }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const m = result.member;
  const emailLine = result.emailStatus === 'sent' || result.emailed
    ? `The link was emailed to ${m.email}. You can also copy it below.`
    : result.emailStatus === 'unavailable'
      ? 'Email delivery is not set up, so nothing was emailed. Copy the link and send it to them yourself.'
      : 'The email could not be sent. Copy the link and send it to them yourself.';
  const copy = async () => setCopied(await copyToClipboard(result.inviteUrl));
  return (
    <View style={{ gap: space.md }}>
      <Banner tone="success" title={resent ? `New invitation link for ${m.name}` : `${m.name} is invited as ${m.roleName}`} text={emailLine} />
      {result.notice ? <Banner tone="warning" text={result.notice} /> : null}
      <View style={{ gap: 6 }}>
        <Text style={careersStyles.label}>Invitation link</Text>
        <View style={styles.linkBox}>
          <Text style={styles.mono} selectable accessibilityLabel={`Invitation link: ${result.inviteUrl}`}>{result.inviteUrl}</Text>
        </View>
        <Inline gap={space.md}>
          <Button title="Copy the link" icon="copy-outline" variant="outline" size="sm" full={false} onPress={copy} />
          {copied !== null ? (
            <Text style={careersStyles.caption} accessibilityLiveRegion="polite">{copied ? 'Copied.' : 'This device did not allow copying. Select the link and copy it.'}</Text>
          ) : null}
        </Inline>
      </View>
      <Text style={careersStyles.caption}>
        The link works once{m.inviteExpiresAt ? `, until ${formatDate(m.inviteExpiresAt)}` : ''}, and only for a Sambandh Setu careers account with the email address {m.email}: they sign in to that account, or create one. {resent ? 'The earlier link no longer works.' : 'If you send a new link later, this one stops working.'} Send it only to {m.name}.
      </Text>
    </View>
  );
}

function InviteSheet({ roles, onClose, onInvited, onPartners }: { roles: RoleOption[]; onClose: () => void; onInvited: (m: Member) => void; onPartners: () => void }) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [partnerId, setPartnerId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<InviteResult | null>(null);
  const ready = /^\S+@\S+\.\S+$/.test(email.trim()) && name.trim().length >= 2 && !!role && (role !== 'partner' || !!partnerId);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await Hiring.invite({ email: email.trim(), name: name.trim(), role, ...(role === 'partner' ? { partnerId } : {}) });
      setResult(r);
      onInvited(r.member as Member);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const general = formError(error, ['email', 'name', 'role', 'partnerId']);
  return (
    <FormSheet visible title={result ? 'Invitation created' : 'Invite someone to the hiring team'} onClose={onClose}
      subtitle={result ? undefined : `They get a link to join. It works once, for ${INVITE_DAYS} days.`}
      footer={result ? <Button title="Done" full={false} onPress={onClose} /> : (
        <>
          <Button title="Cancel" variant="ghost" full={false} onPress={onClose} />
          <Button title="Create the invitation" icon="person-add-outline" full={false} loading={busy} disabled={!ready} onPress={submit} />
        </>
      )}>
      {result ? <InviteLink result={result} /> : (
        <View>
          <TextField label="Email address" required value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
            error={fieldError(error, 'email')} helper="They accept by signing in to a careers account with this address, or by creating one." />
          <TextField label="Name" required value={name} onChangeText={setName} maxLength={80} error={fieldError(error, 'name')} />
          <RolePicker roles={roles} value={role} onChange={(k) => { setRole(k); if (k !== 'partner') setPartnerId(''); }} error={fieldError(error, 'role')} />
          {role === 'partner' ? <PartnerPicker value={partnerId} onChange={setPartnerId} error={fieldError(error, 'partnerId')} onPartners={onPartners} /> : null}
          {general ? <Banner tone="error" text={general} /> : null}
        </View>
      )}
    </FormSheet>
  );
}

function ResendSheet({ member, onClose, onSent }: { member: Member; onClose: () => void; onSent: (m: Member) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<InviteResult | null>(null);
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await Hiring.resendInvite(member.id);
      setResult(r);
      onSent(r.member as Member);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <FormSheet visible title={result ? 'New invitation link' : `Send ${member.name} a new link?`} onClose={onClose}
      footer={result ? <Button title="Done" full={false} onPress={onClose} /> : (
        <>
          <Button title="Cancel" variant="ghost" full={false} onPress={onClose} />
          <Button title="Create a new link" icon="mail-outline" full={false} loading={busy} onPress={send} />
        </>
      )}>
      {result ? <InviteLink result={result} resent /> : (
        <View style={{ gap: space.md }}>
          <Text style={careersStyles.body}>
            The new link replaces the current one, which stops working. It works once, for {INVITE_DAYS} days. It is emailed to {member.email} when email delivery is set up, and you can copy it here either way.
          </Text>
          {error ? <Banner tone="error" text={errorMessage(error)} /> : null}
        </View>
      )}
    </FormSheet>
  );
}

function RoleSheet({ member, roles, onClose, onSaved, onPartners }: { member: Member; roles: RoleOption[]; onClose: () => void; onSaved: (m: Member) => void; onPartners: () => void }) {
  const [role, setRole] = useState<string>(member.role);
  const [partnerId, setPartnerId] = useState(member.partner?.id || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const changed = role !== member.role || (role === 'partner' && partnerId !== (member.partner?.id || ''));
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = (await Hiring.updateMember(member.id, role === 'partner' ? { role, partnerId } : { role })) as unknown as { member: Member };
      onSaved(r.member);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const general = formError(error, ['role', 'partnerId']);
  return (
    <FormSheet visible title={`Change ${member.name}'s hiring role`} subtitle={`Now: ${member.roleName}`} onClose={onClose}
      footer={(
        <>
          <Button title="Cancel" variant="ghost" full={false} onPress={onClose} />
          <Button title="Save the hiring role" full={false} loading={busy} disabled={!changed || (role === 'partner' && !partnerId)} onPress={save} />
        </>
      )}>
      <RolePicker roles={roles} value={role} onChange={setRole} error={fieldError(error, 'role')} />
      {role === 'partner' ? <PartnerPicker value={partnerId} onChange={setPartnerId} error={fieldError(error, 'partnerId')} onPartners={onPartners} /> : null}
      <Text style={[careersStyles.caption, { marginBottom: space.md }]}>
        The new role applies from the next thing they do in the console.{member.status === 'active' ? ' They get a notification about it.' : ''}
      </Text>
      {general ? <Banner tone="error" text={general} /> : null}
    </FormSheet>
  );
}

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, Consolas, monospace' });

const styles = StyleSheet.create({
  linkBox: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, backgroundColor: colors.bg, padding: space.md },
  mono: { fontFamily: MONO, fontSize: 13, lineHeight: 19, color: colors.text },
  error: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.danger, marginTop: 6 },
});
