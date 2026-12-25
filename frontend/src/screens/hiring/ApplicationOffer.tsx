/**
 * The Offer tab of a console application (/careers/console/applications/:id?tab=offer).
 *
 * Someone who records decisions prepares the offer at the Offer stage. A second person approves it
 * (the platform owner may approve their own, and the audit log says so). It goes to the candidate
 * only while one of the role's seats is free; when every seat is taken, an approved offer can wait on
 * the waitlist. services/hiring/offers.js holds the rules. This tab shows where the offer stands and
 * only the steps the API says this person may take (offer.can).
 */
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, space } from '../../theme';
import { Button, ConfirmDialog, SelectField, TextField, useToast } from '../../ui';
import { ApiError, errorMessage, Hiring } from '../../careers/api';
import { formatDate, formatDateTime, formatOfferPay, formatRange, seatsText } from '../../careers/format';
import type { OfferPay, PayCheck, StaffApplication, StaffMeta, StaffOffer } from '../../careers/types';
import { Banner, KeyValueList, NoteDialog, Panel, Section, careersStyles, fieldError, isCode } from '../../careers/ui';
import { ChoiceRow, GuardNotice, plural, refuse, useGuarded } from '../../careers/ui/pipeline-kit';

type OfferApp = Pick<StaffApplication, 'id' | 'status' | 'erased' | 'restricted' | 'offers' | 'seats' | 'can' | 'role'> & { stage: { name: string; kind: string } | null };
type Saved = (res: StaffApplication) => void;

/** The furthest reply date an offer may give (offers.js MAX_REPLY_DAYS). */
const MAX_REPLY_DAYS = 60;
/** Offers that are over: a new version can be prepared after them. */
const ENDED = ['declined', 'withdrawn', 'expired'];

/** Today as the API counts it (UTC), YYYY-MM-DD. */
const today = () => new Date().toISOString().slice(0, 10);
/** The latest reply date an offer may give today. */
const latestReplyDate = () => new Date(Date.now() + MAX_REPLY_DAYS * 864e5).toISOString().slice(0, 10);
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

function payCheckText(check: PayCheck | undefined, pay: OfferPay | null | undefined) {
  if (!check || !pay || check.state === 'incomplete') return '';
  const ranges = check.ranges.map((r) => `${r.country ? `${r.country}: ` : ''}${formatRange({ min: r.min, max: r.max, currency: pay.currency, period: pay.period })}`).join('; ');
  if (check.state === 'within') return `Within the role's approved range (${ranges}).`;
  if (check.state === 'outside') return `Outside the role's approved range (${ranges}). The approver sees the reason given.`;
  return 'The role has no approved pay range in this currency and period. The approver sees the reason given.';
}

// ---------------- The tab ----------------

