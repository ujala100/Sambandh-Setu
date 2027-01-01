import React, { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '../api';
import { HeritageApi, HtPublicConceptDetail } from '../api/heritage';
import { fonts, space } from '../theme';
import { Loading, Sheet } from '../ui';
import { pen } from './theme';
import { penStyles } from './ui';

/**
 * Traditional themes on Pen (a publication's themes, the concepts an event format draws on), each opening
 * its approved description from Knowledge & traditions (GET /api/heritage/concepts/:key). Only approved
 * concepts ever reach these lists. Everything here describes a tradition; nothing is a rule for anyone.
 */
export type TraditionRef = { key: string; label: string; devanagari?: string };

export function Traditions({ items, label = 'Themes' }: { items?: TraditionRef[]; label?: string }) {
  const [open, setOpen] = useState<TraditionRef | null>(null);
  if (!items?.length) return null;
  return (
    <View style={styles.line}>
      <Text style={penStyles.meta}>
        {label}:{' '}
        {items.map((t, i) => (
          <Text key={t.key}>
            <Text style={styles.name} onPress={() => setOpen(t)} accessibilityRole="button" accessibilityLabel={`About ${t.label}`}>{t.label}</Text>
            {i < items.length - 1 ? '  ·  ' : ''}
          </Text>
        ))}
      </Text>
      <ConceptSheet item={open} onClose={() => setOpen(null)} />
    </View>
  );
}

export function ConceptSheet({ item, onClose }: { item: TraditionRef | null; onClose: () => void }) {
  const key = item?.key || null;
  // What was loaded, with the key it belongs to, so a sheet opened for another concept never shows the last one.
  const [loaded, setLoaded] = useState<{ key: string; data?: HtPublicConceptDetail; error?: string } | null>(null);
  useEffect(() => {
    if (!key) return;
    let live = true;
    HeritageApi.concept(key)
      .then((d) => { if (live) setLoaded({ key, data: d }); })
      .catch((e) => { if (live) setLoaded({ key, error: errorMessage(e) }); });
    return () => { live = false; };
  }, [key]);
  const current = loaded && loaded.key === key ? loaded : null;
  const data = current?.data || null;
  const error = current?.error || null;
  return (
    <Sheet visible={!!item} onClose={onClose} title={item?.label || ''} maxWidth={560}>
      <ScrollView style={{ maxHeight: 520 }}>
        {!data && !error ? <Loading /> : error || !data ? <Text style={penStyles.body}>This description is not available now.</Text> : (
          <View>
            {data.devanagari || data.iast ? <Text style={styles.sanskrit}>{[data.devanagari, data.iast].filter(Boolean).join('  ·  ')}</Text> : null}
            <Text style={penStyles.label}>{data.kindLabel}</Text>
            <Text style={[styles.summary, { marginTop: 6 }]}>{data.summary}</Text>
            {data.share ? <Text style={[penStyles.meta, { marginTop: 6 }]}>Traditionally described as about {data.share}% of an idealised life. Never a deadline.</Text> : null}
            {data.themes.length ? (
              <View style={styles.block}>
                <Text style={penStyles.label}>To reflect on</Text>
                {data.themes.map((t) => <Text key={t} style={penStyles.body}>{t}</Text>)}
              </View>
            ) : null}
            {data.sections.map((s) => (
              <View key={s.key} style={styles.block}>
                <Text style={penStyles.label}>{s.label}</Text>
                <Text style={penStyles.body}>{s.text}</Text>
              </View>
            ))}
            {data.safety ? (
              <View style={styles.block}>
                <Text style={penStyles.label}>Safety and the law</Text>
                <Text style={penStyles.body}>{data.safety}</Text>
              </View>
            ) : null}
            {data.members.length ? <Text style={[penStyles.meta, styles.block]}>It gathers: {data.members.map((m) => m.label).join(', ')}.</Text> : null}
            {data.records.length ? (
              <View style={styles.block}>
                <Text style={penStyles.label}>Sources</Text>
                {data.records.map((r, i) => (
                  <View key={r.id} style={[styles.record, i === data.records.length - 1 && { borderBottomWidth: 0 }]}>
                    <Text style={styles.citation}>{r.citation}{r.source.translator ? `, ${r.source.translator}${r.source.year ? ` (${r.source.year})` : ''}` : ''} · {r.nature.label}</Text>
                    {r.original ? <Text style={styles.sanskrit}>{r.original}</Text> : null}
                    {r.translation ? <Text style={styles.quote}>{r.translation}</Text> : null}
                    {!r.translation && r.readAt ? <Text style={penStyles.meta}>The translation is not shown here while its licence is confirmed.</Text> : null}
                    {r.context ? <Text style={[penStyles.meta, { marginTop: 4 }]}>{r.context}</Text> : null}
                    {r.alternatives.map((a) => <Text key={a.tradition} style={[penStyles.meta, { marginTop: 4 }]}>{a.tradition}: {a.summary}</Text>)}
                    {r.readAt ? <Text style={[penStyles.link, styles.small]} onPress={() => Linking.openURL(r.readAt)} accessibilityRole="link">Read it in the named edition</Text> : null}
                  </View>
                ))}
              </View>
            ) : null}
            <View style={[styles.block, styles.foot]}>
              {/* The closing note already says traditions differ; the basis note is added only for Ayurvedic and evidence-based concepts. */}
              {data.basis.key !== 'traditional' ? <Text style={[penStyles.meta, { marginBottom: 4 }]}>{data.basis.note}</Text> : null}
              {data.reviewedBy.length ? <Text style={penStyles.meta}>Reviewed by: {data.reviewedBy.join('; ')}.</Text> : null}
              <Text style={[penStyles.meta, { marginTop: 4 }]}>{data.note}</Text>
            </View>
          </View>
        )}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  line: { marginTop: space.md },
  name: { fontFamily: fonts.semibold, color: pen.roseInk },
  sanskrit: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 24, color: pen.ink, marginBottom: 6 },
  summary: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 23, color: pen.ink },
  block: { marginTop: space.md },
  record: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: pen.line },
  citation: { fontFamily: fonts.semibold, fontSize: 13, color: pen.ink, marginBottom: 4 },
  quote: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 22, color: pen.soft, fontStyle: 'italic' },
  small: { fontSize: 13, marginTop: 6 },
  foot: { paddingTop: space.md, borderTopWidth: 1, borderTopColor: pen.line },
});
