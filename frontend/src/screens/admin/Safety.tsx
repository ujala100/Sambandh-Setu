import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import {
  AdminApi, AdminAppeal, AdminPhoto, AdminReport, AdminReportDetail, AdminReportPen, AdminSignal, MemberSignals, Severity, assetUrl, errorMessage,
} from '../../api';
import { useLoad } from '../../hooks/useAsync';
import { colors, fonts, radius, space } from '../../theme';
import { Button, Card, CheckRow, Chip, EmptyState, ErrorState, FilterPills, InfoNote, KeyValue, Loading, RadioRow, Sheet, StatePill, TextField, useToast } from '../../ui';
import type { ConnectionKind } from '../../api';
import { formatDate, timeAgo } from '../../utils/format';

/**
 * Team console: trust and safety (controllers/moderationController.js). Rules only sort these
 * queues; a person decides every warning, removal, suspension and request for review. Every action
 * is written to the audit log.
 */

const SEVERITY: Record<Severity, { label: string; state: string }> = {
  urgent: { label: 'Urgent', state: 'needs_action' },
  high: { label: 'High', state: 'pending' },
  normal: { label: 'Normal', state: 'x' },
  low: { label: 'Low', state: 'locked' },
};
const REPORT_STATUS: Record<string, string> = { open: 'Open', in_review: 'In review', escalated: 'Escalated', closed: 'Closed' };
const CONTENT_LABEL: Record<string, string> = { user: 'About a member', message: 'A message', photo: 'A photo', profile: 'A profile', pen_publication: 'A Pen publication', pen_response: 'A Pen response', other: 'Other' };
const ACTION_LABEL: Record<string, string> = { warning: 'Warning', content_removed: 'Content removed', suspended: 'Suspension', banned: 'Account closed', casual_restricted: 'Removed from Casual' };
/** "Connection: …" on a report: the kind of connection between the reporter and the member reported. */
const CONNECTION_KIND: Record<ConnectionKind, string> = { setu: 'Setu journey', casual: 'Casual', friends: 'Friends' };
const connectionLine = (k?: ConnectionKind | null) => (k ? CONNECTION_KIND[k] || k : 'Not connected');
const APPEAL_TYPE: Record<string, string> = { suspension: 'Suspension', warning: 'Warning', content_removed: 'Removed content' };
const APPEAL_STATUS: Record<string, string> = { pending: 'Waiting', upheld: 'Decision kept', overturned: 'Decision reversed', closed: 'Closed' };

export function SeverityPill({ severity }: { severity: Severity }) {
  const s = SEVERITY[severity] || SEVERITY.normal;
  return <StatePill state={s.state} label={s.label} />;
}

/** One line about a member's report history. Counts are distinct reporters. */
export function signalsText(s: MemberSignals | null | undefined) {
  if (!s) return '';
  const parts = [
    `${s.reporters7d} ${s.reporters7d === 1 ? 'person' : 'people'} reported them in 7 days`,
    `${s.reporters30d} in 30 days`,
    `${s.reporters90d} in 90 days`,
    `${s.upheld} earlier decision${s.upheld === 1 ? '' : 's'} kept`,
  ];
  return parts.join(' · ');
}

function SignalsLine({ s }: { s: MemberSignals | null | undefined }) {
  if (!s) return null;
  return (
    <View style={{ marginTop: 6, gap: 4 }}>
      <Text style={styles.small}>{signalsText(s)}</Text>
      <View style={styles.inline}>
        {s.repeat ? <StatePill state="needs_action" label="Repeat reports: 3 or more people in 7 days" /> : null}
        {s.onHold ? <StatePill state="paused" label="Hidden from new people" /> : null}
      </View>
    </View>
  );
}

// ---------------- Reports ----------------

export function Reports({ canSuspend }: { canSuspend: boolean }) {
  const [status, setStatus] = useState<'active' | 'escalated' | 'closed' | 'all'>('active');
  const [assigned, setAssigned] = useState<'' | 'me' | 'none'>('');
  const { data, error, loading, reload } = useLoad(() => AdminApi.reports({ status, assigned: assigned || undefined }), [status, assigned]);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <View style={{ gap: space.lg }}>
      <InfoNote icon="information-circle" text="Most serious first, then oldest first. Severity comes from the reason the member chose and rises when 3 or more people report the same member within 7 days. Rules never warn, remove or suspend anyone: you decide." />
      <View style={styles.inline}>
        <FilterPills value={status} onChange={setStatus} options={[{ key: 'active', label: 'Not closed' }, { key: 'escalated', label: 'Escalated' }, { key: 'closed', label: 'Closed' }, { key: 'all', label: 'All' }]} />
        <Chip label="Assigned to me" selected={assigned === 'me'} onPress={() => setAssigned(assigned === 'me' ? '' : 'me')} />
        <Chip label="Unassigned" selected={assigned === 'none'} onPress={() => setAssigned(assigned === 'none' ? '' : 'none')} />
      </View>
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data?.items.length ? (
        <Card><EmptyState icon="flag-outline" tint="green" title="No reports" text="Nothing has been reported in this list." /></Card>
      ) : data.items.map((r) => (
        <ReportCard key={r.id} r={r} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} canSuspend={canSuspend} onChanged={reload} />
      ))}
    </View>
  );
}

