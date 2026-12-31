import React, { useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  MatchmakingApi, MmApplication, MmCatalogue, MmCommunity, MmDecision, MmEvidence, MmField, MmIntroduction, MmOverview, MmQuote, MmScope, errorMessage,
} from '../../api';
import { useLoad } from '../../hooks/useAsync';
import { colors, fonts, radius, space } from '../../theme';
import { Button, Card, CheckRow, ConfirmDialog, ErrorState, InfoNote, Loading, RadioRow, SelectField, TextField, TextLink, Toggle, useToast } from '../../ui';
import { formatDate } from '../../utils/format';
import { pickImage } from '../../utils/image';
import { SettingsPage } from './SettingsHome';

/**
 * Settings > Personalised matchmaking (backend controllers/matchmakingController.js): verified
 * communities, their status for this member, quotes, introductions, who can find them, what they
 * verified, and the decisions they can ask to have looked at again. Nothing here takes money, and the
 * ordinary membership stays as it is whatever happens here.
 */

const francs = (minor: number) => {
  const [i, d] = (minor / 100).toFixed(2).split('.');
  return `CHF ${i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${d}`;
};
const optionsFor = (cat: MmCatalogue, field: string) => (cat.choices[field] || cat.bands[field] || []).map((o) => ({ value: o.key, label: o.label }));
const missingDims = (c: MmCommunity) => c.missing.map((m) => (typeof m === 'string' ? m : m.dimension));
const RATE_SOURCE: Record<string, string> = { ecb: 'European Central Bank reference rate', ecb_usd_peg: 'from the dollar rate and the dirham peg', manual: 'rate set by our team', base: '' };
const DISCOVERY_TEXT = {
  browse: 'Members find each other in Discover, with everyone’s usual matching choices applied both ways.',
  introductions: 'Members meet through introductions arranged by a relationship manager. Nobody can browse to you.',
};
const SCOPE_TEXT: Record<MmScope, { label: string; text: string }> = {
  everyone: { label: 'Everyone who fits', text: 'As now: people who match your choices can find you in Discover, inside and outside your communities.' },
  communities: { label: 'Only people in my communities', text: 'Only members of the communities you are active in can find you. People outside them no longer see you, and you no longer see them.' },
  introductions: { label: 'Only through introductions', text: 'Nobody can browse to you. You meet people only through introductions a relationship manager arranges, and only when you both accept.' },
};
const DECISION_KIND: Record<string, string> = { credential: 'Verification', community: 'Community', application: 'Application', quote: 'Membership options', complimentary: 'Complimentary access', introduction: 'Introduction' };

export function Matchmaking({ navigation }: any) {
  const { data, error, loading, reload } = useLoad(() => MatchmakingApi.get());
  const page = (children: React.ReactNode) => (
    <SettingsPage active="matchmaking" title="Personalised matchmaking" subtitle="Verified communities and private introductions. Your ordinary membership stays as it is.">{children}</SettingsPage>
  );
  if (loading && !data) return page(<Loading />);
  if (error && !data) return page(<ErrorState message={error} onRetry={reload} />);
  if (!data) return page(null);
  const d = data;
  const waiting = d.introductions.filter((i) => ['open', 'waiting'].includes(i.status));
  const past = d.introductions.filter((i) => !['open', 'waiting'].includes(i.status));
  const activeKeys = d.communities.filter((c) => c.status === 'active' || c.status === 'hidden').map((c) => c.key);

  return page(
    <>
      {d.paused ? (
        <InfoNote tone="amber" icon="pause-circle-outline" style={{ marginBottom: space.lg }}
          text="Personalised matchmaking is paused at the moment. Your decisions and settings are kept, and you can still leave a community, change who can find you, withdraw what you sent and ask for a decision to be looked at again." />
      ) : null}

      <Card style={{ marginBottom: space.lg }}>
        <Text style={styles.h} accessibilityRole="header">How it works</Text>
        <Text style={styles.body}>Communities bring together people in the same line of work or life, such as doctors, founders or business families. Some are included in your ordinary membership. Others have their own monthly membership, which we quote for you, with the exact price, before you decide anything.</Text>
        <Text style={[styles.body, { marginTop: space.sm }]}>Each community asks for details a person on our team checks, such as your position or the size of your business. Nothing is approved automatically, and other members never see your documents, your financial details or what you verified.</Text>
        <Text style={[styles.small, { marginTop: space.md }]}>{d.ordinary}</Text>
      </Card>

      {waiting.length ? (
        <View style={{ marginBottom: space.lg }}>
          <Text style={styles.section} accessibilityRole="header">Introductions for you</Text>
          {waiting.map((i) => <Introduction key={i.id} intro={i} navigation={navigation} onChanged={reload} paused={d.paused} />)}
        </View>
      ) : null}

      <Text style={styles.section} accessibilityRole="header">Communities</Text>
      {!d.communities.length ? (
        <Card style={{ marginBottom: space.lg }}>
          <Text style={styles.body}>No communities are open yet. When one opens that fits what you describe below, you can apply here. Nothing changes for you meanwhile.</Text>
        </Card>
      ) : d.communities.map((c) => (
        <Community key={c.key} c={c} data={d} navigation={navigation} onChanged={reload} />
      ))}

      <Scope scope={d.scope} hasCommunity={activeKeys.length > 0} onChanged={reload} />

      <Verifications data={d} navigation={navigation} onChanged={reload} />

      <Business data={d} onChanged={reload} />

      <Rhythm data={d} onChanged={reload} />

      <PrivateRequests data={d} onChanged={reload} />

      <Decisions items={d.decisions} onChanged={reload} />

      {past.length ? (
        <Card style={{ marginBottom: space.lg }}>
          <Text style={styles.h} accessibilityRole="header">Earlier introductions</Text>
          {past.map((i, n) => (
            <View key={i.id} style={[styles.line, n === past.length - 1 && { borderBottomWidth: 0 }]}>
              <Text style={[styles.body, { flex: 1 }]}>{i.person.name}, {i.community.name}</Text>
              <Text style={styles.small}>{i.status === 'connected' ? 'Connected' : i.status === 'declined' ? 'Closed' : i.status === 'expired' ? 'Expired' : 'Withdrawn'} · {formatDate(i.createdAt)}</Text>
            </View>
          ))}
        </Card>
      ) : null}
    </>
  );
}

