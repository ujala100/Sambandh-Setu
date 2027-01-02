import React, { useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '../../api';
import { CentrePerson, ConcernKind, ConcernReceipt, ConcernSubmit, MyConcern, SafetyCentreApi, SafetyCentreHome, SafetyNotice } from '../../api/activity';
import { useLoad } from '../../hooks/useAsync';
import { colors, fonts, radius, space } from '../../theme';
import { Button, Card, CheckRow, ConfirmDialog, EmptyState, ErrorState, Group, InfoNote, ListRow, Loading, RadioRow, Row, StepBar, TextField, useToast } from '../../ui';
import { pickImage } from '../../utils/image';
import { SettingsPage } from './SettingsHome';

/**
 * Settings > Privacy > Report & Safety > Safety Centre (backend services/activity/concerns.js): ask for
 * support, report specific behaviour, block, or more than one, about a current or past connection, also after
 * unmatching. Nothing here contacts the other person or tells them. Urgent help is shown on every step.
 * Open to every account, with or without a membership.
 */

const newKey = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function when(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(Date.parse(iso) + 330 * 60000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} IST`;
}
const FALLBACK_URGENT = [
  { label: 'Emergency (police, fire, ambulance)', number: '112' },
  { label: 'Tele-MANAS mental health support', number: '14416' },
  { label: "Women's helpline", number: '181' },
];

function UrgentHelp({ items, strong }: { items: { label: string; number: string }[]; strong?: boolean }) {
  return (
    <InfoNote tone={strong ? 'red' : 'amber'} icon="call-outline" title={strong ? 'If someone is in danger now, call 112 first' : 'Need urgent help?'}
      text="Sambandh's team cannot send help to you. These services can, at any hour.">
      {/* A plain list of numbers: each line wraps on a narrow phone instead of running out of the box. */}
      <View style={{ marginTop: 6 }}>
        {items.map((u, i) => (
          <Pressable key={u.number} onPress={() => Linking.openURL(`tel:${u.number}`).catch(() => {})} accessibilityRole="link" accessibilityLabel={`Call ${u.label}, ${u.number}`}
            style={({ hovered }: any) => [styles.helpline, i > 0 && styles.helplineRule, hovered && { opacity: 0.75 }]}>
            <Text style={styles.helplineNumber}>{u.number}</Text>
            <Text style={styles.helplineLabel}>{u.label}</Text>
          </Pressable>
        ))}
      </View>
    </InfoNote>
  );
}

export function SafetyCentre({ route, navigation }: any) {
  const home = useLoad(() => SafetyCentreApi.home());
  const [view, setView] = useState<'home' | 'new' | 'concern'>(route.params?.userId ? 'new' : 'home');
  const [receipt, setReceipt] = useState<string | null>(null);
  const urgent = home.data?.urgent || FALLBACK_URGENT;
  const off = home.errorCode === 'FEATURE_OFF';
  if (view === 'new' && home.data) {
    return <NewConcern home={home.data} preset={route.params?.userId ? { userId: route.params.userId, name: route.params.name || 'this person' } : null}
      onDone={() => { home.reload(); setView('home'); navigation.setParams({ userId: undefined, name: undefined }); }}
      onCancel={() => { setView('home'); navigation.setParams({ userId: undefined, name: undefined }); }} />;
  }
  if (view === 'concern' && receipt && home.data) {
    return <ConcernView receipt={receipt} home={home.data} onBack={() => { home.reload(); setView('home'); }} />;
  }
  return (
    <SettingsPage active="privacy" title="Safety Centre" subtitle="Tell us what happened, ask for support, or both." scrollResetKey="home">
      <View style={{ gap: space.lg }}>
        <UrgentHelp items={urgent} />
        {home.loading && !home.data ? <Loading /> : off ? (
          <Card>
            <Text style={styles.h}>The Safety Centre is not open yet</Text>
            <Text style={styles.body}>You can still report someone, report a message or block someone from Report & Safety. The team reads every report there.</Text>
            <Button title="Go to Report & Safety" variant="outline" full={false} style={{ marginTop: space.md }} onPress={() => navigation.navigate('ReportSafety')} />
          </Card>
        ) : home.error && !home.data ? <ErrorState message={home.error} onRetry={home.reload} /> : home.data ? (
          <>
            <Card>
              <Text style={styles.body}>{home.data.copy.opening}</Text>
              <Button title="Tell us what happened" icon="chatbox-ellipses-outline" style={{ marginTop: space.md }} onPress={() => setView('new')} />
              <Text style={[styles.small, { marginTop: space.md }]}>{home.data.copy.privacy}</Text>
            </Card>
            {home.data.notices.length ? (
              <Group label="Private updates from our safety team">
                {home.data.notices.map((n, i) => <NoticeCard key={n.id} n={n} first={i === 0} onChanged={home.reload} navigation={navigation} onTell={() => setView('new')} />)}
              </Group>
            ) : null}
            <Group label="What you've sent">
              {!home.data.concerns.length ? <View style={{ padding: space.lg }}><EmptyState icon="shield-outline" title="Nothing yet" text="Reports and requests for support you send here are listed with their status." /></View> : (
                home.data.concerns.map((c, i) => (
                  <ListRow key={c.receipt} icon={c.status === 'more_info' ? 'alert-circle-outline' : 'document-text-outline'} tint={c.status === 'more_info' ? 'orange' : 'slate'}
                    title={c.kindLabel} subtitle={`${c.statusLabel} · ${when(c.createdAt)} · ${c.receipt}`} onPress={() => { setReceipt(c.receipt); setView('concern'); }} last={i === home.data!.concerns.length - 1} />
                ))
              )}
            </Group>
          </>
        ) : null}
      </View>
    </SettingsPage>
  );
}

// One notice inside the group's box: no card of its own, so the borders do not double up.
function NoticeCard({ n, first, onChanged, navigation, onTell }: { n: SafetyNotice; first: boolean; onChanged: () => void; navigation: any; onTell: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const run = async (fn: () => Promise<any>, done: string) => {
    setBusy(true);
    try { await fn(); toast.show(done); setConfirm(false); onChanged(); } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  return (
    <View style={[{ padding: space.lg }, !first && { borderTopWidth: 1, borderTopColor: colors.border }]}>
      <Text style={styles.h}>{n.title}</Text>
      <Text style={styles.body}>{n.text}</Text>
      <Text style={[styles.small, { marginTop: 6 }]}>{when(n.at)}{n.corrected ? ' · corrected' : ''}</Text>
      <Row wrap style={{ marginTop: space.sm }}>
        {n.actions.includes('review') && n.chatId ? <Button title="Review the conversation" variant="outline" size="sm" full={false} onPress={() => navigation.navigate('ChatThread', { chatId: n.chatId })} /> : null}
        {n.actions.includes('report') || n.actions.includes('support') ? <Button title="Tell us what happened" variant="outline" size="sm" full={false} onPress={onTell} /> : null}
        {n.actions.includes('block') ? <Button title="Block this person" variant="dangerOutline" size="sm" full={false} onPress={() => setConfirm(true)} /> : null}
        {n.actions.includes('support') ? <Button title="Contact our team" variant="ghost" size="sm" full={false} onPress={() => navigation.navigate('ContactSupport')} /> : null}
        {n.actions.includes('dismiss') ? <Button title="Dismiss" variant="ghost" size="sm" full={false} loading={busy} onPress={() => run(() => SafetyCentreApi.dismissNotice(n.id), 'Dismissed')} /> : null}
      </Row>
      <ConfirmDialog visible={confirm} destructive title="Block this person?" message="They will not be able to contact you or see your profile. They are not told why." confirmLabel="Block" busy={busy}
        onCancel={() => setConfirm(false)} onConfirm={() => run(() => SafetyCentreApi.blockFromNotice(n.id), 'Blocked')} />
    </View>
  );
}

// ---------------- Telling us what happened ----------------

type Incident = { when: string; what: string; dontRemember: boolean };

function NewConcern({ home, preset, onDone, onCancel }: { home: SafetyCentreHome; preset: { userId: string; name: string } | null; onDone: () => void; onCancel: () => void }) {
  const [key] = useState(newKey);
  const [step, setStep] = useState(0);
  const [wants, setWants] = useState({ support: false, report: false, block: false });
  const [kind, setKind] = useState<ConcernKind | null>(null);
  const [person, setPerson] = useState<CentrePerson | null>(null);
  const [describe, setDescribe] = useState(false);
  const [hint, setHint] = useState({ name: '', when: '', reference: '' });
  const [answer, setAnswer] = useState('');
  const [details, setDetails] = useState('');
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [messageIds, setMessageIds] = useState<string[]>([]);
  const [images, setImages] = useState<string[]>([]);
  const [contact, setContact] = useState<'in_app' | 'email'>('in_app');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<ConcernReceipt | null>(null);
  const toast = useToast();
  const people = useLoad(() => (preset ? Promise.resolve({ items: [] as CentrePerson[] }) : SafetyCentreApi.people()), [], { onFocus: false });
  const chosenName = preset ? preset.name : person ? person.name : describe ? (hint.name || 'Someone not in the list') : '';
  const canMessages = !preset && !!person?.canSelectMessages;
  const supportOnlyKind = !!kind?.supportOnly;
  const steps = 5;

  const next = () => {
    setError(null);
    if (step === 0 && !wants.support && !wants.report && !wants.block) return setError('Choose at least one.');
    if (step === 1 && !kind) return setError('Choose what happened, or "Something else or I am unsure".');
    if (step === 2) {
      if (!preset && !person && !describe) return setError('Choose the person, or describe them.');
      if (wants.block && !preset && !person) return setError('Blocking needs a person from your list. You can still report or ask for support.');
    }
    setStep((x) => x + 1);
  };
  const back = () => { setError(null); if (step === 0) onCancel(); else setStep((x) => x - 1); };
  const addImage = async () => {
    try { const d = await pickImage({ square: false, maxSize: 1280 }); if (d) setImages((x) => [...x, d].slice(0, 3)); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  const submit = async () => {
    setBusy(true); setError(null);
    const body: ConcernSubmit = {
      idempotencyKey: key, ...wants, kind: kind!.key,
      ...(preset ? { userId: preset.userId } : person ? { ref: person.ref } : { hint }),
      answer: answer.trim() || undefined, details: details.trim() || undefined,
      incidents: incidents.filter((i) => i.what.trim() || i.when.trim() || i.dontRemember).map((i) => ({ when: i.when.trim(), what: i.what.trim(), dontRemember: i.dontRemember })),
      messageIds: messageIds.length ? messageIds : undefined, images: images.length ? images : undefined, safeContact: contact,
    };
    try { setDone(await SafetyCentreApi.submit(body)); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  if (done) {
    return (
      <SettingsPage active="privacy" title={done.choices.report ? 'Report received' : 'Request received'} subtitle={`Receipt ${done.receipt}`} onBack={onDone} scrollResetKey="receipt">
        <View style={{ gap: space.lg }}>
          {done.urgent ? <UrgentHelp items={home.urgent} strong /> : null}
          <Card>
            <Text style={styles.body}>{done.message}</Text>
            {done.blocked ? <Text style={[styles.body, { marginTop: space.md }]}>{chosenName} is blocked. They are not told why.</Text> : null}
            <Text style={[styles.small, { marginTop: space.md }]}>Status: {done.statusLabel}. Keep the receipt number if you want to mention this to our team.</Text>
            <Button title="Back to the Safety Centre" style={{ marginTop: space.lg }} onPress={onDone} />
          </Card>
        </View>
      </SettingsPage>
    );
  }

  const titles = ['What would you like to do?', 'What happened?', 'Who is it about?', 'Tell us more', 'Check and send'];
  const footer = (
    <View style={{ gap: 8 }}>
      {error ? <InfoNote tone="red" icon="alert-circle" text={error} /> : null}
      {step < steps - 1 ? <Button title="Continue" onPress={next} /> : <Button title={wants.report && !supportOnlyKind ? 'Send report' : 'Send'} onPress={submit} loading={busy} />}
    </View>
  );
  return (
    <SettingsPage active="privacy" title={titles[step]} subtitle="Safety Centre" onBack={back} footer={footer} scrollResetKey={`step-${step}`}>
      <View style={{ gap: space.lg }}>
        <StepBar step={step + 1} total={steps} />
        {step === 0 ? (
          <>
            <Text style={styles.body}>{home.copy.opening}</Text>
            <View style={{ gap: 8 }}>
              <CheckRow label="Ask for support" description="Only our team sees it. Nobody else is told, and it is not a report about anyone." checked={wants.support} onPress={() => setWants((w) => ({ ...w, support: !w.support }))} />
              <CheckRow label="Report specific behaviour" description="Our team reviews what happened under the Community Guidelines. The person is not told who reported." checked={wants.report} onPress={() => setWants((w) => ({ ...w, report: !w.report }))} />
              <CheckRow label="Block this person" description="They can no longer contact you or see your profile." checked={wants.block} onPress={() => setWants((w) => ({ ...w, block: !w.block }))} />
            </View>
            <UrgentHelp items={home.urgent} />
          </>
        ) : null}
        {step === 1 ? (
          <>
            <View style={{ gap: 8 }}>
              {home.kinds.map((k) => <RadioRow key={k.key} label={k.label} selected={kind?.key === k.key} onPress={() => setKind(k)} />)}
            </View>
            {kind?.urgent ? <UrgentHelp items={home.urgent} strong /> : <UrgentHelp items={home.urgent} />}
            {kind?.supportOnly && wants.report ? <InfoNote icon="information-circle-outline" text="A relationship ending is not a breach of our guidelines, so this goes to our team as a request for support. If something else happened, choose that instead, or add it in the next steps." /> : null}
          </>
        ) : null}
        {step === 2 ? (
          preset ? (
            <Card><Text style={styles.body}>About {preset.name}.</Text><Text style={[styles.small, { marginTop: 6 }]}>They are not told about this.</Text></Card>
          ) : (
            <>
              {people.loading && !people.data ? <Loading /> : people.error && !people.data ? <ErrorState message={people.error} onRetry={people.reload} /> : (
                <Card padded={false}>
                  {!people.data?.items.length ? <View style={{ padding: space.lg }}><Text style={styles.body}>Nobody is in your connections, interests or blocked list yet.</Text></View> : people.data.items.map((p, i) => (
                    <ListRow key={p.ref} title={p.name} subtitle={[p.link, p.when].filter(Boolean).join(' · ')} selected={person?.ref === p.ref}
                      onPress={() => { setPerson(p); setDescribe(false); setMessageIds([]); }} last={i === people.data!.items.length - 1} />
                  ))}
                </Card>
              )}
              <CheckRow label="They're not in my list" description="For example, the account is gone, or it happened somewhere else. Describe them and our team will check." checked={describe} onPress={() => { setDescribe((x) => !x); setPerson(null); setMessageIds([]); }} />
              {describe ? (
                <Card>
                  <TextField label="The name they used" optional value={hint.name} onChangeText={(v) => setHint((h) => ({ ...h, name: v.slice(0, 60) }))} />
                  <TextField label="Roughly when" optional value={hint.when} onChangeText={(v) => setHint((h) => ({ ...h, when: v.slice(0, 40) }))} placeholder="For example: November 2026" />
                  <TextField label="Anything that identifies them" optional value={hint.reference} onChangeText={(v) => setHint((h) => ({ ...h, reference: v.slice(0, 60) }))} placeholder="A Pen name, a city, a profession" />
                </Card>
              ) : null}
            </>
          )
        ) : null}
        {step === 3 && kind ? (
          <>
            <TextField label={kind.ask} optional value={answer} onChangeText={(v) => setAnswer(v.slice(0, 1000))} multiline counter={1000} helper="Any language is fine, in your own words." />
            <Text style={styles.h}>When it happened</Text>
            {incidents.map((it, i) => (
              <Card key={i}>
                <TextField label="When" optional value={it.when} onChangeText={(v) => setIncidents((x) => x.map((y, j) => (j === i ? { ...y, when: v.slice(0, 40) } : y)))} placeholder="For example: 28 Dec, evening" />
                <CheckRow label="I don't remember when" checked={it.dontRemember} onPress={() => setIncidents((x) => x.map((y, j) => (j === i ? { ...y, dontRemember: !y.dontRemember } : y)))} />
                <TextField label="What happened" value={it.what} onChangeText={(v) => setIncidents((x) => x.map((y, j) => (j === i ? { ...y, what: v.slice(0, 1000) } : y)))} multiline counter={1000} />
                <Button title="Remove" variant="ghost" size="sm" full={false} onPress={() => setIncidents((x) => x.filter((_, j) => j !== i))} />
              </Card>
            ))}
            {incidents.length < 10 ? <Button title={incidents.length ? 'Add another time' : 'Add a time it happened'} variant="outline" size="sm" full={false} icon="add" onPress={() => setIncidents((x) => [...x, { when: '', what: '', dontRemember: false }])} /> : null}
            <TextField label="Anything else" optional value={details} onChangeText={(v) => setDetails(v.slice(0, 4000))} multiline counter={4000} />
            {canMessages && person ? <MessagePicker person={person} chosen={messageIds} onChange={setMessageIds} /> : (
              <Text style={styles.small}>{preset ? 'To include particular messages, report them from the chat with the flag under each message.' : 'Messages can be chosen only while the chat is open to you. You can describe what happened instead.'}</Text>
            )}
            <Text style={styles.h}>Screenshots</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {images.map((src, i) => (
                <Pressable key={i} onPress={() => setImages((x) => x.filter((_, j) => j !== i))} accessibilityRole="button" accessibilityLabel={`Remove screenshot ${i + 1}`}>
                  <Image source={{ uri: src }} style={styles.thumb} />
                </Pressable>
              ))}
            </View>
            {images.length < 3 ? <Button title="Add a screenshot" variant="outline" size="sm" full={false} icon="image-outline" onPress={addImage} /> : null}
            <Text style={styles.small}>Up to 3. Tap one to remove it. Only our safety team sees them.</Text>
            <Text style={styles.h}>If we need more information</Text>
            <View style={{ gap: 8 }}>
              <RadioRow label="Ask me here in the Safety Centre" selected={contact === 'in_app'} onPress={() => setContact('in_app')} />
              <RadioRow label="Email me" description="To the address on your account." selected={contact === 'email'} onPress={() => setContact('email')} />
            </View>
          </>
        ) : null}
        {step === 4 && kind ? (
          <Card>
            <Line label="You asked for" value={[wants.support && 'support', wants.report && 'a review of what happened', wants.block && 'a block'].filter(Boolean).join(', ')} />
            <Line label="What happened" value={kind.label} />
            <Line label="About" value={chosenName} />
            <Line label="Details" value={[answer && 'your answer', incidents.length && `${incidents.length} time${incidents.length === 1 ? '' : 's'}`, details && 'more details', messageIds.length && `${messageIds.length} message${messageIds.length === 1 ? '' : 's'}`, images.length && `${images.length} screenshot${images.length === 1 ? '' : 's'}`].filter(Boolean).join(', ') || 'None added'} />
            <Line label="Contact" value={contact === 'email' ? 'Email' : 'Here in the Safety Centre'} last />
            <Text style={[styles.small, { marginTop: space.md }]}>{home.copy.privacy}</Text>
            {kind.urgent ? <View style={{ marginTop: space.md }}><UrgentHelp items={home.urgent} strong /></View> : null}
          </Card>
        ) : null}
      </View>
    </SettingsPage>
  );
}

function MessagePicker({ person, chosen, onChange }: { person: CentrePerson; chosen: string[]; onChange: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const l = useLoad(() => (open ? SafetyCentreApi.messages(person.ref) : Promise.resolve(null)), [open, person.ref], { onFocus: false });
  const toggle = (id: string) => onChange(chosen.includes(id) ? chosen.filter((x) => x !== id) : chosen.length >= 20 ? chosen : [...chosen, id]);
  if (!open) return <Button title={chosen.length ? `${chosen.length} message${chosen.length === 1 ? '' : 's'} chosen` : 'Choose messages to include'} variant="outline" size="sm" full={false} icon="chatbubbles-outline" onPress={() => setOpen(true)} />;
  return (
    <Card>
      <Text style={styles.h}>Messages to include</Text>
      <Text style={styles.small}>Up to 20, from your own view of the chat. Only the ones you choose are sent.</Text>
      {l.loading && !l.data ? <Loading /> : l.error && !l.data ? <ErrorState message={l.error} onRetry={l.reload} /> : !l.data?.available ? <Text style={styles.body}>{l.data?.note}</Text> : !l.data.items.length ? <Text style={styles.body}>No messages exchanged.</Text> : (
        <View style={{ gap: 6, marginTop: space.md }}>
          {l.data.items.map((m) => (
            <CheckRow key={m.id} label={m.text} description={`${m.mine ? 'You' : person.name} · ${when(m.at)}`} checked={chosen.includes(m.id)} onPress={() => toggle(m.id)} />
          ))}
        </View>
      )}
      <Button title="Done" variant="ghost" size="sm" full={false} onPress={() => setOpen(false)} style={{ marginTop: space.md }} />
    </Card>
  );
}

// ---------------- One concern ----------------

function ConcernView({ receipt, home, onBack }: { receipt: string; home: SafetyCentreHome; onBack: () => void }) {
  const c = useLoad(() => SafetyCentreApi.concern(receipt), [receipt]);
  const toast = useToast();
  const [form, setForm] = useState<null | 'add' | 'withdraw' | 'review'>(null);
  const [text, setText] = useState('');
  const [correction, setCorrection] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<MyConcern & { message?: string }>, done: string) => {
    setBusy(true);
    try { const r = await fn(); c.setData(r); setForm(null); setText(''); setCorrection(false); toast.show(r.message || done); } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  const d = c.data;
  return (
    <SettingsPage active="privacy" title={d ? d.kindLabel : 'Safety Centre'} subtitle={`Receipt ${receipt}`} onBack={onBack} scrollResetKey={receipt}>
      <View style={{ gap: space.lg }}>
        {c.loading && !d ? <Loading /> : c.error && !d ? <ErrorState message={c.error} onRetry={c.reload} /> : d ? (
          <>
            <Card>
              <Line label="Status" value={d.statusLabel} />
              <Line label="Sent" value={when(d.createdAt)} />
              <Line label="You asked for" value={[d.choices.support && 'support', d.choices.report && 'a review of what happened', d.choices.block && 'a block'].filter(Boolean).join(', ')} />
              <Line label="About" value={d.person || ''} last />
              {d.status === 'more_info' && d.infoRequest ? <InfoNote tone="amber" icon="help-circle-outline" title="Our team asked" text={d.infoRequest} style={{ marginTop: space.md }} /> : null}
              {d.withdrawalRequestedAt ? <Text style={[styles.small, { marginTop: space.md }]}>You asked to withdraw this on {when(d.withdrawalRequestedAt)}. {home.copy.withdrawal}</Text> : null}
              {d.reviewRequestedAt ? <Text style={[styles.small, { marginTop: space.md }]}>You asked for another look on {when(d.reviewRequestedAt)}.</Text> : null}
            </Card>
            <Card>
              <Text style={styles.h}>What you sent</Text>
              {d.answer ? <Text style={styles.body} selectable>{d.answer}</Text> : null}
              {(d.incidents || []).map((it, i) => <Text key={i} style={styles.body} selectable>{it.dontRemember ? 'Not sure when' : it.when || 'No time given'}: {it.what}</Text>)}
              {d.details ? <Text style={styles.body} selectable>{d.details}</Text> : null}
              <Text style={[styles.small, { marginTop: 6 }]}>{d.messages || 0} message{d.messages === 1 ? '' : 's'} · {d.photos || 0} screenshot{d.photos === 1 ? '' : 's'} · contact {d.safeContact === 'email' ? 'by email' : 'here'}</Text>
              {(d.supplements || []).map((sp, i) => <Text key={i} style={[styles.small, { marginTop: 6 }]} selectable>Added {when(sp.at)}: {sp.text}</Text>)}
            </Card>
            <Row wrap>
              {d.canAddDetails ? <Button title={d.status === 'more_info' ? 'Answer our team' : 'Add details'} size="sm" full={false} onPress={() => setForm('add')} /> : null}
              {d.canAskReview ? <Button title="Ask for another look" variant="outline" size="sm" full={false} onPress={() => setForm('review')} /> : null}
              {!d.withdrawalRequestedAt ? <Button title="Ask to withdraw" variant="ghost" size="sm" full={false} onPress={() => setForm('withdraw')} /> : null}
            </Row>
            {form ? (
              <Card>
                <TextField label={form === 'add' ? 'What you would like to add' : form === 'review' ? 'What should we look at again?' : 'Why (optional)'} value={text}
                  onChangeText={(v) => setText(v.slice(0, form === 'add' ? 2000 : 1000))} multiline counter={form === 'add' ? 2000 : 1000} />
                {form === 'add' ? <CheckRow label="This corrects something I sent" checked={correction} onPress={() => setCorrection((x) => !x)} /> : null}
                {form === 'withdraw' ? <Text style={styles.small}>{home.copy.withdrawal}</Text> : null}
                <Row wrap>
                  <Button title="Send" size="sm" full={false} loading={busy} disabled={form === 'add' ? text.trim().length < 2 : form === 'review' ? text.trim().length < 5 : false}
                    onPress={() => run(() => (form === 'add' ? SafetyCentreApi.addDetails(receipt, { text: text.trim(), correction }) : form === 'review' ? SafetyCentreApi.askReview(receipt, text.trim()) : SafetyCentreApi.withdraw(receipt, text.trim() || undefined)), 'Sent')} />
                  <Button title="Cancel" variant="ghost" size="sm" full={false} onPress={() => { setForm(null); setText(''); }} />
                </Row>
              </Card>
            ) : null}
            <UrgentHelp items={home.urgent} />
          </>
        ) : null}
      </View>
    </SettingsPage>
  );
}

function Line({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.line, last && { borderBottomWidth: 0 }]}>
      <Text style={styles.lineLabel}>{label}</Text>
      <Text style={styles.lineValue}>{value || '—'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text, marginBottom: 4 },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.textSoft },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  thumb: { width: 84, height: 84, borderRadius: radius.sm, backgroundColor: colors.bg },
  line: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  lineLabel: { flexBasis: 140, fontFamily: fonts.medium, fontSize: 12.5, color: colors.muted },
  lineValue: { flex: 1, minWidth: 160, fontFamily: fonts.regular, fontSize: 14, color: colors.text },
  helpline: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingVertical: 6 },
  helplineRule: { borderTopWidth: 1, borderTopColor: 'rgba(122, 84, 24, 0.14)' },
  helplineNumber: { minWidth: 52, fontFamily: fonts.bold, fontSize: 16, color: colors.primary },
  helplineLabel: { flex: 1, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colors.text },
});