function ReportCard({ r, open, onToggle, canSuspend, onChanged }: { r: AdminReport; open: boolean; onToggle: () => void; canSuspend: boolean; onChanged: () => void }) {
  return (
    <Card>
      <View style={styles.rowHead}>
        <SeverityPill severity={r.severity} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{r.reason}</Text>
          <Text style={styles.small}>{CONTENT_LABEL[r.contentType] || r.contentType} · {timeAgo(r.createdAt)}{r.assignedTo ? ` · ${r.assignedTo.name}` : ''}{r.escalatedTo ? ` · escalated to ${r.escalatedTo.name}` : ''}</Text>
        </View>
        <StatePill state={r.status === 'closed' ? 'completed' : r.status === 'escalated' ? 'needs_action' : 'pending'} label={REPORT_STATUS[r.status] || r.status} />
      </View>
      <KeyValue label="Reported by" value={`${r.reporter.name} (${r.reporter.email})`} />
      <KeyValue label="Member reported" value={r.reported ? `${r.reported.name} (${r.reported.email}) · ${r.reported.status}` : 'Not about a member'} last={!r.outcome && !(r.reported && r.connectionKind !== undefined)} />
      {r.reported && r.connectionKind !== undefined ? <KeyValue label="Connection" value={connectionLine(r.connectionKind)} last={!r.outcome} /> : null}
      {r.outcome ? <KeyValue label="Outcome" value={`${r.outcomeLabel}${r.outcomeReason ? `: ${r.outcomeReason}` : ''}`} last /> : null}
      {r.reported ? <SignalsLine s={r.reported.signals} /> : null}
      {r.details ? <Text style={[styles.body, { marginTop: 8 }]}>“{r.details}”</Text> : null}
      <View style={styles.actions}>
        <Button title={open ? 'Hide details' : 'Open'} variant="outline" size="sm" full={false} onPress={onToggle} />
      </View>
      {open ? <ReportDetail id={r.id} canSuspend={canSuspend} onChanged={onChanged} /> : null}
    </Card>
  );
}