// ---------------- Communities ----------------

function Community({ c, data, navigation, onChanged }: { c: MmCommunity; data: MmOverview; navigation: any; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'join' | 'leave' | 'withdraw' | null>(null);
  const [asking, setAsking] = useState(false);
  const quote = data.quotes.find((q) => q.communityKey === c.key && ['issued', 'accepted'].includes(q.status));
  const identityMissing = c.requirements.some((r) => r.dimension === 'identity' && !r.verified);
  const toVerify = missingDims(c).filter((x) => x !== 'identity');
  const paused = data.paused;
  const run = async (key: string, fn: () => Promise<unknown>, done: string) => {
    setErr(null);
    setBusy(key);
    try { await fn(); toast.show(done); onChanged(); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(null); }
  };
  const apply = () => navigation.navigate('MatchmakingApply', { communityKey: c.key, dimensions: toVerify.join(',') });
  const member = c.status === 'active' || c.status === 'hidden';

  return (
    <Card style={{ marginBottom: space.lg }} accessibilityLabel={c.name}>
      <Text style={styles.over}>{c.familyLabel}{c.confidential ? ' · confidential' : ''}</Text>
      <Text style={styles.h} accessibilityRole="header">{c.name}</Text>
      <Text style={styles.body}>{c.summary}</Text>
      <Text style={[styles.small, { marginTop: space.sm }]}>{DISCOVERY_TEXT[c.discovery]}</Text>
      <Text style={[styles.small, { marginTop: 4 }]}>
        {c.membership.included ? 'Included in your ordinary membership.' : c.membership.fromMinor !== null
          ? `Its own membership, from ${francs(c.membership.fromMinor)} a month. You see your exact price before you decide.`
          : 'Its own membership. The price is not set yet.'}
      </Text>

      <View style={[styles.rule, { marginVertical: space.md }]} />
      <Text style={styles.label}>What it asks for</Text>
      {c.requirements.map((r) => (
        <View key={r.dimension} style={styles.req}>
          <Ionicons name={r.verified ? 'checkmark-circle' : 'ellipse-outline'} size={17} color={r.verified ? colors.success : colors.faint} />
          <View style={{ flex: 1 }}>
            <Text style={styles.reqTitle}>{r.label}{r.verified ? ': verified' : ''}</Text>
            <Text style={styles.small}>{r.text}</Text>
          </View>
        </View>
      ))}

      <Text style={[styles.status, { marginTop: space.md }]}>{c.text}</Text>
      {c.until && member ? <Text style={styles.small}>Your access lasts until {formatDate(c.until)} unless you renew the verification it relies on.</Text> : null}

      {identityMissing ? (
        <View style={{ marginTop: space.sm }}>
          <Text style={styles.small}>First verify your identity. It is the same check as everywhere on Sambandh.</Text>
          <TextLink title="Go to Verification" size={13} onPress={() => navigation.navigate('Verification')} style={{ alignSelf: 'flex-start', marginTop: 4 }} />
        </View>
      ) : null}

      {['not_started', 'not_verified'].includes(c.status) && !identityMissing && toVerify.length && !paused ? (
        <Button title={c.status === 'not_verified' ? 'Send other documents' : 'Verify your professional profile'} size="sm" full={false} onPress={apply} style={styles.action} />
      ) : null}
      {c.status === 'needs_info' && c.applicationId && !paused ? (
        <Button title="Add information" size="sm" full={false} onPress={() => navigation.navigate('MatchmakingApply', { applicationId: c.applicationId })} style={styles.action} />
      ) : null}
      {['pending_verification', 'needs_info'].includes(c.status) && c.applicationId ? (
        <TextLink title="Withdraw the application" size={13} onPress={() => setConfirm('withdraw')} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
      ) : null}

      {['eligible_join', 'left'].includes(c.status) && !paused ? (
        <Button title="Join this community" size="sm" full={false} loading={busy === 'join'} onPress={() => setConfirm('join')} style={styles.action} />
      ) : null}

      {['eligible_quote', 'declined'].includes(c.status) && !paused ? (
        asking ? <AskQuote c={c} cat={data.options} onDone={() => { setAsking(false); onChanged(); }} onCancel={() => setAsking(false)} />
          : <Button title="See membership options" size="sm" full={false} onPress={() => setAsking(true)} style={styles.action} />
      ) : null}
      {c.status === 'quote_ready' && quote ? <QuoteView q={quote} paused={paused} onChanged={onChanged} /> : null}
      {c.status === 'accepted_pending' && quote?.activation ? <InfoNote icon="time-outline" text={quote.activation.text} style={{ marginTop: space.md }} /> : null}

      {member ? (
        <View style={{ marginTop: space.md }}>
          <View style={styles.toggle}>
            <View style={{ flex: 1, paddingRight: space.md }}>
              <Text style={styles.reqTitle}>Shown to other members</Text>
              <Text style={styles.small}>{c.status === 'active' ? 'Members of this community can find you.' : 'You stay a member, and nobody in this community can find you.'}</Text>
            </View>
            <Toggle value={c.status === 'active'} label="Shown to other members of this community" disabled={busy === 'shown'}
              onChange={(v) => run('shown', () => MatchmakingApi.setShown(c.key, v), v ? 'Shown in this community' : 'Hidden in this community')} />
          </View>
          {c.discovery === 'browse' && c.status === 'active' ? (
            <TextLink title="Find people in this community" size={13} onPress={() => navigation.navigate('Main', { screen: 'Connections', params: { tab: 'discover', community: c.key } })} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
          ) : null}
          <TextLink title="Leave this community" size={13} color={colors.muted} onPress={() => setConfirm('leave')} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
        </View>
      ) : null}

      {err ? <InfoNote tone="red" icon="alert-circle" text={err} style={{ marginTop: space.md }} /> : null}

      <ConfirmDialog visible={confirm === 'join'} title={`Join ${c.name}?`} confirmLabel="Join" busy={busy === 'join'}
        message={`${c.discovery === 'browse' ? 'Other members of this community will be able to find you in Discover.' : 'A relationship manager may suggest introductions to you; each opens only if you both accept.'} You can hide yourself in it or leave at any time.`}
        onCancel={() => setConfirm(null)} onConfirm={() => { setConfirm(null); run('join', () => MatchmakingApi.join(c.key), `You joined ${c.name}`); }} />
      <ConfirmDialog visible={confirm === 'leave'} title={`Leave ${c.name}?`} confirmLabel="Leave" destructive
        message="Nobody in this community can find you from now on. Your verification is kept, so you can join again while it is valid."
        onCancel={() => setConfirm(null)} onConfirm={() => { setConfirm(null); run('leave', () => MatchmakingApi.leave(c.key), `You left ${c.name}`); }} />
      <ConfirmDialog visible={confirm === 'withdraw'} title="Withdraw the application?" confirmLabel="Withdraw" destructive
        message="The documents you sent are deleted at once. You can apply again later."
        onCancel={() => setConfirm(null)} onConfirm={() => { setConfirm(null); run('withdraw', () => MatchmakingApi.withdrawApplication(c.applicationId!), 'Withdrawn, and the documents deleted'); }} />
    </Card>
  );
}

/** The member asks for an exact quote: billing country, number of months, and the extra services the plan offers. */
function AskQuote({ c, cat, onDone, onCancel }: { c: MmCommunity; cat: MmCatalogue; onDone: () => void; onCancel: () => void }) {
  const toast = useToast();
  const [country, setCountry] = useState('');
  const [months, setMonths] = useState('1');
  const [services, setServices] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const offered = c.membership.included ? [] : c.membership.services;
  const ask = async () => {
    setErr(null);
    if (!country) return setErr('Choose the country you would be billed in');
    setBusy(true);
    try {
      await MatchmakingApi.quote(c.key, { billingCountry: country, months: Number(months), services });
      toast.show('Your membership options are ready');
      onDone();
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <View style={{ marginTop: space.md }}>
      <Text style={[styles.small, { marginBottom: space.md }]}>The price depends only on what you choose here and on the tax of your billing country, never on who you are or what you verified. Asking charges nothing.</Text>
      <SelectField label="Billing country" required value={country} options={cat.countries.map((o) => ({ value: o.key, label: o.label }))} onChange={setCountry} />
      <SelectField label="Months to quote" value={months} options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: i === 0 ? '1 month' : `${i + 1} months` }))} onChange={setMonths}
        footnote="Billing is monthly; this only shows the total for the months you choose." />
      {offered.length ? (
        <>
          <Text style={styles.label}>Extra services (optional)</Text>
          {offered.map((s) => (
            <CheckRow key={s.key} label={`${s.label}, ${francs(s.monthlyMinor)}${s.unit === 'each' ? ' each' : ' a month'}`} description={s.text} checked={services.includes(s.key)}
              onPress={() => setServices((x) => (x.includes(s.key) ? x.filter((k) => k !== s.key) : [...x, s.key]))} />
          ))}
        </>
      ) : null}
      {err ? <InfoNote tone="red" icon="alert-circle" text={err} style={{ marginBottom: space.md }} /> : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button title="Show my price" size="sm" full={false} loading={busy} onPress={ask} />
        <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={onCancel} />
      </View>
    </View>
  );
}