export function OfferTab({ app, meta, readOnly, onSaved, onReload, onOpenDecision }: {
  app: OfferApp; meta: StaffMeta | null; readOnly: string; onSaved: Saved; onReload: () => void; onOpenDecision: () => void;
}) {
  const offers = app.offers || [];
  const current = offers[0] || null;
  const earlier = offers.slice(1);
  const active = app.status === 'active' && !app.erased;
  const atOffer = app.stage?.kind === 'offer';
  const mayStart = active && !app.restricted && app.can.decide && atOffer && (!current || ENDED.includes(current.status));
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <View>
      {app.seats ? (
        <Section title="Seats for this role">
          <Panel>
            <Text style={styles.lead}>{seatsText(app.seats)}</Text>
            {app.seats.waitlisted ? <Text style={[careersStyles.body, { marginTop: 4 }]}>{plural(app.seats.waitlisted, 'approved offer is', 'approved offers are')} waiting for a seat.</Text> : null}
            <Text style={[careersStyles.caption, { marginTop: space.sm }]}>
              The seats are the role&apos;s openings. A sent offer holds one until its reply date, an accepted one until the hire is recorded. A declined, withdrawn or lapsed offer gives its seat back.
            </Text>
          </Panel>
        </Section>
      ) : null}

      {app.restricted && active ? <Banner tone="warning" title="Processing is restricted" text="Offers are paused until a privacy administrator lifts the restriction." style={{ marginBottom: space.lg }} /> : null}

      {current ? (
        <Section title={`Offer, version ${current.version}`}>
          <OfferCard app={app} offer={current} meta={meta} editing={editing === current.id} onEdit={(on) => setEditing(on ? current.id : null)}
            onSaved={onSaved} onReload={onReload} onOpenDecision={onOpenDecision} />
        </Section>
      ) : (
        <Section title="Offer">
          <Panel>
            <Text style={careersStyles.body}>
              {!active ? 'No offer was prepared for this application.'
                : atOffer ? (app.can.decide ? 'No offer yet.' : readOnly || 'No offer yet. Someone who records decisions prepares it.')
                  : 'Offers are prepared at the Offer stage. Move the application there under Stage and decision first.'}
            </Text>
            {active && !atOffer && app.can.decide ? (
              <View style={styles.actions}><Button title="Stage and decision" variant="outline" size="sm" full={false} onPress={onOpenDecision} /></View>
            ) : null}
          </Panel>
        </Section>
      )}

      {mayStart ? (
        <Section title={current ? 'Prepare a new offer' : 'Prepare the offer'}>
          <StartOffer appId={app.id} again={!!current} onStarted={(res) => { onSaved(res); setEditing(res.offers?.[0]?.id || null); }} />
        </Section>
      ) : null}

      {earlier.length ? (
        <Section title="Earlier versions" subtitle="Kept for the record. Only the latest version can change.">
          <View style={{ gap: space.md }}>
            {earlier.map((o) => (
              <Panel key={o.id}>
                <Text style={styles.cardTitle}>Version {o.version}</Text>
                <OfferFacts offer={o} />
                <Trail offer={o} />
              </Panel>
            ))}
          </View>
        </Section>
      ) : null}
    </View>
  );
}

function StartOffer({ appId, again, onStarted }: { appId: string; again: boolean; onStarted: Saved }) {
  const toast = useToast();
  const guard = useGuarded();
  const start = () => guard.run(async () => {
    onStarted(await Hiring.prepareOffer(appId, {}));
    toast.show('Offer started. Add the start date, pay and reply date.');
  });
  return (
    <Panel>
      <Text style={[careersStyles.body, { marginBottom: space.md }]}>
        {again ? 'A new version starts from the role, and the earlier ones stay in the record. ' : ''}
        The job title, work mode and place of work come from the role. You add the start date, the pay and the date to reply by, then send it for approval. The candidate sees nothing until an approved offer is sent.
      </Text>
      <GuardNotice guard={guard} />
      <View style={styles.actions}>
        <Button title={again ? 'Prepare a new offer' : 'Prepare the offer'} full={false} loading={guard.busy} onPress={start} />
      </View>
    </Panel>
  );
}

// ---------------- The current offer ----------------

