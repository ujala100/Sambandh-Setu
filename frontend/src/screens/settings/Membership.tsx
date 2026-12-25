import React, { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MembershipApi, MembershipDuration, MembershipNext, MembershipOrder, MembershipState, MembershipStep, errorMessage } from '../../api';
import { useLoad } from '../../hooks/useAsync';
import { useLayout } from '../../hooks/useLayout';
import { colors, fonts, space } from '../../theme';
import { Button, Card, ErrorState, InfoNote, Loading, RadioRow, Segmented, TextField, TextLink, useToast } from '../../ui';
import { formatDate } from '../../utils/format';
import { payWithRazorpay, razorpaySupported } from '../../utils/razorpay';
import { SettingsPage } from './SettingsHome';
import { MEMBERSHIP_STAYS_FREE } from '../../components/MembershipNeeded';

/** Amounts arrive in minor units (centimes). */
const money = (minor: number, currency = 'CHF') => `${currency} ${(minor / 100).toFixed(2)}`;

const DURATION_NAMES: Record<MembershipDuration['key'] | 'intro', string> = { day: '24 hours', week: '7 days', month: '1 month', quarter: '3 months', intro: 'Free first month' };
/** What needs a membership after the free first month, and what stays free (backend services/membership.js). */
const NEEDS = 'Discovering people, sending interest and sending messages need a membership.';

const METHOD: Record<string, string> = {
  email_code: 'confirmed with an email code',
  authenticator_app: 'authenticator app turned on',
  sms_code: 'confirmed with a text message code',
  document_review: 'identity document reviewed',
  equivalent_verification: 'equivalent verification accepted by the team',
};

/** Where each step is done in Settings. */
const STEP_ROUTE: Record<MembershipStep['key'], { route: string; label: string }> = {
  email: { route: 'EmailAddress', label: 'Go to Email address' },
  security: { route: 'AuthenticatorApp', label: 'Go to Authenticator app' },
  mobile: { route: 'PhoneNumber', label: 'Go to Phone number' },
  identity: { route: 'Verification', label: 'Go to Verification' },
};

const ORDER_STATUS: Record<MembershipOrder['status'], string> = { pending: 'Waiting for payment', paid: 'Paid', failed: 'Payment failed', refunded: 'Refunded' };