function ReportDetail({ id, canSuspend, onChanged }: { id: string; canSuspend: boolean; onChanged: () => void }) {
  const toast = useToast();
  const { data: d, error, loading, reload } = useLoad(() => AdminApi.report(id), [id], { onFocus: false });
  const [images, setImages] = useState<string[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pen, setPen] = useState<AdminReportPen | null>(null);
  const [note, setNote] = useState('');
  const [sheet, setSheet] = useState<'close' | 'escalate' | 'assign' | 'casual' | null>(null);
  const done = (text: string) => { toast.show(text); setSheet(null); reload(); onChanged(); };
  const run = async (fn: () => Promise<any>, text: string) => { try { await fn(); done(text); } catch (e) { toast.show(errorMessage(e), 'error'); } };

  if (loading && !d) return <Loading />;
  if (error && !d) return <ErrorState message={error} onRetry={reload} />;
  if (!d) return null;
  const closed = d.status === 'closed';
  return (
    <View style={styles.detail}>
      {d.hold ? <InfoNote tone="amber" icon="eye-off-outline" text={`This profile is hidden from people who are not connected with them since ${formatDate(d.hold.since)} (${d.hold.reason === 'manual' ? 'placed by the team' : 'possible under-18 report'}). It is lifted when this report is closed, unless another such report is open.`} style={{ marginBottom: space.md }} />: null}
      {!d.canHandle ? <InfoNote tone="amber" icon="lock-closed-outline" text={`Escalated to ${d.escalatedTo?.name}. Someone with that access needs to take and close it.`} style={{ marginBottom: space.md }} /> : null}
      <View style={styles.inline}>
        {d.screenshots ? <Button title={images ? 'Hide screenshots' : `Screenshots (${d.screenshots})`} variant="ghost" size="sm" full={false} onPress={async () => {
          if (images) return setImages(null);
          try { setImages((await AdminApi.reportImages(id)).images); } catch (e) { toast.show(errorMessage(e), 'error'); }
        }} /> : null}
        {d.hasMessage ? <Button title={message !== null ? 'Hide message' : 'Reported message'} variant="ghost" size="sm" full={false} onPress={async () => {
          if (message !== null) return setMessage(null);
          try { setMessage((await AdminApi.reportMessage(id)).text); } catch (e) { toast.show(errorMessage(e), 'error'); }
        }} /> : null}
        {d.hasPen ? <Button title={pen ? 'Hide Pen content' : 'Reported Pen content'} variant="ghost" size="sm" full={false} onPress={async () => {
          if (pen) return setPen(null);
          try { setPen(await AdminApi.reportPen(id)); } catch (e) { toast.show(errorMessage(e), 'error'); }
        }} /> : null}
      </View>
      {images ? <View style={styles.imgs}>{images.map((src, i) => <Image key={i} source={{ uri: src }} style={styles.doc} resizeMode="contain" accessibilityLabel={`Screenshot ${i + 1}`} />)}</View> : null}
      {message !== null ? <Card tone="tint" style={{ marginTop: space.md }}><Text style={styles.body}>“{message}”</Text><Text style={styles.small}>Only this message is shown, never the whole chat.</Text></Card> : null}
      {pen ? <PenContent pen={pen} /> : null}

      {d.related.length ? (
        <View style={{ marginTop: space.md }}>
          <Text style={styles.label}>Other reports about this member</Text>
          {d.related.map((x) => <Text key={x.id} style={styles.small}>{formatDate(x.createdAt)} · {x.reason} · {REPORT_STATUS[x.status] || x.status}{x.outcome ? ` · ${x.outcome.replace('_', ' ')}` : ''}</Text>)}
        </View>
      ) : null}
      {d.memberActions.length ? (
        <View style={{ marginTop: space.md }}>
          <Text style={styles.label}>Earlier decisions about this member</Text>
          {d.memberActions.map((a) => <Text key={a.id} style={styles.small}>{formatDate(a.createdAt)} · {ACTION_LABEL[a.action] || a.action}{a.guideline ? ` · ${a.guideline.title}` : ''}{a.status === 'overturned' ? ' · reversed on review' : ''}</Text>)}
        </View>
      ) : null}

      <Text style={styles.label}>Internal notes</Text>
      {d.notes.length ? d.notes.map((n) => <Text key={n.id} style={[styles.body, { marginBottom: 4 }]}><Text style={styles.name}>{n.author}</Text> · {timeAgo(n.createdAt)}: {n.note}</Text>) : <Text style={styles.small}>No notes yet. Members never see notes.</Text>}
      <TextField multiline value={note} onChangeText={(t) => setNote(t.slice(0, 1000))} counter={1000} placeholder="Add a note for the team" accessibilityLabel="Internal note" containerStyle={{ marginTop: space.sm, marginBottom: space.sm }} />
      <Button title="Add note" variant="ghost" size="sm" full={false} disabled={!note.trim()} onPress={() => run(async () => { await AdminApi.addReportNote(id, note.trim()); setNote(''); }, 'Note added')} />

      {!closed && d.canHandle ? (
        <View style={styles.actions}>
          {!d.assignedTo ? <Button title="Take this report" size="sm" full={false} onPress={() => run(() => AdminApi.assignReport(id), 'Assigned to you')} /> : null}
          <Button title="Assign" variant="outline" size="sm" full={false} onPress={() => setSheet('assign')} />
          {d.escalationRoles.length ? <Button title="Escalate" variant="outline" size="sm" full={false} onPress={() => setSheet('escalate')} /> : null}
          <Button title="Decide and close" variant="primary" size="sm" full={false} onPress={() => setSheet('close')} />
          {d.connectionKind === 'casual' && d.reported ? <Button title="Remove from Casual" variant="dangerOutline" size="sm" full={false} onPress={() => setSheet('casual')} /> : null}
        </View>
      ) : null}

      <Text style={styles.label}>History</Text>
      {d.history.map((h, i) => <Text key={i} style={styles.small}>{formatDate(h.createdAt)} · {h.actor}: {h.action.replace(/_/g, ' ')}{h.note ? ` (${h.note})` : ''}</Text>)}

      <AssignSheet visible={sheet === 'assign'} d={d} onClose={() => setSheet(null)} onAssign={(userId) => run(() => AdminApi.assignReport(id, userId), userId ? 'Assigned' : 'Unassigned')} />
      <EscalateSheet visible={sheet === 'escalate'} d={d} onClose={() => setSheet(null)} onEscalate={(role, n) => run(() => AdminApi.escalateReport(id, role, n), 'Escalated')} />
      <CloseSheet visible={sheet === 'close'} d={d} canSuspend={canSuspend} onClose={() => setSheet(null)} onSubmit={(b) => run(() => AdminApi.closeReport(id, b), 'Report closed')} />
      {d.reported ? <CasualRestrictSheet visible={sheet === 'casual'} name={d.reported.name} onClose={() => setSheet(null)}
        onConfirm={(n) => run(() => AdminApi.restrictCasual(d.reported!.id, n, id), `${d.reported!.name} was removed from Casual`)} /> : null}
    </View>
  );
}

/** The reported publication or response, as the team needs it: text, audience and the writer's own notes. */
function PenContent({ pen }: { pen: AdminReportPen }) {
  const p = pen.publication;
  return (
    <Card tone="tint" style={{ marginTop: space.md }}>
      <Text style={styles.label}>{pen.type === 'pen_response' ? 'Reported response' : 'Reported publication'}</Text>
      {pen.response ? <Text style={[styles.body, { marginBottom: space.sm }]}>“{pen.response.body}”{pen.response.status !== 'visible' ? ` (${pen.response.status})` : ''}</Text> : null}
      <Text style={styles.name}>{p.title || 'Untitled'} · {p.kind.replace(/_/g, ' ')}</Text>
      <Text style={styles.small}>By {pen.author ? `${pen.author.displayName} (@${pen.author.handle})` : 'a former Pen member'} · audience: {p.audience.replace(/_/g, ' ')} · {p.status}{p.publishedAt ? ` · published ${formatDate(p.publishedAt)}` : ''}</Text>
      <Text style={[styles.body, { marginTop: space.sm }]} numberOfLines={pen.type === 'pen_response' ? 6 : 40}>{p.body}</Text>
      <Text style={[styles.small, { marginTop: space.sm }]}>Writer's notes: {p.ownership.replace(/_/g, ' ')}{p.sourceCredit ? ` · credit: ${p.sourceCredit}` : ''} · AI assistance: {p.aiAssistance.replace(/_/g, ' ')}</Text>
      {p.removedReason ? <Text style={[styles.small, { color: colors.danger }]}>Removed: {p.removedReason}</Text> : null}
      <Text style={[styles.small, { marginTop: 4 }]}>Opening it here is recorded in the audit log.</Text>
    </Card>
  );
}