function OfferCard({ app, offer, meta, editing, onEdit, onSaved, onReload, onOpenDecision }: {
  app: OfferApp; offer: StaffOffer; meta: StaffMeta | null; editing: boolean; onEdit: (on: boolean) => void; onSaved: Saved; onReload: () => void; onOpenDecision: () => void;
}) {
  const toast = useToast();
  const guard = useGuarded();
  const [dialog, setDialog] = useState<'' | 'approve' | 'reject' | 'extend' | 'waitlist' | 'record' | 'withdraw'>('');
  const [answer, setAnswer] = useState<'' | 'accepted' | 'declined'>('');
  const can = offer.can;
  const closeDialog = () => { setDialog(''); setAnswer(''); };
  const open = (d: typeof dialog) => { guard.reset(); setAnswer(''); setDialog(d); };

  if (editing && can?.edit) {
    return <OfferForm offer={offer} meta={meta} onSaved={onSaved} onDone={() => onEdit(false)} onReload={onReload} />;
  }

  /** Runs a step; on success closes the dialog and says so. A full role refreshes the page, so the waitlist step appears. */
  const step = (fn: () => Promise<StaffApplication>, done: string) => guard.run(async () => {
    try {
      onSaved(await fn());
    } catch (e) {
      if (isCode(e, 'SEATS_FULL', 'CHANGED', 'OFFER_STATUS', 'SEAT_AVAILABLE', 'ALREADY_WAITLISTED')) { closeDialog(); onReload(); }
      throw e;
    }
    closeDialog();
    toast.show(done);
  });
  const dialogError = guard.error ? fieldError(guard.error, 'note') || errorMessage(guard.error) : null;

  const lapsing = offer.status === 'extended' && !!offer.respondBy && offer.respondBy < today();
  const ahead = offer.waitlist && offer.waitlist.position > 1 ? offer.waitlist.position - 1 : 0;

  return (
    <Panel>
      <OfferFacts offer={offer} />

      {offer.status === 'rejected' || (offer.status === 'draft' && offer.reviewNote) ? (
        <Banner tone="warning" title={`Sent back by ${offer.reviewedBy || 'the approver'}`} text={offer.reviewNote || ''} style={{ marginTop: space.md }} />
      ) : null}
      {offer.status === 'pending' && !can?.approve ? (
        <Text style={[careersStyles.meta, { marginTop: space.md }]}>Waiting for approval by someone who records decisions, other than the person who prepared it.</Text>
      ) : null}
      {offer.status === 'approved' && can?.waitlist ? (
        <Banner tone="warning" title="Every seat is taken" style={{ marginTop: space.md }}
          text="This offer cannot be sent until a seat comes back. Put it on the waitlist: the candidate is told their place, and the people behind it are told when a seat is free." />
      ) : null}
      {offer.status === 'approved' && offer.waitlist ? (
        <Banner tone={can?.extend ? 'success' : 'info'} style={{ marginTop: space.md }}
          title={can?.extend ? 'A seat is free' : `Number ${offer.waitlist.position} on the waitlist`}
          text={can?.extend
            ? `This offer is number ${offer.waitlist.position} on the waitlist.${ahead ? ` ${plural(ahead, 'offer is', 'offers are')} ahead of it.` : ''} You can send it now.`
            : `Waiting since ${formatDate(offer.waitlist.since)}. When a seat comes back, the person who prepared the offer and the recruiter are told.`} />
      ) : null}
      {offer.status === 'approved' && !offer.waitlist && !can?.extend && !can?.waitlist && can ? (
        <Text style={[careersStyles.meta, { marginTop: space.md }]}>Approved. It can be sent while the application is open and a seat is free.</Text>
      ) : null}
      {offer.status === 'extended' ? (
        <Text style={[careersStyles.meta, { marginTop: space.md }]}>
          {lapsing ? 'The reply date has passed. The offer lapses at the next daily check, and its seat comes back.'
            : `Waiting for the candidate's reply by ${formatDate(offer.respondBy)}. They answer in their careers account.`}
        </Text>
      ) : null}
      {offer.status === 'accepted' && app.status === 'active' ? (
        <Banner tone="success" title="The candidate accepted" style={{ marginTop: space.md }}
          text="Record the hire under Stage and decision. The seat stays held until then." action={app.can.decide ? 'Stage and decision' : undefined} onAction={onOpenDecision} />
      ) : null}
      {offer.status === 'declined' && app.status === 'active' ? (
        <Text style={[careersStyles.meta, { marginTop: space.md }]}>
          The candidate declined, and the seat is free again. Record &quot;Offer declined&quot; under Stage and decision to close the application, or prepare a new offer.
        </Text>
      ) : null}

      <Trail offer={offer} />
      {!can && !app.erased ? <Text style={[careersStyles.caption, { marginTop: space.sm }]}>Your hiring role sees the offer&apos;s status and dates, not its terms.</Text> : null}

      {can ? <GuardNotice guard={guard} onReload={onReload} style={{ marginTop: space.md, marginBottom: 0 }} /> : null}
      {can ? (
        <View style={styles.actions}>
          {can.edit ? <Button title="Change the offer" variant="outline" size="sm" full={false} onPress={() => onEdit(true)} /> : null}
          {can.submit ? <Button title="Send for approval" size="sm" full={false} loading={guard.busy && !dialog} onPress={() => step(() => Hiring.submitOffer(offer.id), 'Sent for approval')} /> : null}
          {can.approve ? <Button title="Send back" variant="outline" size="sm" full={false} onPress={() => open('reject')} /> : null}
          {can.approve ? <Button title="Approve" size="sm" full={false} onPress={() => open('approve')} /> : null}
          {can.waitlist ? <Button title="Put on the waitlist" size="sm" full={false} onPress={() => open('waitlist')} /> : null}
          {can.extend ? <Button title="Send to the candidate" size="sm" full={false} onPress={() => open('extend')} /> : null}
          {can.record ? <Button title="Record the candidate's answer" variant="outline" size="sm" full={false} onPress={() => open('record')} /> : null}
          {can.withdraw ? <Button title="Withdraw the offer" variant="dangerOutline" size="sm" full={false} onPress={() => open('withdraw')} /> : null}
        </View>
      ) : null}

      <NoteDialog visible={dialog === 'approve'} title="Approve this offer?" confirmLabel="Approve" busy={guard.busy} error={dialogError}
        message={can?.approveOwn
          ? 'You prepared this offer. As the platform owner you may approve it yourself; the audit log records that you approved your own offer. Once approved it can be sent to the candidate.'
          : 'Once approved, it can be sent to the candidate. The person who prepared it is told.'}
        noteLabel="Note for the person who prepared it" placeholder="Optional"
        onCancel={closeDialog} onConfirm={(note) => step(() => Hiring.approveOffer(offer.id, note || undefined), 'Offer approved')} />
      <NoteDialog visible={dialog === 'reject'} title="Send this offer back?" confirmLabel="Send back" busy={guard.busy} error={dialogError} required minLength={10}
        message="It goes back to the person who prepared it, who can change it and send it for approval again. The candidate is not told."
        noteLabel="What should change?" onCancel={closeDialog} onConfirm={(note) => step(() => Hiring.rejectOffer(offer.id, note), 'Offer sent back')} />
      <ConfirmDialog visible={dialog === 'extend'} title="Send this offer to the candidate?" confirmLabel="Send the offer" busy={guard.busy} onCancel={closeDialog}
        message={`They see it in their careers account, get a notification, and can accept or decline it until ${formatDate(offer.respondBy)}. It holds one of the role's seats until then.${ahead ? ` It is number ${offer.waitlist?.position} on the waitlist, so it takes the free seat before the ${plural(ahead, 'offer', 'offers')} ahead of it.` : ''}`}
        onConfirm={() => step(() => Hiring.extendOffer(offer.id), 'Offer sent to the candidate')} />
      <ConfirmDialog visible={dialog === 'waitlist'} title="Put this offer on the waitlist?" confirmLabel="Put on the waitlist" busy={guard.busy} onCancel={closeDialog}
        message="The candidate is told the team would like to offer them a place and their number on the waitlist, but not the terms. When a seat comes back, the person who prepared the offer and the recruiter are told, and it can be sent."
        onConfirm={() => step(() => Hiring.waitlistOffer(offer.id), 'Offer put on the waitlist')} />
      <NoteDialog visible={dialog === 'record'} title="Record the candidate's answer" confirmLabel="Record the answer" busy={guard.busy} required minLength={10}
        error={dialogError} noteLabel="How did they give their answer?" placeholder="For example: by email to the recruiter on 26 December"
        message="Only when the candidate answered another way, such as by email or phone. They can also answer in their careers account."
        onCancel={closeDialog}
        onConfirm={(note) => {
          if (!answer) { guard.setError(refuse('Choose whether they accepted or declined')); return; }
          step(() => Hiring.recordOfferAnswer(offer.id, { answer, note }), answer === 'accepted' ? 'Answer recorded: accepted' : 'Answer recorded: declined. The seat is free again.');
        }}>
        <View style={{ gap: space.sm, marginBottom: space.md }} accessibilityRole="radiogroup" accessibilityLabel="Their answer">
          <ChoiceRow label="Accepted" selected={answer === 'accepted'} onPress={() => setAnswer('accepted')} />
          <ChoiceRow label="Declined" description="The seat comes back." selected={answer === 'declined'} onPress={() => setAnswer('declined')} />
        </View>
      </NoteDialog>
      <NoteDialog visible={dialog === 'withdraw'} destructive title="Withdraw this offer?" confirmLabel="Withdraw the offer" busy={guard.busy} error={dialogError} required minLength={10}
        message={['extended', 'accepted'].includes(offer.status)
          ? 'The candidate is told the offer was withdrawn. Their application stays open, and the seat comes back.'
          : 'It was not sent, so the candidate is not told. Their application stays open.'}
        noteLabel="Why is it withdrawn?" onCancel={closeDialog} onConfirm={(note) => step(() => Hiring.withdrawOffer(offer.id, note), 'Offer withdrawn')} />
    </Panel>
  );
}