function StepRow({ step, currency, last, wide, onGo }: { step: MembershipStep; currency: string; last: boolean; wide: boolean; onGo: () => void }) {
  const state = step.status === 'done'
    ? `Done: ${METHOD[step.method || ''] || 'complete'}${step.validUntil ? `, valid until ${formatDate(step.validUntil)}` : ''}.`
    : step.status === 'expired' ? 'Expired. Verify again to count it.'
    : step.status === 'unavailable' ? `${step.unavailableReason || 'Not offered yet.'} It is left out, so it does not raise your price.`
    : 'Not done yet.';
  const worth = step.status !== 'unavailable' && step.worthOnMonth ? money(step.worthOnMonth, currency) : null;
  return (
    <View style={[styles.step, !last && styles.rule]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
        <Text style={styles.stepTitle}>{step.label}</Text>
        {wide && worth ? <Text style={styles.worth}>{worth}</Text> : null}
      </View>
      {!wide && worth ? <Text style={[styles.small, { color: colors.text }]}>Worth {worth} on the 1-month price.</Text> : null}
      <Text style={[styles.small, step.status === 'done' && { color: colors.success }]}>{state}</Text>
      {step.status === 'todo' || step.status === 'expired' ? (
        <>
          <Text style={[styles.small, { marginTop: 4 }]}>{step.howTo}</Text>
          <TextLink title={STEP_ROUTE[step.key].label} size={13} onPress={onGo} style={{ alignSelf: 'flex-start' }} />
        </>
      ) : null}
    </View>
  );
}

const newKey = () => `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

/** Buying, shown only while checkout is open (feature flag and an approved provider; sandbox outside production). */
function Buy({ state, wide, onPaid }: { state: MembershipState; wide: boolean; onPaid: () => void }) {
  const toast = useToast();
  const [duration, setDuration] = useState<MembershipDuration['key']>('month');
  const [pending, setPending] = useState<MembershipNext | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // One key per attempt, so a repeated tap returns the same order instead of a second one.
  const key = useRef(newKey());
  if (!state.checkout.available) return null;
  const sandbox = state.checkout.sandbox;
  const d = state.quote.durations.find((x) => x.key === duration)!;
  const minimum = state.checkout.minimum || 1;
  const belowMinimum = (price: number) => price < minimum;

  const choose = (k: MembershipDuration['key']) => { setDuration(k); setPending(null); setNote(null); key.current = newKey(); };

  /** Razorpay Checkout, then the server's own check of the payment. */
  const payWithProvider = async (next: MembershipNext) => {
    if (!next.keyId || !next.providerOrderId || !next.amount || !next.currency) { setError('The payment could not start. Please try again.'); return; }
    let failedAttempt: string | null = null;
    const result = await payWithRazorpay({
      keyId: next.keyId, providerOrderId: next.providerOrderId, amount: next.amount, currency: next.currency, orderId: next.orderId,
      description: `Membership, ${DURATION_NAMES[duration]}`, color: colors.primary,
      onFailedAttempt: (m) => { failedAttempt = m; },
    });
    if (!result) {
      setNote(failedAttempt ? `${failedAttempt} Your order is still open: continue when you are ready.` : 'Payment not finished. Your order is still open: continue when you are ready.');
      return;
    }
    const done = await MembershipApi.confirm(next.orderId, { providerOrderId: result.razorpay_order_id, paymentId: result.razorpay_payment_id, signature: result.razorpay_signature });
    if (done.order.status === 'paid') {
      setPending(null);
      setNote(null);
      key.current = newKey();
      toast.show('Payment received. Your membership is active.');
      onPaid();
    } else {
      setNote('Razorpay is still processing your payment. Your membership starts as soon as it is confirmed; please do not pay again.');
    }
  };

  const start = async () => {
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      const r = await MembershipApi.checkout(duration, key.current);
      if (r.order.status === 'failed') { key.current = newKey(); setError('That attempt did not go through and nothing was charged. Please try again.'); return; }
      if (!r.next) { key.current = newKey(); onPaid(); return; }
      setPending(r.next);
      if (r.next.kind === 'razorpay') await payWithProvider(r.next);
    } catch (e) {
      // A refused or unanswered order is closed on the server; the next try starts a new one.
      key.current = newKey();
      setError(errorMessage(e));
    } finally { setBusy(false); }
  };
  const resume = async () => {
    if (!pending) return;
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      // A payment made before the window closed counts once the server has checked it: never ask twice.
      const mine = (await MembershipApi.orders()).items.find((o) => o.id === pending.orderId);
      if (mine && mine.status !== 'pending') {
        setPending(null);
        key.current = newKey();
        if (mine.status === 'paid') toast.show('Payment received. Your membership is active.');
        onPaid();
        return;
      }
      await payWithProvider(pending);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  const payInSandbox = async () => {
    if (!pending) return;
    setError(null);
    setBusy(true);
    try {
      await MembershipApi.sandboxPay(pending.orderId);
      setPending(null);
      key.current = newKey();
      toast.show('Test payment recorded');
      onPaid();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <Card style={{ marginBottom: space.lg }}>
      <Text style={styles.h} accessibilityRole="header">Buy a membership</Text>
      {sandbox ? <InfoNote tone="amber" icon="flask-outline" text="Test mode: payments here are simulated and no money moves. This mode is never available on the live site." style={{ marginBottom: space.md }} /> : null}
      {wide ? (
        <Segmented options={state.quote.durations.map((x) => ({ key: x.key, label: DURATION_NAMES[x.key] }))} value={duration} onChange={choose} style={{ marginBottom: space.md }} />
      ) : (
        <View style={{ marginBottom: space.sm }}>
          {state.quote.durations.map((x) => (
            <RadioRow key={x.key} label={DURATION_NAMES[x.key]} description={`${money(x.price, state.quote.currency)}${belowMinimum(x.price) ? ', below the card minimum' : ''}`} selected={duration === x.key} onPress={() => choose(x.key)} />
          ))}
        </View>
      )}
      <Text style={styles.body}>{DURATION_NAMES[d.key]} for {money(d.price, state.quote.currency)}{d.perMonthEquivalent ? `, billed as one payment (${money(d.perMonthEquivalent, state.quote.currency)} a month)` : ''}. If you already have a membership, the new period starts when the current one ends.</Text>
      {!sandbox && state.checkout.provider === 'razorpay' ? (
        <Text style={[styles.small, { marginTop: space.sm }]}>Payment is handled by Razorpay in its own secure window; Sambandh never sees your card details. Prices are in Swiss francs, so your bank may add a currency conversion fee, and your statement may show the name of the Razorpay account that collects payments for Sambandh.</Text>
      ) : null}
      {belowMinimum(d.price) ? (
        <InfoNote icon="information-circle-outline" text={`Card payments start at ${money(minimum, state.quote.currency)}. Your price for ${DURATION_NAMES[d.key]} is below that, so choose a longer duration.`} style={{ marginTop: space.md }} />
      ) : null}
      {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginTop: space.md }} /> : null}
      {note ? <InfoNote icon="time-outline" text={note} style={{ marginTop: space.md }} /> : null}
      {!sandbox && state.checkout.provider === 'razorpay' && !razorpaySupported ? (
        <InfoNote icon="globe-outline" text="Payments open on the web: sign in at sambandh.online to buy a membership." style={{ marginTop: space.md }} />
      ) : pending ? (
        sandbox ? <Button title="Complete the test payment" onPress={payInSandbox} loading={busy} style={{ marginTop: space.md }} />
          : pending.kind === 'razorpay' ? <Button title="Continue to payment" onPress={resume} loading={busy} style={{ marginTop: space.md }} />
          : <InfoNote icon="time-outline" text="Your order is waiting for the payment provider." style={{ marginTop: space.md }} />
      ) : (
        <Button title={`Continue with ${money(d.price, state.quote.currency)}`} onPress={start} loading={busy} disabled={belowMinimum(d.price)} style={{ marginTop: space.md }} />
      )}
    </Card>
  );
}

function PriceReview() {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    setError(null);
    if (message.trim().length < 10) return setError('Tell us in at least 10 characters what looks wrong');
    setBusy(true);
    try { const r = await MembershipApi.review(message.trim()); setSent(r.ticketId); setMessage(''); toast.show('Sent to the team'); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  if (sent) return <InfoNote tone="green" icon="checkmark-circle" text={`Sent. A member of the team will look at your price and reply in Help & Support. Reference ${sent.slice(-8).toUpperCase()}.`} />;
  if (!open) return <TextLink title="Does your price look wrong? Ask a person to check it" size={13} onPress={() => setOpen(true)} style={{ alignSelf: 'flex-start' }} />;
  return (
    <Card>
      <Text style={styles.h} accessibilityRole="header">Ask a person to check your price</Text>
      <Text style={[styles.small, { marginBottom: space.md }]}>We include which steps are done, so you don't need to. Don't include passwords or document numbers.</Text>
      <TextField label="What looks wrong?" required value={message} onChangeText={setMessage} multiline numberOfLines={4} maxLength={2000} />
      {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginBottom: space.md }} /> : null}
      <Button title="Send to the team" onPress={send} loading={busy} />
    </Card>
  );
}

/** Settings > Membership: one price for everyone, lowered only by completed verification. */
export function Membership({ navigation }: any) {
  const { wide } = useLayout();
  const { data, error, loading, reload } = useLoad(() => MembershipApi.get());
  const history = useLoad(() => MembershipApi.orders().then((r) => r.items));
  const page = (children: React.ReactNode) => (
    <SettingsPage active="membership" title="Membership" subtitle="Your price, and the verification steps that lower it.">{children}</SettingsPage>
  );
  if (loading && !data) return page(<Loading />);
  if (error && !data) return page(<ErrorState message={error} onRetry={reload} />);
  if (!data) return page(null);

  const q = data.quote;
  const month = q.durations.find((d) => d.key === 'month');
  const orders = history.data || [];

  return page(
    <>
      <Card style={{ marginBottom: space.lg }}>
        <Text style={styles.over}>Your membership</Text>
        {data.active?.source === 'introductory' ? (
          <Text style={styles.status}>Free first month, until {formatDate(data.active.endsAt)}</Text>
        ) : data.active ? (
          <Text style={styles.status}>Active until {formatDate(data.active.endsAt)}</Text>
        ) : (
          <Text style={styles.status}>No membership</Text>
        )}
        {data.upcoming.map((p) => (
          <Text key={p.id} style={styles.small}>Then {DURATION_NAMES[p.duration]} from {formatDate(p.startsAt)} to {formatDate(p.endsAt)}.</Text>
        ))}
        {data.access?.required ? (
          <Text style={[styles.body, { marginTop: space.sm }]}>
            {data.active?.source === 'introductory'
              ? `When it ends, ${NEEDS.charAt(0).toLowerCase()}${NEEDS.slice(1)} ${MEMBERSHIP_STAYS_FREE} A membership you buy now starts when your free month ends.`
              : data.active ? MEMBERSHIP_STAYS_FREE : `${data.access.endedIntro ? 'Your free month has ended. ' : ''}${NEEDS} ${MEMBERSHIP_STAYS_FREE}`}
          </Text>
        ) : null}
        {!data.checkout.available ? <Text style={[styles.body, { marginTop: space.sm }]}>{data.checkout.reason}</Text> : null}
      </Card>

      {data.idCheck?.recommended ? (
        <Card style={{ marginBottom: space.lg }} accessibilityLabel="Verify your identity">
          <Text style={styles.h} accessibilityRole="header">Verify your identity</Text>
          <Text style={styles.body}>
            Highly recommended after paying for a membership, though never required. A person on our team checks one document, such as a passport, PAN card,
            driving licence, voter ID or a masked Aadhaar copy. Verified members get the tick on their profile, and people who accept only verified
            members can contact them.
          </Text>
          <View style={{ flexDirection: 'row', marginTop: space.md }}>
            <Button title="Verify identity" size="sm" full={false} onPress={() => navigation.navigate('VerificationFlow', { type: 'identity' })} />
          </View>
        </Card>
      ) : data.idCheck?.inReview ? (
        <Text style={[styles.small, { marginBottom: space.lg }]}>Your identity document is with our team for review.</Text>
      ) : null}

      <Buy state={data} wide={wide} onPaid={() => { reload(); history.reload(); }} />

      <Card style={{ marginBottom: space.lg }}>
        <Text style={styles.h} accessibilityRole="header">Your prices</Text>
        <View style={[styles.tr, styles.rule]}>
          <Text style={[styles.th, styles.c1]}>Duration</Text>
          <Text style={[styles.th, styles.cn]}>Your price</Text>
          {wide ? <Text style={[styles.th, styles.cn]}>Standard</Text> : null}
          {wide ? <Text style={[styles.th, styles.cn]}>Lowest</Text> : null}
        </View>
        {q.durations.map((d, i) => (
          <View key={d.key} style={[styles.tr, i < q.durations.length - 1 && styles.rule]}>
            <View style={styles.c1}>
              <Text style={styles.td}>{DURATION_NAMES[d.key]}</Text>
              {d.perMonthEquivalent ? <Text style={styles.tiny}>{money(d.perMonthEquivalent, q.currency)} a month, one payment</Text> : null}
              {!wide ? <Text style={styles.tiny}>Standard {money(d.standard, q.currency)}{'\n'}Lowest {money(d.minimum, q.currency)}</Text> : null}
            </View>
            <Text style={[styles.td, styles.cn, { fontFamily: fonts.semibold }]}>{money(d.price, q.currency)}</Text>
            {wide ? <Text style={[styles.td, styles.cn, styles.muted]}>{money(d.standard, q.currency)}</Text> : null}
            {wide ? <Text style={[styles.td, styles.cn, styles.muted]}>{money(d.minimum, q.currency)}</Text> : null}
          </View>
        ))}
        {month ? (
          <Text style={[styles.body, { marginTop: space.md }]}>
            {month.saved > 0 ? `On 1 month you save ${money(month.saved, q.currency)} on the standard price. ` : ''}
            {month.additional > 0 ? `The remaining steps below would take ${money(month.additional, q.currency)} more off.` : 'You have the lowest price.'}
          </Text>
        ) : null}
      </Card>

      <Card style={{ marginBottom: space.lg }}>
        <Text style={styles.h} accessibilityRole="header">What lowers your price</Text>
        {wide ? <Text style={[styles.small, { marginBottom: space.sm, textAlign: 'right' }]}>Worth on 1 month</Text> : null}
        {q.steps.map((s, i) => (
          <StepRow key={s.key} step={s} currency={q.currency} last={i === q.steps.length - 1} wide={wide} onGo={() => navigation.navigate(STEP_ROUTE[s.key].route)} />
        ))}
        <Text style={[styles.small, { marginTop: space.md }]}>{q.explanation}</Text>
      </Card>

      {orders.length ? (
        <Card style={{ marginBottom: space.lg }}>
          <Text style={styles.h} accessibilityRole="header">Payments</Text>
          {orders.map((o, i) => (
            <View key={o.id} style={[styles.tr, i < orders.length - 1 && styles.rule]}>
              <View style={styles.c1}>
                <Text style={styles.td}>{DURATION_NAMES[o.duration]}</Text>
                <Text style={styles.tiny}>{formatDate(o.paidAt || o.createdAt)}{o.provider === 'sandbox' ? ' · test payment' : ''}</Text>
              </View>
              <Text style={[styles.td, styles.cn]}>{money(o.amount, o.currency)}</Text>
              <Text style={[styles.td, styles.cn, styles.muted, { flex: wide ? 1.4 : 1.2 }]}>{ORDER_STATUS[o.status] || o.status}</Text>
            </View>
          ))}
        </Card>
      ) : null}

      <Card style={{ marginBottom: space.lg }}>
        <Text style={styles.h} accessibilityRole="header">Refunds</Text>
        <Text style={styles.body}>
          A double charge, or a payment whose membership did not start, is refunded in full. Any other refund request is reviewed by a person on our
          team; a refund ends the membership it paid for. Nothing renews by itself: each membership is one payment for the time shown. Ask for a refund
          from Help & Support.
        </Text>
      </Card>

      <PriceReview />
    </>
  );
}

const styles = StyleSheet.create({
  over: { fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 0.8, color: colors.muted, textTransform: 'uppercase', marginBottom: 6 },
  status: { fontFamily: fonts.bold, fontSize: 20, color: colors.text, marginBottom: 4 },
  h: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text, marginBottom: 10 },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.textSoft },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  tiny: { fontFamily: fonts.regular, fontSize: 11.5, lineHeight: 16, color: colors.muted, marginTop: 2 },
  muted: { color: colors.muted },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 8 },
  rule: { borderBottomWidth: 1, borderBottomColor: colors.border },
  th: { fontFamily: fonts.semibold, fontSize: 12, color: colors.muted },
  td: { fontFamily: fonts.regular, fontSize: 14, color: colors.text },
  c1: { flex: 1.5, minWidth: 0 },
  cn: { flex: 1, textAlign: 'right' },
  step: { paddingVertical: 12 },
  stepTitle: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text, flex: 1, marginBottom: 2 },
  worth: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
});