/** An issued quote: every line, the tax, other currencies with their rate and date, the terms, accept or decline. */
function QuoteView({ q, paused, onChanged }: { q: MmQuote; paused: boolean; onChanged: () => void }) {
  const toast = useToast();
  const [read, setRead] = useState(false);
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const others = Object.entries(q.display).filter(([cur]) => cur !== 'CHF');
  const act = async (kind: 'accept' | 'decline') => {
    setErr(null);
    setBusy(kind);
    try {
      if (kind === 'accept') await MatchmakingApi.accept(q.id, { acceptTerms: true, termsVersion: q.termsVersion, totalMinor: q.totalMinor });
      else await MatchmakingApi.decline(q.id);
      toast.show(kind === 'accept' ? 'Accepted. Nothing is charged.' : 'Declined. Your ordinary membership is unchanged.');
      onChanged();
    } catch (e) { setErr(errorMessage(e)); onChanged(); } finally { setBusy(null); }
  };
  return (
    <View style={styles.quote}>
      <Text style={styles.label}>Your membership options</Text>
      {q.lines.map((l) => (
        <View key={l.label} style={styles.qline}>
          <Text style={[styles.body, { flex: 1 }]}>{l.label}{l.quantity > 1 ? ` × ${l.quantity}` : ''}</Text>
          <Text style={styles.body}>{l.monthly}</Text>
        </View>
      ))}
      <View style={styles.qline}>
        <Text style={[styles.body, { flex: 1 }]}>{q.tax.missing ? 'Tax' : `${q.tax.label} ${q.tax.ratePercent}%${q.tax.included ? ', included' : ''}`}</Text>
        <Text style={styles.body}>{q.tax.missing ? 'Not confirmed yet' : q.tax.amount}</Text>
      </View>
      <View style={[styles.qline, { borderBottomWidth: 0 }]}>
        <Text style={[styles.reqTitle, { flex: 1 }]}>Each month</Text>
        <Text style={styles.reqTitle}>{q.total}</Text>
      </View>
      {q.months > 1 ? <Text style={styles.small}>For {q.months} months: {q.termTotal}, billed monthly.</Text> : null}
      {others.length ? (
        <Text style={[styles.small, { marginTop: space.sm }]}>
          For information: {others.map(([cur, x]) => `${x.monthly} (${cur}, ${x.perChf} per franc${x.asOf ? ` on ${formatDate(x.asOf)}` : ''}${RATE_SOURCE[x.source] ? `, ${RATE_SOURCE[x.source]}` : ''})`).join('; ')}.
        </Text>
      ) : null}
      <Text style={[styles.small, { marginTop: space.sm }]}>Valid until {formatDate(q.validUntil)} · price version {q.planVersion} · {q.explanation}</Text>
      {!q.final ? (
        <InfoNote tone="amber" icon="information-circle-outline" style={{ marginTop: space.md }}
          text={q.tax.text || 'The tax for your billing country is not confirmed yet, so this quote is not final and cannot be accepted. Nothing is charged; ask again later.'} />
      ) : null}
      <Text style={[styles.label, { marginTop: space.md }]}>Terms</Text>
      {q.terms.map((t) => <Text key={t} style={styles.small}>· {t}</Text>)}
      <InfoNote icon="card-outline" text="Payments for these plans are not open. Accepting records your choice and charges nothing; you will be asked to confirm before anything is ever charged." style={{ marginTop: space.md }} />
      {q.final && !paused ? (
        <CheckRow checked={read} onPress={() => setRead((r) => !r)} style={{ marginTop: space.md }} label="I have read the price and the terms above." />
      ) : null}
      {err ? <InfoNote tone="red" icon="alert-circle" text={err} style={{ marginTop: space.md }} /> : null}
      <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md, flexWrap: 'wrap' }}>
        {q.final && !paused ? <Button title="Accept this quote" size="sm" full={false} disabled={!read} loading={busy === 'accept'} onPress={() => act('accept')} /> : null}
        <Button title="Decline" variant="outline" size="sm" full={false} loading={busy === 'decline'} onPress={() => act('decline')} />
      </View>
    </View>
  );
}

