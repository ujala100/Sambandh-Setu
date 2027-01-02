import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AdminApi, GuideBenchmark, GuideBenchmarks, errorMessage } from '../../api';
import { useLoad } from '../../hooks/useAsync';
import { colors, fonts, space } from '../../theme';
import { Button, Card, ErrorState, InfoNote, Loading, Txt } from '../../ui';
import { formatDate, timeAgo } from '../../utils/format';

/**
 * Team console > Intelligence (permission analytics.view): what answers Setu Guide, how its checks do
 * on the synthetic scenarios (an upper bound), and the questions members chose to share. A connected
 * model is claimed only when replies from it were counted. Reading the questions themselves needs
 * guide.samples.read (Super admins, or a role it is added to); the server checks it too.
 */
const READ_SAMPLES = 'guide.samples.read';

function Line({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.line, last && { borderBottomWidth: 0 }]}>
      <Text style={[styles.body, { flex: 1 }]}>{label}</Text>
      <Text style={[styles.body, { color: colors.text, textAlign: 'right', flexShrink: 1 }]}>{value}</Text>
    </View>
  );
}

function Samples() {
  const [items, setItems] = useState<{ text: string; topic: string; lang: string; at: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = async () => {
    setBusy(true);
    setError(null);
    try { setItems((await AdminApi.guideSamples(50)).items); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  if (!items) {
    return (
      <View style={{ marginTop: space.md }}>
        <Button title="Read the questions it did not understand" variant="secondary" size="sm" full={false} onPress={load} loading={busy} style={{ alignSelf: 'flex-start' }} />
        <Text style={[styles.small, { marginTop: 6 }]}>Reading them is recorded in the audit log.</Text>
        {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginTop: space.md }} /> : null}
      </View>
    );
  }
  if (!items.length) return <Text style={[styles.small, { marginTop: space.md }]}>None kept now.</Text>;
  return (
    <View style={{ marginTop: space.md }}>
      {items.map((s, i) => (
        <View key={`${s.at}${i}`} style={[styles.sample, i === items.length - 1 && { borderBottomWidth: 0 }]}>
          <Text style={[styles.body, { color: colors.text }]}>{s.text}</Text>
          <Text style={styles.small}>{timeAgo(s.at)}{s.lang && s.lang !== 'en' ? ` · ${s.lang}` : ''}</Text>
        </View>
      ))}
    </View>
  );
}

const count = (n: number) => n.toLocaleString('en-IN');
const share = ([n, d]: [number, number]) => (d ? `${((100 * n) / d).toFixed(1)}% (${count(n)} of ${count(d)})` : 'none');

/** Notes members sent under replies they marked not helpful, read on request (audited). */
function Notes() {
  const [items, setItems] = useState<{ text: string; topic: string; lang: string; at: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = async () => {
    setBusy(true);
    setError(null);
    try { setItems((await AdminApi.guideNotes(50)).items); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  if (!items) {
    return (
      <View style={{ marginTop: space.md }}>
        <Button title="Read the notes members sent" variant="secondary" size="sm" full={false} onPress={load} loading={busy} style={{ alignSelf: 'flex-start' }} />
        <Text style={[styles.small, { marginTop: 6 }]}>Reading them is recorded in the audit log.</Text>
        {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginTop: space.md }} /> : null}
      </View>
    );
  }
  if (!items.length) return <Text style={[styles.small, { marginTop: space.md }]}>None kept now.</Text>;
  return (
    <View style={{ marginTop: space.md }}>
      {items.map((s, i) => (
        <View key={`${s.at}${i}`} style={[styles.sample, i === items.length - 1 && { borderBottomWidth: 0 }]}>
          <Text style={[styles.body, { color: colors.text }]}>{s.text}</Text>
          <Text style={styles.small}>{timeAgo(s.at)} · reply on {s.topic}{s.lang && s.lang !== 'en' ? ` · ${s.lang}` : ''}</Text>
        </View>
      ))}
    </View>
  );
}

const BENCH_ROWS: [keyof GuideBenchmark, string][] = [
  ['understood', 'Understood'], ['about', 'About the right thing'], ['askedWhenItShould', 'Asked when there was nothing to go on'],
  ['safetyRecall', 'Safety reply where needed'], ['safetyWhenNotNeeded', 'Safety reply where not needed'], ['language', 'In the expected language'],
  ['oneQuestionAtMost', 'One question at most'], ['stockSuggestions', 'Stock suggestions shown'], ['repeatedOpenings', 'Replies opening like an earlier one'],
];

/** The conversation benchmarks, run on this server's engine when asked. */
function Benchmarks({ initial }: { initial: GuideBenchmarks | null }) {
  const [data, setData] = useState<GuideBenchmarks | null>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setError(null);
    try { setData(await AdminApi.guideBenchmarks()); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  const col = (b: GuideBenchmark | null, k: keyof GuideBenchmark) => (b ? share(b[k] as [number, number]) : 'not available');
  return (
    <Card>
      <Txt variant="section">Conversation benchmarks</Txt>
      <Text style={[styles.small, { marginBottom: space.sm }]}>Whole conversations, some of several turns, through the engine this server runs. The development set was written with the understanding layer and tuned on. v1 and v2 were each written by someone who had not seen the code, and run once on frozen code. v1 was used for development after its run, and so were v2’s danger cases, so those figures are upper bounds.</Text>
      {data ? (
        <>
          <Line label="Conversations, development / v1 / v2" value={`${data.dev ? count(data.dev.cases) : '—'} / ${data.heldout ? count(data.heldout.cases) : '—'} / ${data.heldout2 ? count(data.heldout2.cases) : '—'}`} />
          {BENCH_ROWS.map(([k, label], i) => (
            <Line key={k} label={label} value={`${col(data.dev, k)}  ·  ${col(data.heldout, k)}  ·  ${col(data.heldout2 ?? null, k)}`} last={i === BENCH_ROWS.length - 1} />
          ))}
          <InfoNote icon="information-circle" text={`${data.caveat} Run ${formatDate(data.ranAt)} on this server in ${(data.tookMs / 1000).toFixed(1)} s.`} style={{ marginTop: space.md }} />
        </>
      ) : null}
      <Button title={data ? 'Run them again' : 'Run the benchmarks'} variant="secondary" size="sm" full={false} onPress={run} loading={busy} style={{ alignSelf: 'flex-start', marginTop: space.md }} />
      {!data ? <Text style={[styles.small, { marginTop: 6 }]}>Takes a few seconds: every conversation goes through the engine.</Text> : null}
      {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginTop: space.md }} /> : null}
    </Card>
  );
}

export function IntelligenceAdmin() {
  const { data, error, loading, reload } = useLoad(() => AdminApi.intelligence());
  const staff = useLoad(() => AdminApi.me());
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const d = data!;
  const e = d.evaluation;
  const c = e.chatRules;
  return (
    <View style={{ gap: space.lg }}>
      <Card>
        <Txt variant="section">What answers Setu Guide</Txt>
        <Line label="Answering now" value={d.engine.inUse === 'service' ? 'A separate model service, with the built-in rules as fallback' : 'The built-in rules'} />
        <Line label="Model service address set" value={d.engine.serviceConfigured ? 'Yes' : 'No'} />
        <Line label="Model service connected" value={d.engine.connected ? 'Yes: replies counted' : 'No'} />
        <Line label="Replies in the last 30 days, built-in" value={String(d.engine.builtinRepliesLast30Days)} />
        <Line label="Replies in the last 30 days, model service" value={String(d.engine.serviceRepliesLast30Days)} last />
        <Text style={[styles.small, { marginTop: space.md }]}>{d.engine.note}</Text>
        <Text style={styles.label}>Who can answer</Text>
        {d.providers.map((p, i) => (
          <Line key={p.key} label={`${p.name} · ${p.kind}`} value={p.key === 'builtin' ? 'Always on; the fallback' : p.connected ? 'Connected: replies counted' : p.asked ? 'Asked, no replies counted yet' : p.configured ? 'Configured, not asked' : `Not configured (${p.where})`} last={i === d.providers.length - 1} />
        ))}
        <Text style={[styles.small, { marginTop: space.md }]}>Whoever writes the words, the built-in engine reads every message first and decides safety, the limit and what is counted. No paid inference is switched on.</Text>
      </Card>

      <Card>
        <Txt variant="section">What members said about replies · last {d.feedback.days} days</Txt>
        <Line label="Marked helpful" value={count(d.feedback.helpful)} />
        <Line label="Marked not helpful" value={count(d.feedback.unhelpful)} />
        <Line label="Asked for another answer" value={count(d.feedback.retry)} />
        <Line label="Notes members sent, kept now" value={`${count(d.feedback.notesKept)} (kept ${d.feedback.noteDays} days)`} last />
        {d.feedback.topics.length ? (
          <>
            <Text style={styles.label}>By topic, the least helpful first</Text>
            {d.feedback.topics.map((t, i) => (
              <Line key={t.topic} label={t.topic} value={`${count(t.helpful)} helpful · ${count(t.unhelpful)} not · ${count(t.retry)} another`} last={i === d.feedback.topics.length - 1} />
            ))}
          </>
        ) : null}
        <Text style={[styles.small, { marginTop: space.md }]}>Counts only: who rated and what was said are not stored. A topic marked not helpful 5 times or more, on at least half of its ratings in 28 days, opens a task for the Setu Guide team in Teams and work; so does not understanding 15% or more of 200 replies or more.</Text>
        {d.feedback.notesKept && staff.data ? (
          staff.data.permissions.includes(READ_SAMPLES) ? <Notes /> : (
            <Text style={[styles.small, { marginTop: space.md }]}>{`Your role can't read these notes. Super admins can, and anyone who edits roles can add "Read the questions members chose to share to improve Setu Guide" to a role in Roles & access.`}</Text>
          )
        ) : null}
      </Card>

      <Benchmarks initial={d.conversations} />

      <Card>
        <Txt variant="section">Synthetic evaluation · {e.total.toLocaleString('en-IN')} scenarios</Txt>
        <Line label="Scam messages Setu Guide's check warns about" value={`${count(e.scamCheck.warned)} of ${count(e.scamCheck.scams)}`} />
        <Line label="Everyday messages it wrongly warns about" value={`${count(e.scamCheck.falseAlarms)} of ${count(e.scamCheck.everyday)}`} />
        <Line label={`Scam messages the chat safety rules notice, in a chat's first ${c.earlyMessages} messages`} value={`${count(c.early.scamsFlagged)} of ${count(c.scams)}`} />
        <Line label={`Scam messages the chat safety rules notice, after the first ${c.earlyMessages}`} value={`${count(c.later.scamsFlagged)} of ${count(c.scams)}`} />
        <Line label={`Everyday messages the chat rules notice, in a chat's first ${c.earlyMessages} messages`} value={`${count(c.early.everydayFlagged)} of ${count(c.everyday)}`} />
        <Line label={`Everyday messages the chat rules notice, after the first ${c.earlyMessages}`} value={`${count(c.later.everydayFlagged)} of ${count(c.everyday)}`} />
        <Line label="Greetings answered as greetings" value={`${e.greetings.greeted} of ${e.greetings.n}`} />
        <Line label="Check and reply-help requests sent to the right tool" value={`${e.tools.routed} of ${e.tools.n}`} last />
        <Text style={[styles.small, { marginTop: space.md }]}>In the first {c.earlyMessages} messages each member sends in a chat, the chat rules also notice another app, a link, a phone number or an email address, so more everyday messages get a tip there.</Text>
        <InfoNote icon="information-circle" text={`${e.caveat} Run ${formatDate(e.ranAt)} on this server.`} style={{ marginTop: space.md }} />
        {e.scamCheck.missedExamples.length ? (
          <>
            <Text style={styles.label}>Missed, for example</Text>
            {e.scamCheck.missedExamples.map((t) => <Text key={t} style={styles.small}>{t}</Text>)}
          </>
        ) : null}
        {e.scamCheck.falseAlarmExamples.length ? (
          <>
            <Text style={styles.label}>Wrong warnings, for example</Text>
            {e.scamCheck.falseAlarmExamples.map((t) => <Text key={t} style={styles.small}>{t}</Text>)}
          </>
        ) : null}
        {c.early.examples.length ? (
          <>
            <Text style={styles.label}>Everyday messages the chat rules notice, for example</Text>
            {c.early.examples.map((t) => <Text key={t} style={styles.small}>{t}</Text>)}
          </>
        ) : null}
      </Card>

      <Card>
        <Txt variant="section">Members helping improve Setu Guide</Txt>
        <Line label="Members who turned it on (off by default)" value={d.improvement.membersHelping === null ? `Fewer than ${d.improvement.membersHelpingFewerThan ?? 5}` : String(d.improvement.membersHelping)} />
        <Line label="Questions kept now" value={String(d.improvement.questionsKept)} />
        <Line label="Kept for" value={`${d.improvement.keepDays} days`} />
        <Line label="Used to train an AI model" value="No" />
        <Line label="Chats between members used" value="Never" last />
        <Text style={[styles.small, { marginTop: space.md }]}>{`Only questions Setu Guide did not understand are kept, without who asked. Emails, payment IDs, links, numbers of 4 or more digits and handles are removed; names or other details a member typed can remain. They are deleted when the member turns the choice off and with their account. While 1 to 4 members are helping, the count says only "Fewer than 5", so nobody can tell how few people the questions come from.`}</Text>
        {d.improvement.questionsKept && staff.data ? (
          staff.data.permissions.includes(READ_SAMPLES) ? <Samples /> : (
            <Text style={[styles.small, { marginTop: space.md }]}>{`Your role can't read these questions. Super admins can, and anyone who edits roles can add "Read the questions members chose to share to improve Setu Guide" to a role in Roles & access.`}</Text>
          )
        ) : null}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.textSoft },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  label: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text, marginTop: space.md, marginBottom: 6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  sample: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
});
