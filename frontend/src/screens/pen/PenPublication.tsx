import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { errorMessage } from '../../api';
import { useLoad } from '../../hooks/useAsync';
import { colors, fonts, space } from '../../theme';
import { Button, EmptyState, Loading, TextField, useToast } from '../../ui';
import { timeAgo } from '../../utils/format';
import { serif } from '../../pen/Markdown';
import { PenApi, PenItem, PenResponse, penIdFrom } from '../../pen/api';
import { labelOf, usePen, usePenConfig } from '../../pen/session';
import { AuthorHeader, Byline, KindLine, PenActions, PenBody, PenFrame, PenHeading, Topics, penStyles } from '../../pen/ui';
import { Traditions } from '../../pen/Traditions';

const OWNERSHIP_NOTE: Record<string, (credit: string) => string> = {
  permission: (c) => `Shared with the permission of ${c || 'its creator'}.`,
  public_domain: () => 'In the public domain.',
  quoted: (c) => `Quoted with credit to ${c || 'its source'}.`,
};
const AI_NOTE: Record<string, string> = {
  assisted: 'The writer says AI helped with editing or translation.',
  generated: 'The writer says this was mostly generated with AI.',
};

/** One publication: the whole text, its writer, and responses. Same rules signed in or out. */
export function PenPublication({ route, navigation }: any) {
  const id = penIdFrom(route.params?.slug);
  const { data, setData, error, loading } = useLoad(() => PenApi.publication(id), [id], { onFocus: false });
  const respondRef = useRef<any>(null);
  const item = data?.publication;
  const author = data?.author;

  useEffect(() => {
    if (item && author) navigation.setOptions({ title: `${item.title || item.kindLabel} · ${author.displayName} · Pen` });
  }, [item?.id, item?.title, author?.displayName]);

  const change = (next: PenItem) => setData((d) => (d ? { ...d, publication: next } : d));

  return (
    <PenFrame mark back="PenHome" variant="center" maxWidth={720}>
      {loading && !data ? <Loading /> : error || !item || !author ? (
        <EmptyState icon="document-text-outline" tint="slate" title="This publication is not available"
          text="It may have been unpublished or deleted by its writer, shared with a smaller audience, or the link may be incomplete." />
      ) : (
        <View>
          <KindLine item={item} own={!!item.viewer?.isAuthor} />
          {item.title ? <Text style={[penStyles.pageTitle, item.rtl && styles.rtl]} accessibilityRole="header">{item.title}</Text> : null}
          <Byline item={item} large />
          {item.status === 'removed' ? <Text style={styles.removed}>Our team removed this publication. Only you can see it. You can ask for a review from Requests for review.</Text> : null}
          <View style={{ marginTop: space.xl }}>
            <PenBody item={item} page />
          </View>
          <Notes item={item} />
          <Topics topics={item.topics} />
          <Traditions items={item.themes} />
          <PenActions item={item} context="page" onChange={change} onRemoved={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('PenHome'))}
            onRespond={() => respondRef.current?.focus?.()} />
          <View style={{ marginTop: space.xxl }}>
            <AuthorHeader author={author} onChange={(a) => setData((d) => (d ? { ...d, author: a } : d))} onBlocked={() => navigation.navigate('PenHome')} />
          </View>
          <Responses item={item} inputRef={respondRef} autoFocus={!!route.params?.respond} onCount={(n) => change({ ...item, counts: item.counts ? { ...item.counts, responses: n } : item.counts })} />
        </View>
      )}
    </PenFrame>
  );
}

/** Credit, AI and edit notes under the text. */
function Notes({ item }: { item: PenItem }) {
  const lines = [
    OWNERSHIP_NOTE[item.ownership]?.(item.sourceCredit),
    item.kind !== 'quote' && item.ownership === 'original' && item.sourceCredit ? item.sourceCredit : null,
    AI_NOTE[item.aiAssistance],
  ].filter(Boolean) as string[];
  if (!lines.length) return null;
  return <View style={styles.notes}>{lines.map((l) => <Text key={l} style={styles.note}>{l}</Text>)}</View>;
}