function AssignSheet({ visible, d, onClose, onAssign }: { visible: boolean; d: AdminReportDetail; onClose: () => void; onAssign: (userId: string | null) => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Assign this report">
      {d.assignees.length ? d.assignees.map((u) => <RadioRow key={u.id} label={u.name} description={u.role.replace(/_/g, ' ')} selected={d.assignedTo?.id === u.id} onPress={() => onAssign(u.id)} />) : <Text style={styles.body}>Nobody else can take this report.</Text>}
      {d.assignedTo ? <Button title="Remove assignment" variant="ghost" onPress={() => onAssign(null)} /> : null}
    </Sheet>
  );
}

function EscalateSheet({ visible, d, onClose, onEscalate }: { visible: boolean; d: AdminReportDetail; onClose: () => void; onEscalate: (role: string, note: string) => void }) {
  const [role, setRole] = useState(d.escalationRoles[0]?.key || '');
  const [note, setNote] = useState('');
  return (
    <Sheet visible={visible} onClose={onClose} title="Escalate to a role with more access">
      {d.escalationRoles.map((r) => <RadioRow key={r.key} label={r.name} selected={role === r.key} onPress={() => setRole(r.key)} />)}
      <TextField label="Why are you escalating?" multiline value={note} onChangeText={(t) => setNote(t.slice(0, 1000))} counter={1000} helper="Saved as an internal note." />
      <Button title="Escalate" onPress={() => onEscalate(role, note.trim())} disabled={!role || note.trim().length < 3} />
    </Sheet>
  );
}

function CloseSheet({ visible, d, canSuspend, onClose, onSubmit }: {
  visible: boolean; d: AdminReportDetail; canSuspend: boolean; onClose: () => void;
  onSubmit: (b: { outcome: string; reason: string; guideline?: string; removePhoto?: boolean; removeBio?: boolean; removePen?: boolean }) => void;
}) {
  const [outcome, setOutcome] = useState('');
  const [guideline, setGuideline] = useState(d.suggestedGuideline);
  const [reason, setReason] = useState('');
  const [removePhoto, setRemovePhoto] = useState(false);
  const [removeBio, setRemoveBio] = useState(false);
  const [removePen, setRemovePen] = useState(false);
  const chosen = d.outcomes.find((o) => o.key === outcome);
  const needsSuspend = outcome === 'suspended' || outcome === 'banned';
  const options = d.outcomes.filter((o) => (o.action ? !!d.reported : true) && (!['suspended', 'banned'].includes(o.key) || canSuspend));
  const ready = !!chosen && reason.trim().length >= 3 && (!chosen.action || !!guideline) && (outcome !== 'content_removed' || removePhoto || removeBio || removePen);
  return (
    <Sheet visible={visible} onClose={onClose} title="Decide and close" maxWidth={560}>
      <Text style={styles.label}>Outcome</Text>
      {options.map((o) => <RadioRow key={o.key} label={o.label} selected={outcome === o.key} onPress={() => setOutcome(o.key)} />)}
      {chosen?.action ? (
        <>
          <Text style={styles.label}>Which Community Guideline was broken?</Text>
          {d.guidelines.map((g) => <RadioRow key={g.key} label={g.title} description={g.text} selected={guideline === g.key} onPress={() => setGuideline(g.key)} />)}
        </>
      ) : null}
      {outcome === 'content_removed' ? (
        <>
          <Text style={styles.label}>What to remove</Text>
          {d.hasPen ? <CheckRow label={d.contentType === 'pen_response' ? 'The reported Pen response' : 'The reported Pen publication'} description="It leaves Pen at once. The writer is told which guideline and can ask for a review." checked={removePen} onPress={() => setRemovePen((v) => !v)} /> : null}
          <CheckRow label="Profile photo" checked={removePhoto} onPress={() => setRemovePhoto((v) => !v)} />
          <CheckRow label="Profile introduction" checked={removeBio} onPress={() => setRemoveBio((v) => !v)} />
        </>
      ) : null}
      <TextField label="Reason" required multiline value={reason} onChangeText={(t) => setReason(t.slice(0, 300))} counter={300} helper="Kept in the report and the audit log. Members are not shown this text." />
      <InfoNote text={!chosen ? 'Choose an outcome.' : chosen.action
        ? `The reporter is told we took action under our Community Guidelines (not which action). ${outcome === 'warning' || outcome === 'content_removed' ? 'The member is told which guideline and how to ask for a review.' : 'The member is signed out and told at sign-in, with a way to ask for a review.'}`
        : "The reporter is told we didn't find a violation. The reported member is not told anything."} style={{ marginBottom: space.md }} />
      <Button title={needsSuspend ? (outcome === 'banned' ? 'Close the account' : 'Suspend and close the report') : 'Close the report'} variant={needsSuspend ? 'danger' : 'primary'} disabled={!ready}
        onPress={() => onSubmit({ outcome, reason: reason.trim(), guideline: chosen?.action ? guideline : undefined, removePhoto: outcome === 'content_removed' ? removePhoto : undefined, removeBio: outcome === 'content_removed' ? removeBio : undefined, removePen: outcome === 'content_removed' && removePen ? true : undefined })} />
    </Sheet>
  );
}

// ---------------- Requests for review (appeals) ----------------