/** The terms, for people who may see them; otherwise the status. */
function OfferFacts({ offer }: { offer: StaffOffer }) {
  const terms = !!offer.can;
  return (
    <KeyValueList items={[
      { label: 'Status', value: offer.statusName },
      ...(terms ? [
        { label: 'Job title', value: offer.jobTitle },
        { label: 'Start date', value: formatDate(offer.startDate) || 'Not set yet' },
        { label: 'Pay', value: formatOfferPay(offer.pay) || 'Not set yet' },
        { label: 'Pay check', value: payCheckText(offer.payCheck, offer.pay) },
        { label: 'Why this pay', value: offer.payNote },
        { label: 'Work mode', value: offer.workModeName },
        { label: 'Place of work', value: offer.location },
        { label: 'Other terms', value: offer.terms },
        { label: 'Reply by', value: formatDate(offer.respondBy) || 'Not set yet' },
        { label: 'Note for the hiring team', value: offer.internalNote },
      ] : []),
    ]} />
  );
}

/** Who did what, and when. */
function Trail({ offer: o }: { offer: StaffOffer }) {
  const when = (iso?: string | null) => formatDateTime(iso || '');
  const sentBack = ['draft', 'rejected'].includes(o.status);
  const lines = [
    o.preparedAt ? `Prepared by ${o.preparedBy || 'a former colleague'}, ${when(o.preparedAt)}` : '',
    o.submittedAt ? `Sent for approval, ${when(o.submittedAt)}` : '',
    o.reviewedAt ? `${sentBack ? 'Sent back' : 'Approved'} by ${o.reviewedBy || 'a former colleague'}, ${when(o.reviewedAt)}${!sentBack && o.reviewNote ? `: ${o.reviewNote}` : ''}` : '',
    o.waitlist ? `Put on the waitlist${o.waitlist.by ? ` by ${o.waitlist.by}` : ''}, ${when(o.waitlist.since)}` : '',
    o.extendedAt ? `Sent to the candidate, ${when(o.extendedAt)}` : '',
    o.answeredAt ? (o.answeredVia === 'staff'
      ? `${o.answerRecordedBy || 'The hiring team'} recorded that the candidate ${o.status === 'declined' ? 'declined' : 'accepted'}, ${when(o.answeredAt)}${o.answerNote ? `: ${o.answerNote}` : ''}`
      : `The candidate ${o.status === 'declined' ? 'declined' : 'accepted'} in their careers account, ${when(o.answeredAt)}${o.answerNote ? `. Their note: ${o.answerNote}` : ''}`) : '',
    o.withdrawnAt ? `Withdrawn${o.withdrawnBy ? ` by ${o.withdrawnBy}` : ' when the application closed'}, ${when(o.withdrawnAt)}` : '',
    o.expiredAt ? `Lapsed with no reply by the date, ${when(o.expiredAt)}` : '',
  ].filter(Boolean);
  if (!lines.length) return null;
  return (
    <View style={styles.trail} accessibilityRole="list">
      {lines.map((l) => <Text key={l} style={careersStyles.caption} selectable>{l}</Text>)}
    </View>
  );
}