/** Responses: signed-in members only, one level of replies, in the writer's chosen circle. */
function Responses({ item, inputRef, autoFocus, onCount }: { item: PenItem; inputRef: React.MutableRefObject<any>; autoFocus: boolean; onCount: (n: number) => void }) {
  const pen = usePen();
  const cfg = usePenConfig();
  const nav = useNavigation<any>();
  const toast = useToast();
  const [items, setItems] = useState<PenResponse[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<PenResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const limit = cfg?.limits.response || 2000;
  const count = item.counts?.responses;

  useEffect(() => {
    if (!pen.member) return;
    let live = true;
    PenApi.responses(item.id).then((r) => { if (live) { setItems(r.items); setCursor(r.nextCursor); } }).catch((e) => { if (live) { setItems([]); setError(errorMessage(e)); } });
    return () => { live = false; };
  }, [item.id, pen.member]);
  useEffect(() => { if (autoFocus && item.viewer?.canRespond) setTimeout(() => inputRef.current?.focus?.(), 300); }, [autoFocus]);

  const more = async () => {
    if (!cursor) return;
    try { const r = await PenApi.responses(item.id, cursor); setItems((s) => [...(s || []), ...r.items]); setCursor(r.nextCursor); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  const send = async () => {
    const body = text.trim();
    if (!body) return;
    pen.ready(async () => {
      setBusy(true); setError(null);
      try {
        const r = await PenApi.respond(item.id, body, replyTo ? (replyTo.parentId || replyTo.id) : undefined);
        setItems((s) => [...(s || []), r]);
        setText(''); setReplyTo(null);
        onCount((count || 0) + 1);
      } catch (e) {
        if (!pen.handle(e)) setError(errorMessage(e));
      } finally { setBusy(false); }
    }, 'respond');
  };
  const remove = async (r: PenResponse) => {
    try {
      await PenApi.removeResponse(r.id);
      setItems((s) => s && s.filter((x) => x.id !== r.id && x.parentId !== r.id));
      onCount(Math.max(0, (count || 1) - 1));
      toast.show('Response removed');
    } catch (e) { toast.show(errorMessage(e), 'error'); }
  };

  const top = (items || []).filter((r) => !r.parentId || !(items || []).some((p) => p.id === r.parentId));
  const repliesOf = (id: string) => (items || []).filter((r) => r.parentId === id);
  const who = labelOf(cfg?.responses, item.responses);

  const row = (r: PenResponse, reply = false) => (
    <View key={r.id} style={[styles.response, reply && styles.reply]}>
      <Text style={penStyles.meta}>
        {r.author ? <Text style={styles.name} onPress={() => nav.navigate('PenAuthor', { handle: r.author!.handle })} accessibilityRole="link">{r.author.displayName}</Text> : 'A former member'}
        {`  ·  ${timeAgo(r.createdAt)}`}
      </Text>
      <Text style={styles.responseText}>{r.body}</Text>
      <View style={styles.responseActions}>
        {item.viewer?.canRespond ? <Text style={styles.small} onPress={() => { setReplyTo(r); inputRef.current?.focus?.(); }} accessibilityRole="button">Reply</Text> : null}
        {r.canRemove ? <Text style={styles.small} onPress={() => remove(r)} accessibilityRole="button">Remove</Text> : null}
        {!r.mine && r.author ? <Text style={styles.small} onPress={() => nav.navigate('ReportFlow', { contentType: 'pen_response', contentRef: r.id, penName: r.author!.displayName })} accessibilityRole="button">Report</Text> : null}
      </View>
    </View>
  );

  return (
    <View style={{ marginTop: space.lg }}>
      <PenHeading title={count ? `Responses (${count})` : 'Responses'} />
      {!pen.member ? (
        <View style={{ paddingVertical: space.lg }}>
          <Text style={penStyles.body}>{count ? `${count} ${count === 1 ? 'response' : 'responses'}. ` : ''}Members can read and write responses.</Text>
          <Pressable onPress={() => pen.signIn('read and write responses')} accessibilityRole="button"><Text style={[penStyles.link, { marginTop: 6 }]}>Sign in</Text></Pressable>
        </View>
      ) : items === null ? <Loading /> : (
        <View>
          {error ? <Text style={[penStyles.meta, { marginTop: space.md }]}>{error}</Text> : null}
          {!top.length && !error ? <Text style={[penStyles.body, { paddingVertical: space.md }]}>No responses yet.</Text> : null}
          {top.map((r) => <View key={r.id}>{row(r)}{repliesOf(r.id).map((x) => row(x, true))}</View>)}
          {cursor ? <Button title="Show more responses" variant="ghost" size="sm" onPress={more} style={{ marginTop: space.sm }} /> : null}
          {item.viewer?.canRespond ? (
            <View style={{ marginTop: space.lg }}>
              {replyTo ? (
                <Text style={[penStyles.meta, { marginBottom: 6 }]}>Replying to {replyTo.author?.displayName || 'a response'}  ·  <Text style={penStyles.link} onPress={() => setReplyTo(null)} accessibilityRole="button">Cancel</Text></Text>
              ) : null}
              <TextField ref={inputRef} multiline value={text} onChangeText={(t) => setText(t.slice(0, limit))} counter={limit} placeholder="Write a response"
                accessibilityLabel="Your response" error={error} containerStyle={{ marginBottom: space.sm }} />
              <Button title="Respond" size="sm" full={false} onPress={send} loading={busy} disabled={!text.trim()} />
              <Text style={[penStyles.meta, { marginTop: 8 }]}>Members who can read this publication can read your response. Our Community Guidelines apply.</Text>
            </View>
          ) : item.status === 'published' || item.status === 'scheduled' ? (
            <Text style={[penStyles.meta, { marginTop: space.md }]}>{item.responses === 'nobody' ? 'The writer has turned responses off.' : `The writer chose who can respond: ${who.toLowerCase()}.`}</Text>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  rtl: { writingDirection: 'rtl', textAlign: 'right' },
  removed: { fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 20, color: colors.danger, marginTop: space.md },
  notes: { marginTop: space.lg, gap: 4 },
  note: { fontFamily: serif, fontStyle: 'italic', fontSize: 14.5, lineHeight: 22, color: colors.muted },
  response: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border },
  reply: { marginLeft: 22, paddingLeft: 14, borderLeftWidth: 2, borderLeftColor: colors.border, borderBottomWidth: 0 },
  name: { fontFamily: fonts.semibold, color: colors.navy },
  responseText: { fontFamily: serif, fontSize: 15.5, lineHeight: 24, color: colors.text, marginTop: 4 },
  responseActions: { flexDirection: 'row', gap: 16, marginTop: 6 },
  small: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.muted, paddingVertical: 2 },
});