export function Appeals({ canSuspend, canReview }: { canSuspend: boolean; canReview: boolean }) {
  const toast = useToast();
  const [status, setStatus] = useState<'pending' | 'decided' | 'all'>('pending');
  const { data, error, loading, reload } = useLoad(() => AdminApi.appeals(status), [status]);
  const [deciding, setDeciding] = useState<{ a: AdminAppeal; decision: 'uphold' | 'overturn' } | null>(null);
  const [note, setNote] = useState('');
  const [reply, setReply] = useState('');
  const decide = async () => {
    if (!deciding) return;
    try {
      await AdminApi.decideAppeal(deciding.a.id, deciding.decision, note.trim(), reply.trim() || undefined);
      toast.show(deciding.decision === 'overturn' ? 'Decision reversed. The member has been told.' : 'Decision kept. The member has been told.');
      setDeciding(null); setNote(''); setReply(''); reload();
    } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  return (
    <View style={{ gap: space.lg }}>
      <FilterPills value={status} onChange={setStatus} options={[{ key: 'pending', label: 'Waiting' }, { key: 'decided', label: 'Decided' }, { key: 'all', label: 'All' }]} />
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data?.items.length ? (
        <Card><EmptyState icon="scale-outline" tint="green" title="No requests for review" text="Members can ask us to look again at a suspension, warning or removal." /></Card>
      ) : data.items.map((a) => {
        const allowed = a.type === 'suspension' ? canSuspend : canReview;
        return (
          <Card key={a.id}>
            <View style={styles.rowHead}>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{APPEAL_TYPE[a.type] || a.type} · {a.member.name}</Text>
                <Text style={styles.small}>{a.member.email} · account {a.member.status} · asked {timeAgo(a.createdAt)}</Text>
              </View>
              <StatePill state={a.status === 'pending' ? 'pending' : a.status === 'overturned' ? 'completed' : 'closed'} label={APPEAL_STATUS[a.status] || a.status} />
            </View>
            {a.decision ? <KeyValue label="Decision being reviewed" value={`${ACTION_LABEL[a.decision.action] || a.decision.action}${a.decision.guideline ? ` · ${a.decision.guideline.title}` : ''} · ${formatDate(a.decision.at)}${a.decision.reason ? ` · ${a.decision.reason}` : ''}`} /> : <KeyValue label="Decision being reviewed" value="Suspended before decisions were recorded" />}
            <Text style={[styles.body, { marginTop: 8 }]}>“{a.message}”</Text>
            <SignalsLine s={a.signals} />
            {a.status !== 'pending' ? <Text style={[styles.small, { marginTop: 8 }]}>{a.decidedBy ? `${a.decidedBy}, ` : ''}{a.decidedAt ? formatDate(a.decidedAt) : ''}{a.decisionNote ? `: ${a.decisionNote}` : ''}</Text> : null}
            {a.status === 'pending' ? (
              allowed ? (
                <View style={styles.actions}>
                  <Button title="Keep the decision" variant="outline" size="sm" full={false} onPress={() => setDeciding({ a, decision: 'uphold' })} />
                  <Button title={a.type === 'suspension' ? 'Reverse and reactivate' : 'Reverse the decision'} size="sm" full={false} onPress={() => setDeciding({ a, decision: 'overturn' })} />
                </View>
              ) : <InfoNote tone="amber" text={a.type === 'suspension' ? 'Deciding on a suspension needs the permission to suspend and reactivate members.' : 'Deciding needs the permission to review reports.'} style={{ marginTop: space.md }} />
            ) : null}
          </Card>
        );
      })}
      <Sheet visible={!!deciding} onClose={() => setDeciding(null)} title={deciding?.decision === 'overturn' ? 'Reverse the decision' : 'Keep the decision'}>
        <TextField label="Reason (for the team)" required multiline value={note} onChangeText={(t) => setNote(t.slice(0, 300))} counter={300} />
        <TextField label="Message to the member" optional multiline value={reply} onChangeText={(t) => setReply(t.slice(0, 300))} counter={300} helper="Added to the notification they receive." />
        {deciding?.decision === 'uphold' && deciding.a.type === 'suspension' ? <InfoNote text="The member can ask again 30 days after this decision." style={{ marginBottom: space.md }} /> : null}
        <Button title="Confirm" onPress={decide} disabled={note.trim().length < 3} />
      </Sheet>
    </View>
  );
}

// ---------------- Profile photos ----------------