// ---------------- Introductions ----------------

function Introduction({ intro, navigation, onChanged, paused }: { intro: MmIntroduction; navigation: any; onChanged: () => void; paused: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const p = intro.person;
  const answer = async (accept: boolean) => {
    setErr(null);
    setBusy(accept ? 'yes' : 'no');
    try {
      const r = await MatchmakingApi.answerIntroduction(intro.id, accept);
      toast.show(!accept ? 'Closed. They are not told who said no.' : r.status === 'connected' ? 'You are now connected' : 'Accepted. Waiting for their answer.');
      onChanged();
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(null); }
  };
  return (
    <Card style={{ marginBottom: space.md }}>
      <Text style={styles.over}>{intro.community.name}</Text>
      <Pressable onPress={() => navigation.navigate('PersonProfile', { userId: p.id, name: p.name })} accessibilityRole="link" accessibilityLabel={`View ${p.name}'s profile`} style={styles.person}>
        {p.photoUrl ? <Image source={{ uri: p.photoUrl }} style={styles.photo} /> : <View style={[styles.photo, styles.noPhoto]}><Text style={styles.initial}>{p.name.slice(0, 1)}</Text></View>}
        <View style={{ flex: 1 }}>
          <Text style={styles.reqTitle}>{p.name}{p.age ? `, ${p.age}` : ''}</Text>
          <Text style={styles.small}>{[p.profession, p.location].filter(Boolean).join(' · ')}</Text>
        </View>
      </Pressable>
      {intro.note ? <Text style={[styles.body, { marginTop: space.sm }]}>“{intro.note}”</Text> : null}
      <Text style={[styles.small, { marginTop: space.sm }]}>{intro.text}</Text>
      <Text style={styles.small}>Open until {formatDate(intro.expiresAt)}.</Text>
      {err ? <InfoNote tone="red" icon="alert-circle" text={err} style={{ marginTop: space.md }} /> : null}
      {intro.status === 'open' && !intro.yourAnswer && !paused ? (
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
          <Button title="Accept" size="sm" full={false} loading={busy === 'yes'} onPress={() => answer(true)} />
          <Button title="No, thank you" variant="outline" size="sm" full={false} loading={busy === 'no'} onPress={() => answer(false)} />
        </View>
      ) : intro.yourAnswer === 'accepted' ? <Text style={[styles.status, { marginTop: space.sm }]}>You accepted. Waiting for their answer.</Text> : null}
    </Card>
  );
}

// ---------------- Who can find you ----------------

function Scope({ scope, hasCommunity, onChanged }: { scope: MmScope; hasCommunity: boolean; onChanged: () => void }) {
  const toast = useToast();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const choose = async (s: MmScope) => {
    if (s === scope) return;
    setErr(null);
    setBusy(true);
    try { await MatchmakingApi.setScope(s); toast.show('Saved'); onChanged(); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Card style={{ marginBottom: space.lg }}>
      <Text style={styles.h} accessibilityRole="header">Who can find you</Text>
      <Text style={[styles.small, { marginBottom: space.md }]}>Free for everyone, whatever your membership. Your other privacy settings still apply.</Text>
      {(Object.keys(SCOPE_TEXT) as MmScope[]).map((s) => (
        <RadioRow key={s} label={SCOPE_TEXT[s].label} description={SCOPE_TEXT[s].text} selected={scope === s} onPress={() => (busy ? undefined : choose(s))} />
      ))}
      {!hasCommunity && scope === 'everyone' ? <Text style={[styles.small, { marginTop: space.sm }]}>The other two need at least one community you are active in. To stop being shown for a while, use Hide profile temporarily in Settings, Preferences.</Text> : null}
      {err ? <InfoNote tone="red" icon="alert-circle" text={err} style={{ marginTop: space.md }} /> : null}
    </Card>
  );
}

// ---------------- Verifications ----------------

const APP_STATUS: Record<string, string> = { in_review: 'With a reviewer', needs_info: 'More information asked for', decided: 'Decided', withdrawn: 'Withdrawn', expired: 'Closed: nobody decided in time, documents deleted' };
const CRED_STATUS: Record<string, string> = { verified: 'Verified', expired: 'Expired', revoked: 'Withdrawn by a reviewer', rejected: 'Not verified', corrected: 'Corrected' };

function Verifications({ data, navigation, onChanged }: { data: MmOverview; navigation: any; onChanged: () => void }) {
  const toast = useToast();
  const [withdraw, setWithdraw] = useState<MmApplication | null>(null);
  const open = data.applications.filter((a) => ['in_review', 'needs_info'].includes(a.status));
  const creds = data.credentials;
  const label = (k: string) => data.options.dimensions.find((x) => x.key === k)?.label || k;
  return (
    <Card style={{ marginBottom: space.lg }}>
      <Text style={styles.h} accessibilityRole="header">Your verifications</Text>
      <Text style={[styles.small, { marginBottom: space.sm }]}>Only you and the reviewers see these. We keep what was verified, never the documents: they are deleted once a decision is made, and at the latest after {data.retentionDays} days.</Text>
      {!creds.length && !open.length ? <Text style={styles.body}>Nothing verified here yet.</Text> : null}
      {open.map((a) => (
        <View key={a.id} style={styles.line}>
          <View style={{ flex: 1 }}>
            <Text style={styles.reqTitle}>{a.dimensions.map(label).join(', ')}</Text>
            <Text style={styles.small}>{APP_STATUS[a.status] || a.status} · sent {formatDate(a.createdAt)} · {a.documents} {a.documents === 1 ? 'document' : 'documents'}</Text>
            {a.status === 'needs_info' && a.message ? <Text style={[styles.small, { color: colors.text }]}>Reviewer: {a.message}</Text> : null}
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            {a.status === 'needs_info' && !data.paused ? <TextLink title="Add information" size={13} onPress={() => navigation.navigate('MatchmakingApply', { applicationId: a.id })} /> : null}
            <TextLink title="Withdraw" size={13} color={colors.muted} onPress={() => setWithdraw(a)} />
          </View>
        </View>
      ))}
      {creds.map((c) => (
        <View key={c.id} style={styles.line}>
          <View style={{ flex: 1 }}>
            <Text style={styles.reqTitle}>{c.label}</Text>
            {c.summary ? <Text style={styles.small}>{c.summary}</Text> : null}
            <Text style={[styles.small, c.status === 'verified' && { color: colors.success }]}>
              {CRED_STATUS[c.status] || c.status}{c.status === 'verified' && c.expiresAt ? `, valid until ${formatDate(c.expiresAt)}` : ''}{c.reason ? `. ${c.reason}` : ''}
            </Text>
          </View>
          {c.renewable && !data.paused ? <TextLink title="Verify again" size={13} onPress={() => navigation.navigate('MatchmakingApply', { dimensions: c.dimension })} /> : null}
        </View>
      ))}
      {!data.paused ? <TextLink title="Verify something else" size={13} onPress={() => navigation.navigate('MatchmakingApply', {})} style={{ alignSelf: 'flex-start', marginTop: space.md }} /> : null}
      <ConfirmDialog visible={!!withdraw} title="Withdraw the application?" confirmLabel="Withdraw" destructive
        message="The documents you sent are deleted at once. You can apply again later."
        onCancel={() => setWithdraw(null)}
        onConfirm={async () => {
          const a = withdraw!;
          setWithdraw(null);
          try { await MatchmakingApi.withdrawApplication(a.id); toast.show('Withdrawn, and the documents deleted'); onChanged(); } catch (e) { toast.show(errorMessage(e), 'error'); }
        }} />
    </Card>
  );
}

// ---------------- Work and business ----------------

function Business({ data, onChanged }: { data: MmOverview; onChanged: () => void }) {
  const toast = useToast();
  const cat = data.options;
  const [open, setOpen] = useState(false);
  const [details, setDetails] = useState<Record<string, unknown>>(() => ({ ...data.business.details }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const b = data.business;
  const has = Object.keys(b.details || {}).length > 0;
  const save = async () => {
    setErr(null);
    setBusy(true);
    try {
      const clean = Object.fromEntries(Object.entries(details).filter(([, v]) => v !== undefined && v !== ''));
      await MatchmakingApi.saveBusiness(clean);
      toast.show('Saved');
      setOpen(false);
      onChanged();
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { await MatchmakingApi.removeBusiness(); setDetails({}); toast.show('Removed'); setOpen(false); onChanged(); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Card style={{ marginBottom: space.lg }}>
      <Text style={styles.h} accessibilityRole="header">Your work and business</Text>
      <Text style={[styles.small, { marginBottom: space.sm }]}>Optional. It helps us suggest communities that may fit. It is what you describe, not a verification, it never changes what you pay, and other members do not see it.</Text>
      {has && b.classification && !open ? (
        <>
          <Text style={styles.reqTitle}>{b.classification.label}</Text>
          {b.classification.reasons.map((r) => <Text key={r} style={styles.small}>{r}</Text>)}
          {b.suggestions.length ? (
            <>
              <Text style={[styles.label, { marginTop: space.md }]}>Communities that may fit</Text>
              {b.suggestions.map((s) => <Text key={s.key} style={styles.body}>{s.name}: {s.included ? 'included in your ordinary membership' : 'its own membership, quoted before you decide'}</Text>)}
            </>
          ) : null}
          <Text style={[styles.small, { marginTop: space.sm }]}>{b.text}</Text>
        </>
      ) : null}
      {open ? (
        <View style={{ marginTop: space.sm }}>
          {cat.businessFields.map((f) => (
            <FieldInput key={f.field} f={f} cat={cat} value={details[f.field]} onChange={(v) => setDetails((x) => ({ ...x, [f.field]: v }))} />
          ))}
          {err ? <InfoNote tone="red" icon="alert-circle" text={err} style={{ marginBottom: space.md }} /> : null}
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <Button title="Save" size="sm" full={false} loading={busy} onPress={save} />
            <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => { setDetails({ ...b.details }); setOpen(false); }} />
            {has ? <Button title="Remove what I described" variant="dangerOutline" size="sm" full={false} onPress={remove} /> : null}
          </View>
        </View>
      ) : (
        <TextLink title={has ? 'Change what you described' : 'Describe your work or business'} size={13} onPress={() => setOpen(true)} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
      )}
    </Card>
  );
}

// ---------------- Rhythm ----------------

function Rhythm({ data, onChanged }: { data: MmOverview; onChanged: () => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [r, setR] = useState<Record<string, string>>(() => ({ ...data.rhythm }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const answered = data.options.rhythm.filter((f) => data.rhythm[f.key]);
  const save = async () => {
    setErr(null);
    setBusy(true);
    try { await MatchmakingApi.saveRhythm(r); toast.show('Saved'); setOpen(false); onChanged(); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Card style={{ marginBottom: space.lg }}>
      <Text style={styles.h} accessibilityRole="header">How your life runs</Text>
      <Text style={[styles.small, { marginBottom: space.sm }]}>Optional. Where you and someone else gave the same answer, a short reason such as “You both travel for work often” can appear in community discovery and to a relationship manager. It never filters anyone out and is never a score.</Text>
      {!open ? (
        <>
          {answered.map((f) => <Text key={f.key} style={styles.body}>{f.label}: {f.options.find((o) => o.key === data.rhythm[f.key])?.label}</Text>)}
          <TextLink title={answered.length ? 'Change your answers' : 'Answer a few questions'} size={13} onPress={() => setOpen(true)} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
        </>
      ) : (
        <View style={{ marginTop: space.sm }}>
          {data.options.rhythm.map((f) => (
            <SelectField key={f.key} label={f.label} optional value={r[f.key] || ''} options={[{ value: '', label: 'No answer' }, ...f.options.map((o) => ({ value: o.key, label: o.label }))]}
              onChange={(v) => setR((x) => ({ ...x, [f.key]: v }))} />
          ))}
          {err ? <InfoNote tone="red" icon="alert-circle" text={err} style={{ marginBottom: space.md }} /> : null}
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button title="Save" size="sm" full={false} loading={busy} onPress={save} />
            <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => { setR({ ...data.rhythm }); setOpen(false); }} />
          </View>
        </View>
      )}
    </Card>
  );
}

// ---------------- Private requests ----------------

function PrivateRequests({ data, onChanged }: { data: MmOverview; onChanged: () => void }) {
  const toast = useToast();
  const [kind, setKind] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const open = data.privateRequests.find((r) => r.status === 'open');
  const send = async () => {
    setErr(null);
    if (!kind) return setErr('Choose what your request is about');
    if (message.trim().length < 20) return setErr('Tell us in at least 20 characters what you are looking for');
    setBusy(true);
    try { await MatchmakingApi.privateRequest(kind, message.trim()); setMessage(''); setKind(''); toast.show('Sent privately to the team'); onChanged(); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Card style={{ marginBottom: space.lg }}>
      <Text style={styles.h} accessibilityRole="header">A private request</Text>
      <Text style={[styles.small, { marginBottom: space.md }]}>Some communities are confidential and by invitation, for example for business families or people known to the public. Write to the team privately; a person reads each request, and nothing about you is shared without your agreement. Don’t include passwords or document numbers.</Text>
      {data.privateRequests.map((r) => (
        <View key={r.id} style={styles.line}>
          <View style={{ flex: 1 }}>
            <Text style={styles.reqTitle}>{r.kindLabel || r.kind} · {formatDate(r.createdAt)}</Text>
            <Text style={styles.small} numberOfLines={3}>{r.message}</Text>
            {r.reply ? <Text style={[styles.small, { color: colors.text, marginTop: 4 }]}>The team: {r.reply}</Text> : <Text style={styles.small}>With the team.</Text>}
          </View>
          {r.status === 'open' ? (
            <TextLink title="Withdraw" size={13} color={colors.muted} onPress={async () => { try { await MatchmakingApi.withdrawPrivateRequest(r.id); toast.show('Withdrawn'); onChanged(); } catch (e) { toast.show(errorMessage(e), 'error'); } }} />
          ) : null}
        </View>
      ))}
      {!open && !data.paused ? (
        <View style={{ marginTop: data.privateRequests.length ? space.md : 0 }}>
          <SelectField label="About" value={kind} options={data.privateRequestKinds.map((k) => ({ value: k.key, label: k.label }))} onChange={setKind} />
          <TextField label="Your request" value={message} onChangeText={setMessage} multiline numberOfLines={4} maxLength={1500} />
          {err ? <InfoNote tone="red" icon="alert-circle" text={err} style={{ marginBottom: space.md }} /> : null}
          <Button title="Send privately" size="sm" full={false} loading={busy} onPress={send} />
        </View>
      ) : null}
    </Card>
  );
}

// ---------------- Decisions ----------------

function Decisions({ items, onChanged }: { items: MmDecision[]; onChanged: () => void }) {
  const toast = useToast();
  const [appealing, setAppealing] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!items.length) return null;
  const send = async (id: string) => {
    setErr(null);
    if (message.trim().length < 10) return setErr('Tell us in at least 10 characters why it should be looked at again');
    setBusy(true);
    try { await MatchmakingApi.appeal(id, message.trim()); setAppealing(null); setMessage(''); toast.show('Sent. A person will look at it again.'); onChanged(); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Card style={{ marginBottom: space.lg }}>
      <Text style={styles.h} accessibilityRole="header">Decisions about you</Text>
      <Text style={[styles.small, { marginBottom: space.sm }]}>Every decision says why it was made. You can ask a person to look at a verification or community decision again, once, within the time shown.</Text>
      {items.map((x, n) => (
        <View key={x.id} style={[styles.line, n === items.length - 1 && { borderBottomWidth: 0 }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.reqTitle}>{DECISION_KIND[x.kind] || x.kind} · {formatDate(x.at)}</Text>
            <Text style={styles.small}>{x.explanation}</Text>
            {x.appeal ? (
              <Text style={[styles.small, { color: colors.text, marginTop: 4 }]}>
                {x.appeal.status === 'pending' ? 'You asked for it to be looked at again. A person will answer.' : `Looked at again: ${x.appeal.status === 'changed' ? 'the decision was changed' : 'the decision stands'}.${x.appeal.reply ? ` ${x.appeal.reply}` : ''}`}
              </Text>
            ) : null}
            {appealing === x.id ? (
              <View style={{ marginTop: space.sm }}>
                <TextField label="Why should it be looked at again?" value={message} onChangeText={setMessage} multiline numberOfLines={3} maxLength={1000} />
                {err ? <InfoNote tone="red" icon="alert-circle" text={err} style={{ marginBottom: space.md }} /> : null}
                <View style={{ flexDirection: 'row', gap: space.sm }}>
                  <Button title="Send" size="sm" full={false} loading={busy} onPress={() => send(x.id)} />
                  <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => { setAppealing(null); setErr(null); }} />
                </View>
              </View>
            ) : x.canAppeal && !x.appeal ? (
              <TextLink title="Ask for this to be looked at again" size={13} onPress={() => { setAppealing(x.id); setMessage(''); setErr(null); }} style={{ alignSelf: 'flex-start', marginTop: 4 }} />
            ) : null}
          </View>
        </View>
      ))}
    </Card>
  );
}

// ---------------- Fields ----------------

export function FieldInput({ f, cat, value, onChange }: { f: MmField; cat: MmCatalogue; value: unknown; onChange: (v: unknown) => void }) {
  if (f.type === 'bool') return <CheckRow label={f.label} checked={value === true} onPress={() => onChange(value === true ? undefined : true)} style={{ marginBottom: space.md }} />;
  if (f.type === 'choice' || f.type === 'band') {
    return <SelectField label={f.label} optional value={typeof value === 'string' ? value : ''} options={[{ value: '', label: 'No answer' }, ...optionsFor(cat, f.field)]} onChange={(v) => onChange(v || undefined)} />;
  }
  if (f.type === 'year') {
    return <TextField label={f.label} optional value={value === undefined || value === null ? '' : String(value)} keyboardType="number-pad" placeholder="2015"
      onChangeText={(t) => { const y = t.replace(/\D/g, '').slice(0, 4); onChange(y ? Number(y) : undefined); }} />;
  }
  if (f.type === 'date') return <TextField label={f.label} optional value={typeof value === 'string' ? value : ''} placeholder="YYYY-MM-DD" autoCapitalize="none" onChangeText={(t) => onChange(t.trim() || undefined)} />;
  return <TextField label={f.label} optional value={typeof value === 'string' ? value : ''} maxLength={f.field === 'references' ? 600 : 160} multiline={f.field === 'references'} onChangeText={(t) => onChange(t || undefined)} />;
}

// ---------------- Apply ----------------

/**
 * Settings > Personalised matchmaking > Verify: the details a community asks for, the documents that
 * show them, and the member's consent. With `applicationId`: the information a reviewer asked for.
 */
export function MatchmakingApply({ route, navigation }: any) {
  const { data, error, loading, reload } = useLoad(() => MatchmakingApi.get(), [], { onFocus: false });
  const page = (children: React.ReactNode, title = 'Verify your professional profile') => (
    <SettingsPage active="matchmaking" title={title} subtitle="A person on our team reviews what you send. Nothing is approved automatically.">{children}</SettingsPage>
  );
  if (loading && !data) return page(<Loading />);
  if (error && !data) return page(<ErrorState message={error} onRetry={reload} />);
  if (!data) return page(null);
  const appId: string | undefined = route.params?.applicationId;
  const app = appId ? data.applications.find((a) => a.id === appId) : undefined;
  if (appId && !app) return page(<ErrorState title="This application is closed" message="It was decided or withdrawn." onRetry={() => navigation.goBack()} action="Back" />);
  return page(<ApplyForm data={data} app={app} communityKey={route.params?.communityKey} preset={String(route.params?.dimensions || '')} navigation={navigation} />, app ? 'Add information' : undefined);
}

function ApplyForm({ data, app, communityKey, preset, navigation }: { data: MmOverview; app?: MmApplication; communityKey?: string; preset: string; navigation: any }) {
  const toast = useToast();
  const cat = data.options;
  const community = data.communities.find((c) => c.key === (app?.communityKey || communityKey));
  const inReview = new Set(data.applications.filter((a) => ['in_review', 'needs_info'].includes(a.status)).flatMap((a) => a.dimensions));
  // Identity is verified in Settings > Verification, the same check everywhere on Sambandh.
  const choosable = cat.dimensions.filter((d) => d.key !== 'identity' && (app ? app.dimensions.includes(d.key) : !inReview.has(d.key)));
  const initial = app ? app.dimensions : preset.split(',').filter((k) => choosable.some((d) => d.key === k));
  const [dims, setDims] = useState<string[]>(initial);
  const [claims, setClaims] = useState<Record<string, Record<string, unknown>>>(() => (app ? { ...app.claims } : {}));
  const [docs, setDocs] = useState<MmEvidence[]>([]);
  const [docType, setDocType] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const evidenceTypes = useMemo(() => [...new Set(cat.dimensions.filter((d) => dims.includes(d.key)).flatMap((d) => d.evidence))], [dims, cat]);
  const identityMissing = community?.requirements.some((r) => r.dimension === 'identity' && !r.verified);

  const addPhoto = async () => {
    setErr(null);
    if (!docType) return setErr('Choose which document this is first');
    try {
      const image = await pickImage({ square: false, maxSize: 1600 });
      if (image) { setDocs((x) => [...x, { docType, image }].slice(0, 6)); setDocType(''); }
    } catch (e) { setErr(errorMessage(e)); }
  };
  const submit = async () => {
    setErr(null);
    if (!app && !dims.length) return setErr('Choose what you would like verified');
    if (!docs.length && !app) return setErr('Add at least one document');
    if (!consent) return setErr('Please confirm that our team may review these documents');
    const clean = Object.fromEntries(dims.map((k) => [k, Object.fromEntries(Object.entries(claims[k] || {}).filter(([, v]) => v !== undefined && v !== ''))]));
    setBusy(true);
    try {
      if (app) await MatchmakingApi.addInformation(app.id, { claims: clean, evidence: docs });
      else await MatchmakingApi.apply({ communityKey: community?.key || null, dimensions: dims, claims: clean, evidence: docs, consent: true });
      toast.show('Sent to a reviewer');
      navigation.navigate('Matchmaking');
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <>
      {community ? <Text style={[styles.body, { marginBottom: space.md }]}>For {community.name}.</Text> : null}
      {app?.message ? <InfoNote icon="chatbox-ellipses-outline" title="The reviewer asked" text={app.message} style={{ marginBottom: space.lg }} /> : null}
      {identityMissing ? (
        <InfoNote tone="amber" icon="person-circle-outline" style={{ marginBottom: space.lg }} text="This community also asks for your identity. Verify it in Settings, Verification: it is the same check as everywhere on Sambandh.">
          <TextLink title="Go to Verification" size={13} onPress={() => navigation.navigate('Verification')} style={{ alignSelf: 'flex-start', marginTop: 6 }} />
        </InfoNote>
      ) : null}

      {!app ? (
        <Card style={{ marginBottom: space.lg }}>
          <Text style={styles.h} accessibilityRole="header">What you would like verified</Text>
          {!choosable.length ? <Text style={styles.body}>Everything you could verify here is already with a reviewer.</Text> : null}
          {choosable.map((d) => (
            <CheckRow key={d.key} label={d.label} description={d.text} checked={dims.includes(d.key)} onPress={() => setDims((x) => (x.includes(d.key) ? x.filter((k) => k !== d.key) : [...x, d.key]))} />
          ))}
        </Card>
      ) : null}

      {cat.dimensions.filter((d) => dims.includes(d.key) && d.claim.length).map((d) => (
        <Card key={d.key} style={{ marginBottom: space.lg }}>
          <Text style={styles.h} accessibilityRole="header">{d.label}</Text>
          <Text style={[styles.small, { marginBottom: space.md }]}>Optional: what the documents show, so the reviewer knows what to look for. The reviewer records only what the documents confirm.</Text>
          {d.claim.map((f) => (
            <FieldInput key={f.field} f={f} cat={cat} value={claims[d.key]?.[f.field]} onChange={(v) => setClaims((c) => ({ ...c, [d.key]: { ...(c[d.key] || {}), [f.field]: v } }))} />
          ))}
        </Card>
      ))}

      <Card style={{ marginBottom: space.lg }}>
        <Text style={styles.h} accessibilityRole="header">Documents</Text>
        <Text style={[styles.small, { marginBottom: space.md }]}>Up to 6 photos (JPG, PNG or WebP). You may cover numbers the reviewer does not need, such as bank account numbers. Financial documents are used only to confirm a band; we never keep the amounts.</Text>
        {evidenceTypes.length ? (
          <SelectField label="Which document" value={docType} options={evidenceTypes.map((t) => ({ value: t, label: t }))} onChange={setDocType} />
        ) : <Text style={[styles.small, { marginBottom: space.md }]}>Choose what you would like verified to see which documents it accepts.</Text>}
        {docs.map((x, i) => (
          <View key={`${x.docType}-${i}`} style={styles.doc}>
            <Image source={{ uri: x.image }} style={styles.thumb} resizeMode="cover" />
            <Text style={[styles.body, { flex: 1 }]}>{x.docType}</Text>
            <TextLink title="Remove" size={13} color={colors.muted} onPress={() => setDocs((d) => d.filter((_, n) => n !== i))} />
          </View>
        ))}
        {docs.length < 6 && evidenceTypes.length ? <Button title="Add a photo" variant="outline" size="sm" full={false} onPress={addPhoto} style={{ alignSelf: 'flex-start' }} /> : null}
      </Card>

      <CheckRow checked={consent} onPress={() => setConsent((c) => !c)}
        label="I agree that the Sambandh team may review these documents to verify these details."
        description={`A person on our team reviews them. The photos are deleted as soon as a decision is made, and at the latest after ${data.retentionDays} days. You can withdraw at any time, which deletes them at once.`} />
      {err ? <InfoNote tone="red" icon="alert-circle" text={err} style={{ marginTop: space.md }} /> : null}
      <Button title={app ? 'Send to the reviewer' : 'Send for review'} onPress={submit} loading={busy} disabled={!consent} style={{ marginTop: space.lg }} />
      <Text style={[styles.small, { marginTop: space.md }]}>{data.ordinary}</Text>
    </>
  );
}

const styles = StyleSheet.create({
  over: { fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 0.8, color: colors.muted, textTransform: 'uppercase', marginBottom: 4 },
  section: { fontFamily: fonts.semibold, fontSize: 13, letterSpacing: 0.6, color: colors.muted, textTransform: 'uppercase', marginBottom: space.sm },
  h: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text, marginBottom: 8 },
  status: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.textSoft },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  label: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text, marginBottom: 6 },
  rule: { borderBottomWidth: 1, borderBottomColor: colors.border },
  req: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 6 },
  reqTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  action: { marginTop: space.md, alignSelf: 'flex-start' },
  toggle: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  quote: { marginTop: space.md, padding: space.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: '#fff' },
  qline: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: 4 },
  photo: { width: 52, height: 52, borderRadius: 26 },
  noPhoto: { backgroundColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: fonts.semibold, fontSize: 18, color: colors.text },
  doc: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  thumb: { width: 56, height: 40, borderRadius: 6, backgroundColor: colors.border },
});