// ---------------- Changing the terms ----------------

type Terms = { jobTitle: string; startDate: string; payAmount: string; payCurrency: string; payPeriod: string; payNote: string; workMode: string; location: string; terms: string; respondBy: string; internalNote: string };
const FIELDS = ['jobTitle', 'startDate', 'payAmount', 'payCurrency', 'payPeriod', 'payNote', 'workMode', 'location', 'terms', 'respondBy', 'internalNote'];

const termsOf = (o: StaffOffer): Terms => ({
  jobTitle: o.jobTitle || '', startDate: o.startDate || '', payAmount: o.pay ? String(o.pay.amount) : '', payCurrency: o.pay?.currency || '', payPeriod: o.pay?.period || 'year',
  payNote: o.payNote || '', workMode: o.workMode || '', location: o.location || '', terms: o.terms || '', respondBy: o.respondBy || '', internalNote: o.internalNote || '',
});
const digits = (v: string) => v.replace(/[\s,]/g, '');

/** The API's rules for the terms (offers.js cleanTerms), checked first on the device. Completeness is checked when it goes for approval. */
function termsProblem(t: Terms, currencies?: string[]): ApiError | null {
  if (t.jobTitle.trim().length < 2) return refuse('Enter the job title (at least 2 characters)', 'jobTitle');
  const start = t.startDate.trim();
  if (start && !isDate(start)) return refuse('Enter the start date as YYYY-MM-DD', 'startDate');
  const amount = digits(t.payAmount);
  if (amount && (!/^\d+$/.test(amount) || Number(amount) < 1)) return refuse('Enter the pay as a whole number, without decimals', 'payAmount');
  const currency = t.payCurrency.trim().toUpperCase();
  if (currency && (!/^[A-Z]{3}$/.test(currency) || (currencies?.length && !currencies.includes(currency)))) return refuse('Use a three-letter currency code, for example INR, USD or EUR', 'payCurrency');
  const reply = t.respondBy.trim();
  if (reply && !isDate(reply)) return refuse('Enter the reply date as YYYY-MM-DD', 'respondBy');
  return null;
}