export function Photos() {
  const toast = useToast();
  const [view, setView] = useState<'queue' | 'removed'>('queue');
  const { data, error, loading, reload } = useLoad(() => AdminApi.photos(view), [view]);
  const [removing, setRemoving] = useState<AdminPhoto | null>(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [shown, setShown] = useState<Record<string, string>>({});
  const approve = async (p: AdminPhoto) => {
    try { await AdminApi.approvePhoto(p.id); toast.show(p.queue === 'pending' ? 'Approved. The photo is now visible.' : 'Marked as reviewed'); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  const remove = async () => {
    if (!removing) return;
    try { await AdminApi.removePhoto(removing.id, reason, note.trim() || undefined); toast.show('Photo removed. The member has been told why.'); setRemoving(null); setReason(''); setNote(''); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  return (
    <View style={{ gap: space.lg }}>
      {data ? (
        <InfoNote tone={data.preReview ? 'green' : 'blue'} icon="images-outline"
          text={data.preReview
            ? `Photo pre-review is on${data.preReviewRollout < 100 ? ` for ${data.preReviewRollout}% of members` : ''}: new photos stay hidden from other members until someone approves them. Change this in Live features.`
            : `Photo pre-review is off: new photos are visible at once. Photos from the last ${data.recentDays} days that nobody has reviewed are listed here. Change this in Live features.`} />
      ) : null}
      <FilterPills value={view} onChange={setView} options={[{ key: 'queue', label: data?.counts ? `To review (${data.counts.pending + data.counts.recent})` : 'To review' }, { key: 'removed', label: 'Removed' }]} />
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data?.items.length ? (
        <Card><EmptyState icon="images-outline" tint="green" title="Nothing to review" text={view === 'removed' ? `Removed photos are kept for ${data?.removedKeptDays || 30} days for requests for review, then deleted.` : 'No photos are waiting.'} /></Card>
      ) : (
        <View style={styles.grid}>
          {data.items.map((p) => {
            const src = p.url ? assetUrl(p.url) : shown[p.id];
            return (
              <Card key={p.id} style={styles.photoCard}>
                {src ? <Image source={{ uri: src }} style={styles.photo} resizeMode="cover" accessibilityLabel={`Profile photo of ${p.member.name}`} />
                  : <Button title="Show removed photo" variant="ghost" size="sm" onPress={async () => { try { const r = await AdminApi.photoImage(p.id); setShown((s) => ({ ...s, [p.id]: r.image })); } catch (e) { toast.show(errorMessage(e), 'error'); } }} />}
                <Text style={[styles.name, { marginTop: 8 }]}>{p.member.name}</Text>
                <Text style={styles.small}>{p.member.email} · {timeAgo(p.createdAt)}</Text>
                <View style={{ marginTop: 6 }}>
                  <StatePill state={p.queue === 'pending' ? 'pending' : p.queue === 'removed' ? 'closed' : 'active'} label={p.queue === 'pending' ? 'Waiting for approval' : p.queue === 'removed' ? 'Removed' : 'Live, not reviewed'} />
                </View>
                {p.queue === 'removed' ? <Text style={[styles.small, { marginTop: 6 }]}>{data.reasons.find((r) => r.key === p.reason)?.label || p.reason}{p.moderatedBy ? ` · ${p.moderatedBy}` : ''}</Text> : (
                  <View style={styles.actions}>
                    <Button title={p.queue === 'pending' ? 'Approve' : 'Looks fine'} size="sm" full={false} onPress={() => approve(p)} />
                    <Button title="Remove" variant="dangerOutline" size="sm" full={false} onPress={() => setRemoving(p)} />
                  </View>
                )}
              </Card>
            );
          })}
        </View>
      )}
      <Sheet visible={!!removing} onClose={() => setRemoving(null)} title="Why is this photo removed?">
        {(data?.reasons || []).map((r) => <RadioRow key={r.key} label={r.label} description={r.guideline ? `${r.guideline.title}: ${r.guideline.text}` : undefined} selected={reason === r.key} onPress={() => setReason(r.key)} />)}
        <TextField label="Note for the team" optional value={note} onChangeText={(t) => setNote(t.slice(0, 300))} />
        <InfoNote text="The member is told which guideline the photo broke and how to ask for a review." style={{ marginBottom: space.md }} />
        <Button title="Remove photo" variant="danger" onPress={remove} disabled={!reason} />
      </Sheet>
    </View>
  );
}

// ---------------- Chat safety signals ----------------

/**
 * When to look at a signal, said from the rules behind its risk (the server's Safety.riskOf): high is a
 * threat, a police or arrest claim, a request for a code, a screen-sharing app, or money with another
 * app, a link or a number, or in 3 or more messages.
 */
function lookAt(s: AdminSignal): string {
  const has = (code: string) => s.rules.some((r) => r.code === code);
  if (s.risk === 'high') {
    if (has('threat')) return 'First: a threat';
    if (has('legal_threat')) return 'First: a claim of a police case or arrest';
    if (has('codes')) return 'First: a request for a code';
    if (has('remote_access')) return 'First: a screen-sharing app';
    return has('off_platform') || has('contact') ? 'First: money, with another app, a link or a number' : 'First: money, in 3 or more messages';
  }
  if (s.risk === 'elevated') return has('money') ? 'Soon: a request for money' : 'Soon: another app, with a link or a number';
  return 'When you can';
}

export function Signals() {
  const toast = useToast();
  const [status, setStatus] = useState<'open' | 'reviewed' | 'all'>('open');
  const { data, error, loading, reload } = useLoad(() => AdminApi.signals(status), [status]);
  const [warnFor, setWarnFor] = useState<AdminSignal | null>(null);
  const review = async (s: AdminSignal, outcome: 'dismissed' | 'actioned', note?: string) => {
    try { await AdminApi.reviewSignal(s.id, outcome, note); toast.show(outcome === 'dismissed' ? 'Dismissed' : 'Marked as handled'); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  return (
    <View style={{ gap: space.lg }}>
      <InfoNote icon="information-circle" text="A chat appears here when someone's messages matched a plain rule (a threat or blackmail, a claim of a police case, a warrant or a digital arrest, asking for a code or OTP, asking to install a screen-sharing app, asking for money, moving to another app early, links or numbers in the first messages). The recipient was shown a safety tip. Threats, police or arrest claims, requests for a code, screen-sharing apps, and money together with another app, a link or a number, or repeated asks are listed first, then other money requests and chats that matched two kinds of rule, then the rest; newest first within each. Only the rule and a count are kept here, never message text, and nothing happens to the member unless you act." />
      <FilterPills value={status} onChange={setStatus} options={[{ key: 'open', label: 'Open' }, { key: 'reviewed', label: 'Reviewed' }, { key: 'all', label: 'All' }]} />
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data?.items.length ? (
        <Card><EmptyState icon="chatbubbles-outline" tint="green" title="No signals" text="No chat has matched a safety rule in this list." /></Card>
      ) : data.items.map((s) => (
        <Card key={s.id}>
          <View style={styles.rowHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{s.member.name}</Text>
              <Text style={styles.small}>{s.member.email} · {s.hits} matching message{s.hits === 1 ? '' : 's'} · last {timeAgo(s.updatedAt)}</Text>
            </View>
            <StatePill state={s.status === 'open' ? 'pending' : 'completed'} label={s.status === 'open' ? 'Open' : s.status === 'dismissed' ? 'Dismissed' : 'Handled'} />
          </View>
          {s.risk ? <KeyValue label="Look at it" value={lookAt(s)} /> : null}
          <KeyValue label="Rules matched" value={s.rules.map((r) => r.label).join('; ')} last />
          <SignalsLine s={s.signals} />
          {s.status !== 'open' && s.reviewNote ? <Text style={[styles.small, { marginTop: 6 }]}>{s.reviewedBy}: {s.reviewNote}</Text> : null}
          {s.status === 'open' ? (
            <View style={styles.actions}>
              <Button title="Dismiss" variant="ghost" size="sm" full={false} onPress={() => review(s, 'dismissed')} />
              <Button title="Warn member" variant="outline" size="sm" full={false} onPress={() => setWarnFor(s)} />
            </View>
          ) : null}
        </Card>
      ))}
      <WarnSheet visible={!!warnFor} name={warnFor?.member.name || ''} initialGuideline={warnFor?.rules.some((r) => r.code === 'money') ? 'money' : 'spam'} onClose={() => setWarnFor(null)}
        onWarn={async (guideline, reason) => {
          if (!warnFor) return;
          try { await AdminApi.warnMember(warnFor.member.id, guideline, reason); await AdminApi.reviewSignal(warnFor.id, 'actioned', `Warned: ${reason}`); toast.show('Warning sent'); setWarnFor(null); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); }
        }} />
    </View>
  );
}

const GUIDELINES: { key: string; title: string }[] = [
  { key: 'genuine', title: 'Be genuine' }, { key: 'respect', title: 'Be respectful' }, { key: 'money', title: 'No requests for money' },
  { key: 'privacy', title: 'Keep it safe' }, { key: 'adults_only', title: 'Adults only' }, { key: 'content', title: 'Appropriate photos and content' },
  { key: 'spam', title: 'No spam or advertising' }, { key: 'child_safety', title: 'Protecting children' },
  { key: 'consent', title: 'Consent and respect' }, { key: 'friends_only', title: 'Friends means friendship' },
];

/**
 * "Remove from Casual" (5.16): the member leaves Casual and cannot choose it again until the team
 * allows it. A note is required; the member is told, with the guideline Consent and respect, and can
 * ask for a review. Used from a member's record and from a report about a casual connection.
 */
export function CasualRestrictSheet({ visible, name, onClose, onConfirm }: { visible: boolean; name: string; onClose: () => void; onConfirm: (note: string) => Promise<any> | void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  // Each time the sheet opens the note starts empty.
  const [shown, setShown] = useState(visible);
  if (shown !== visible) {
    setShown(visible);
    if (visible) { setNote(''); setBusy(false); }
  }
  return (
    <Sheet visible={visible} onClose={busy ? () => undefined : onClose} title={`Remove ${name || 'this member'} from Casual?`} maxWidth={480}>
      <Text style={[styles.body, { marginBottom: space.md }]}>They leave Casual straight away and cannot choose it, or Open to casual, until the team allows it again. They are told, with the guideline Consent and respect, and can ask for a review.</Text>
      <TextField label="Note for the record" required multiline value={note} onChangeText={(t) => setNote(t.slice(0, 300))} counter={300} helper="Saved with the decision and in the audit log." />
      <View style={{ gap: 8 }}>
        <Button title="Remove from Casual" variant="danger" disabled={!note.trim()} loading={busy}
          onPress={async () => { setBusy(true); try { await onConfirm(note.trim()); } finally { setBusy(false); } }} />
        <Button title="Cancel" variant="ghost" onPress={onClose} disabled={busy} />
      </View>
    </Sheet>
  );
}

function WarnSheet({ visible, name, initialGuideline = '', onClose, onWarn }: { visible: boolean; name: string; initialGuideline?: string; onClose: () => void; onWarn: (guideline: string, reason: string) => void }) {
  const [guideline, setGuideline] = useState(initialGuideline);
  const [reason, setReason] = useState('');
  useEffect(() => { if (visible) { setGuideline(initialGuideline); setReason(''); } }, [visible, initialGuideline]);
  return (
    <Sheet visible={visible} onClose={onClose} title={`Warn ${name}`}>
      {GUIDELINES.map((g) => <RadioRow key={g.key} label={g.title} selected={guideline === g.key} onPress={() => setGuideline(g.key)} />)}
      <TextField label="Reason (for the team)" required multiline value={reason} onChangeText={(t) => setReason(t.slice(0, 300))} counter={300} />
      <InfoNote text="The member is told which guideline and how to ask for a review." style={{ marginBottom: space.md }} />
      <Button title="Send warning" onPress={() => onWarn(guideline, reason.trim())} disabled={!guideline || reason.trim().length < 3} />
    </Sheet>
  );
}

// ---------------- Member record (Members section) ----------------

/** Trust and safety part of a member's record: report history, decisions, the visibility hold, warnings. */
export function MemberSafety({ memberId, name, detail, canReview, onChanged }: { memberId: string; name: string; detail: any; canReview: boolean; onChanged: () => void }) {
  const toast = useToast();
  const [warn, setWarn] = useState(false);
  const [holdNote, setHoldNote] = useState('');
  const [holdSheet, setHoldSheet] = useState(false);
  const s = detail?.safety;
  if (!s) return null;
  const onHold = !!s.hold;
  return (
    <View style={{ marginTop: space.md }}>
      <Text style={styles.label}>Trust and safety</Text>
      <Text style={styles.small}>{signalsText(s)}</Text>
      {s.pendingPhotoUrl ? <View style={{ marginTop: 8 }}><Text style={styles.small}>Photo waiting for review:</Text><Image source={{ uri: assetUrl(s.pendingPhotoUrl) }} style={[styles.photo, { width: 96, height: 96 }]} accessibilityLabel={`Photo waiting for review from ${name}`} /></View> : null}
      {onHold ? <InfoNote tone="amber" icon="eye-off-outline" text={`Hidden from people who are not connected with them since ${formatDate(s.hold.since)}.`} style={{ marginTop: 8 }} /> : null}
      {s.actions?.length ? s.actions.map((a: any) => <Text key={a.id} style={styles.small}>{formatDate(a.createdAt)} · {ACTION_LABEL[a.action] || a.action}{a.guideline ? ` · ${a.guideline.title}` : ''} · {a.status}</Text>) : null}
      {s.appeals?.length ? s.appeals.map((a: any) => <Text key={a.id} style={styles.small}>{formatDate(a.createdAt)} · request for review ({APPEAL_TYPE[a.type] || a.type}) · {APPEAL_STATUS[a.status] || a.status}</Text>) : null}
      {canReview ? (
        <View style={styles.actions}>
          <Button title="Warn" variant="outline" size="sm" full={false} icon="alert-circle-outline" onPress={() => setWarn(true)} />
          <Button title={onHold ? 'Show profile again' : 'Hide from new people'} variant="ghost" size="sm" full={false} onPress={() => setHoldSheet(true)} />
        </View>
      ) : null}
      <WarnSheet visible={warn} name={name} onClose={() => setWarn(false)} onWarn={async (g, r) => {
        try { await AdminApi.warnMember(memberId, g, r); toast.show('Warning sent'); setWarn(false); onChanged(); } catch (e) { toast.show(errorMessage(e), 'error'); }
      }} />
      <Sheet visible={holdSheet} onClose={() => setHoldSheet(false)} title={onHold ? 'Show this profile again' : 'Hide this profile from new people'}>
        <Text style={[styles.body, { marginBottom: space.md }]}>{onHold ? 'The profile appears again in Discover, profile pages and requests.' : 'The profile disappears from Discover, profile pages and requests for everyone not already connected. This is not a suspension: the member can still sign in and talk with their connections.'}</Text>
        <TextField label="Reason" required value={holdNote} onChangeText={(t) => setHoldNote(t.slice(0, 300))} />
        <Button title="Confirm" disabled={holdNote.trim().length < 3} onPress={async () => {
          try { await AdminApi.setHold(memberId, !onHold, holdNote.trim()); toast.show('Saved'); setHoldSheet(false); setHoldNote(''); onChanged(); } catch (e) { toast.show(errorMessage(e), 'error'); }
        }} />
      </Sheet>
    </View>
  );
}

/** Suspend with the guideline that was broken, so the member is told why at sign-in. */
export function SuspendSheet({ visible, name, onClose, onSuspend }: { visible: boolean; name: string; onClose: () => void; onSuspend: (guideline: string, note: string) => void }) {
  const [guideline, setGuideline] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => { if (visible) { setGuideline(''); setNote(''); } }, [visible]);
  return (
    <Sheet visible={visible} onClose={onClose} title={`Suspend ${name}?`}>
      <Text style={[styles.body, { marginBottom: space.md }]}>They are signed out everywhere and cannot sign in until reactivated. At sign-in they see which guideline was broken and can ask for a review.</Text>
      {GUIDELINES.map((g) => <RadioRow key={g.key} label={g.title} selected={guideline === g.key} onPress={() => setGuideline(g.key)} />)}
      <TextField label="Reason (for the team)" required value={note} onChangeText={(t) => setNote(t.slice(0, 300))} />
      <Button title="Suspend" variant="danger" onPress={() => onSuspend(guideline, note.trim())} disabled={!guideline || note.trim().length < 3} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  inline: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  name: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  body: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.textSoft },
  label: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.text, marginTop: space.md, marginBottom: 6 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: space.md },
  detail: { marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
  imgs: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: space.md },
  doc: { width: 260, height: 180, borderRadius: radius.sm, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.lg },
  photoCard: { flexBasis: 220, flexGrow: 1, maxWidth: 320 },
  photo: { width: '100%' as any, aspectRatio: 1, borderRadius: radius.sm, backgroundColor: colors.bg },
});