function OfferForm({ offer, meta, onSaved, onDone, onReload }: { offer: StaffOffer; meta: StaffMeta | null; onSaved: Saved; onDone: () => void; onReload: () => void }) {
  const toast = useToast();
  const guard = useGuarded();
  const [t, setT] = useState<Terms>(() => termsOf(offer));
  const set = (patch: Partial<Terms>) => { setT((x) => ({ ...x, ...patch })); if (guard.error) guard.reset(); };
  const err = (f: string) => fieldError(guard.error, f);
  const latestReply = latestReplyDate();

  const save = (andSubmit: boolean) => guard.run(async () => {
    const p = termsProblem(t, meta?.currencies);
    if (p) throw p;
    const saved = await Hiring.updateOffer(offer.id, {
      jobTitle: t.jobTitle.trim(), startDate: t.startDate.trim(), payAmount: digits(t.payAmount) || null, payCurrency: t.payCurrency.trim().toUpperCase(), payPeriod: t.payPeriod,
      payNote: t.payNote.trim(), workMode: t.workMode, location: t.location.trim(), terms: t.terms.trim(), respondBy: t.respondBy.trim(), internalNote: t.internalNote.trim(),
    });
    onSaved(saved);
    if (andSubmit) onSaved(await Hiring.submitOffer(offer.id));
    onDone();
    toast.show(andSubmit ? 'Saved and sent for approval' : 'Offer saved');
  });

  return (
    <Panel>
      <Text style={[careersStyles.body, { marginBottom: space.md }]}>
        The candidate sees the job title, start date, pay, work mode, place of work, other terms and the reply date once the offer is approved and sent. The reason for the pay and the note stay with the hiring team.
      </Text>
      <TextField label="Job title" required value={t.jobTitle} onChangeText={(v) => set({ jobTitle: v })} maxLength={120} error={err('jobTitle')} />
      <View style={styles.pair}>
        <View style={styles.half}>
          <TextField label="Start date" value={t.startDate} onChangeText={(v) => set({ startDate: v })} maxLength={10} placeholder="YYYY-MM-DD" autoCapitalize="none" autoCorrect={false}
            helper="A date after today." error={err('startDate')} />
        </View>
        <View style={styles.half}>
          <TextField label="Reply by" value={t.respondBy} onChangeText={(v) => set({ respondBy: v })} maxLength={10} placeholder="YYYY-MM-DD" autoCapitalize="none" autoCorrect={false}
            helper={`No later than ${formatDate(latestReply)} (${MAX_REPLY_DAYS} days).`} error={err('respondBy')} />
        </View>
      </View>
      <View style={styles.pair}>
        <View style={styles.half}>
          <TextField label="Pay" value={t.payAmount} onChangeText={(v) => set({ payAmount: v })} keyboardType="number-pad" placeholder="Whole number" maxLength={16} error={err('payAmount')} />
        </View>
        <View style={styles.quarter}>
          <TextField label="Currency" value={t.payCurrency} onChangeText={(v) => set({ payCurrency: v.toUpperCase() })} maxLength={3} autoCapitalize="characters" placeholder="INR" error={err('payCurrency')} />
        </View>
        <View style={styles.quarter}>
          <SelectField label="How often" title="How often" value={t.payPeriod} options={(meta?.payPeriods || []).map((p) => ({ value: p.key, label: p.name }))}
            onChange={(v) => set({ payPeriod: v })} placeholder="Choose one" error={err('payPeriod')} />
        </View>
      </View>
      <TextField label="Why this pay" optional value={t.payNote} onChangeText={(v) => set({ payNote: v })} multiline maxLength={500} counter={500}
        helper="Needed (at least 10 characters) when the pay is outside the role's approved range, or the role has no range in this currency and period. Only the hiring team sees it." error={err('payNote')} />
      <View style={styles.pair}>
        <View style={styles.half}>
          <SelectField label="Work mode" title="Work mode" optional value={t.workMode} options={[{ value: '', label: 'Not stated' }, ...(meta?.workModes || []).map((m) => ({ value: m.key, label: m.name }))]}
            onChange={(v) => set({ workMode: v })} placeholder="Not stated" error={err('workMode')} />
        </View>
        <View style={styles.half}>
          <TextField label="Place of work" optional value={t.location} onChangeText={(v) => set({ location: v })} maxLength={200} error={err('location')} />
        </View>
      </View>
      <TextField label="Other terms" optional value={t.terms} onChangeText={(v) => set({ terms: v })} multiline maxLength={2000} counter={2000}
        helper="Anything else the candidate should know, such as hours or probation. A formal offer letter or contract, if any, comes separately." error={err('terms')} />
      <TextField label="Note for the hiring team" optional value={t.internalNote} onChangeText={(v) => set({ internalNote: v })} multiline maxLength={1000} error={err('internalNote')} />
      <GuardNotice guard={guard} fields={FIELDS} onReload={onReload} />
      <View style={styles.actions}>
        <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={onDone} disabled={guard.busy} />
        <Button title="Save" variant="outline" size="sm" full={false} loading={guard.busy} onPress={() => save(false)} />
        <Button title="Save and send for approval" size="sm" full={false} loading={guard.busy} onPress={() => save(true)} />
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  lead: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 22, color: colors.text },
  cardTitle: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 22, color: colors.text, marginBottom: space.sm },
  trail: { gap: 4, marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'flex-end', marginTop: space.md },
  pair: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md },
  half: { flexGrow: 1, flexBasis: 220, minWidth: 0 },
  quarter: { flexGrow: 1, flexBasis: 120, minWidth: 0 },
});
