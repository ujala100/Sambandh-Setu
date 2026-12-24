/**
 * Pen text: Markdown read with the same rules as the server (services/pen/markdown.js): no raw HTML,
 * no images, links only to http(s) and mailto, line breaks kept (poetry), footnotes. Rendered with
 * native Text and View elements, so nothing a writer types can run as code.
 */
import React, { useMemo } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, TextStyle, View } from 'react-native';
import MarkdownIt, { type Token } from 'markdown-it';
import footnote from 'markdown-it-footnote';
import { colors, fonts, radius } from '../theme';

const md = new MarkdownIt({ html: false, linkify: true, breaks: true, typographer: false }).use(footnote as any); // the plugin's typings target an older markdown-it
md.disable('image');
md.validateLink = (url: string) => /^(https?:|mailto:)/i.test(String(url).trim());

/** Reading face: a serif for long-form text. */
export const serif = Platform.select({ web: 'Georgia, "Noto Serif", "Times New Roman", serif', ios: 'Georgia', default: 'serif' }) as string;
const mono = Platform.select({ web: 'ui-monospace, Consolas, "Courier New", monospace', ios: 'Menlo', default: 'monospace' }) as string;

type Node = { type: string; tag: string; attrs: Record<string, string>; content: string; markup: string; info: string; hidden: boolean; meta: any; children: Node[] };

const toTree = (tokens: Token[]): Node[] => {
  const root: Node = { type: 'root', tag: '', attrs: {}, content: '', markup: '', info: '', hidden: false, meta: null, children: [] };
  const stack: Node[] = [root];
  for (const t of tokens) {
    if (t.nesting === -1) { if (stack.length > 1) stack.pop(); continue; }
    const node: Node = {
      type: t.type.replace(/_open$/, ''), tag: t.tag, attrs: Object.fromEntries(t.attrs || []), content: t.content, markup: t.markup,
      info: t.info, hidden: t.hidden, meta: t.meta, children: [],
    };
    if (t.type === 'inline' && t.children) node.children = toTree(t.children);
    stack[stack.length - 1].children.push(node);
    if (t.nesting === 1) stack.push(node);
  }
  return root.children;
};

export type MarkdownTone = 'reading' | 'compact' | 'verse';

type Ctx = { tone: MarkdownTone; rtl: boolean; base: TextStyle; inverse: boolean };

const openLink = (href: string) => { Linking.openURL(href).catch(() => {}); };

function inline(nodes: Node[], ctx: Ctx, key = 'i'): React.ReactNode[] {
  return nodes.map((n, i) => {
    const k = `${key}.${i}`;
    switch (n.type) {
      case 'text': return n.content;
      case 'softbreak':
      case 'hardbreak': return '\n';
      case 'strong': return <Text key={k} style={styles.strong}>{inline(n.children, ctx, k)}</Text>;
      case 'em': return <Text key={k} style={styles.em}>{inline(n.children, ctx, k)}</Text>;
      case 's': return <Text key={k} style={styles.strike}>{inline(n.children, ctx, k)}</Text>;
      case 'code_inline': return <Text key={k} style={[styles.codeInline, ctx.inverse && { backgroundColor: 'rgba(255,255,255,0.15)' }]}>{n.content}</Text>;
      case 'link': {
        const href = n.attrs.href || '';
        // On the web a real anchor (opens in a new tab, no referrer); in the apps the system browser.
        const linkProps: any = Platform.OS === 'web'
          ? { href, hrefAttrs: { target: '_blank', rel: 'nofollow ugc noopener noreferrer' } }
          : { onPress: () => openLink(href) };
        return <Text key={k} accessibilityRole="link" style={[styles.link, ctx.inverse && { color: '#F4E6EC' }]} {...linkProps}>{inline(n.children, ctx, k)}</Text>;
      }
      case 'footnote_ref': return <Text key={k} style={styles.sup}>{`[${Number(n.meta?.id ?? 0) + 1}]`}</Text>;
      default: return n.children.length ? <Text key={k}>{inline(n.children, ctx, k)}</Text> : n.content;
    }
  });
}

const HEADING: Record<string, TextStyle> = {
  h1: { fontSize: 26, lineHeight: 34 }, h2: { fontSize: 22, lineHeight: 30 }, h3: { fontSize: 19, lineHeight: 27 },
  h4: { fontSize: 17, lineHeight: 25 }, h5: { fontSize: 16, lineHeight: 24 }, h6: { fontSize: 15, lineHeight: 23 },
};

function blocks(nodes: Node[], ctx: Ctx, key = 'b', tight = false): React.ReactNode[] {
  return nodes.map((n, i) => {
    const k = `${key}.${i}`;
    const align: TextStyle = ctx.rtl ? { writingDirection: 'rtl', textAlign: 'right' } : {};
    switch (n.type) {
      case 'paragraph': {
        const inl = n.children[0]?.children || [];
        return <Text key={k} style={[ctx.base, align, !(tight || n.hidden) && styles.para]}>{inline(inl, ctx, k)}</Text>;
      }
      case 'heading':
        return <Text key={k} accessibilityRole="header" style={[ctx.base, styles.heading, HEADING[n.tag] || HEADING.h3, align]}>{inline(n.children[0]?.children || [], ctx, k)}</Text>;
      case 'blockquote':
        return <View key={k} style={[styles.quote, ctx.rtl && styles.quoteRtl, ctx.inverse && { borderColor: 'rgba(255,255,255,0.5)' }]}>{blocks(n.children, { ...ctx, base: { ...ctx.base, color: ctx.inverse ? ctx.base.color : colors.textSoft } }, k)}</View>;
      case 'bullet_list':
      case 'ordered_list': {
        const ordered = n.type === 'ordered_list';
        const start = Number(n.attrs.start || 1);
        return (
          <View key={k} style={styles.list}>
            {n.children.filter((c) => c.type === 'list_item').map((item, j) => (
              <View key={`${k}.${j}`} style={[styles.item, ctx.rtl && { flexDirection: 'row-reverse' }]}>
                <Text style={[ctx.base, styles.marker]}>{ordered ? `${start + j}.` : '\u2022'}</Text>
                <View style={{ flex: 1 }}>{blocks(item.children, ctx, `${k}.${j}`, true)}</View>
              </View>
            ))}
          </View>
        );
      }
      case 'fence':
      case 'code_block':
        return (
          <ScrollView key={k} horizontal style={styles.codeBlock} contentContainerStyle={{ padding: 12 }}>
            <Text style={styles.codeText} selectable>{n.content.replace(/\n$/, '')}</Text>
          </ScrollView>
        );
      case 'hr': return <View key={k} style={[styles.hr, ctx.inverse && { backgroundColor: 'rgba(255,255,255,0.4)' }]} />;
      case 'table': {
        const rows: Node[] = [];
        n.children.forEach((section) => section.children.forEach((tr) => { if (tr.type === 'tr') rows.push(tr); }));
        return (
          <ScrollView key={k} horizontal style={styles.tableWrap}>
            <View>
              {rows.map((tr, r) => (
                <View key={`${k}.${r}`} style={[styles.tr, r === 0 && { backgroundColor: colors.bgTint }]}>
                  {tr.children.map((cell, c) => (
                    <View key={`${k}.${r}.${c}`} style={styles.td}>
                      <Text style={[ctx.base, { fontSize: 15, lineHeight: 22 }, cell.type === 'th' && styles.strong]}>{inline(cell.children[0]?.children || [], ctx, `${k}.${r}.${c}`)}</Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          </ScrollView>
        );
      }
      case 'footnote_block':
        return (
          <View key={k} style={styles.notes} accessibilityLabel="Notes">
            {n.children.filter((c) => c.type === 'footnote').map((f, j) => (
              <View key={`${k}.${j}`} style={styles.item}>
                <Text style={[ctx.base, styles.noteText]}>{`${Number(f.meta?.id ?? j) + 1}.`}</Text>
                <View style={{ flex: 1 }}>{blocks(f.children.filter((c) => c.type !== 'footnote_anchor'), { ...ctx, base: { ...ctx.base, ...styles.noteText } }, `${k}.${j}`, true)}</View>
              </View>
            ))}
          </View>
        );
      default:
        return null;
    }
  });
}

/**
 * tone: 'reading' (publication page, serif), 'verse' (poetry and quotes: line breaks as written),
 * 'compact' (feeds, responses: the app's sans-serif at body size).
 */
export function PenMarkdown({ text, tone = 'reading', rtl = false, color, inverse = false, center = false, size }: {
  text: string; tone?: MarkdownTone; rtl?: boolean; color?: string; inverse?: boolean; center?: boolean; size?: number;
}) {
  const tree = useMemo(() => toTree(md.parse(text || '', {})), [text]);
  const base: TextStyle = {
    ...(tone === 'compact'
      ? { fontFamily: fonts.regular, fontSize: size || 14.5, lineHeight: Math.round((size || 14.5) * 1.55), color: color || colors.text }
      : { fontFamily: serif, fontSize: size || (tone === 'verse' ? 19 : 18), lineHeight: Math.round((size || (tone === 'verse' ? 19 : 18)) * (tone === 'verse' ? 1.6 : 1.7)), color: color || colors.text }),
    ...(center ? { textAlign: 'center' as const } : null),
  };
  return <View>{blocks(tree, { tone, rtl, base, inverse }, 'm')}</View>;
}

/** Plain text of Markdown (for counts and previews). */
export const markdownText = (text: string) => {
  const out: string[] = [];
  const walk = (tokens: Token[]) => tokens.forEach((t) => {
    if (t.type === 'text' || t.type === 'code_inline' || t.type === 'code_block' || t.type === 'fence') out.push(t.content);
    else if (t.type === 'softbreak' || t.type === 'hardbreak') out.push(' ');
    else if (t.type.endsWith('_close') && t.block) out.push(' ');
    if (t.children) walk(t.children);
  });
  walk(md.parse(text || '', {}));
  return out.join('').replace(/\s+/g, ' ').trim();
};

const styles = StyleSheet.create({
  para: { marginBottom: 14 },
  heading: { fontFamily: fonts.bold, color: colors.navy, marginTop: 10, marginBottom: 10 },
  strong: { fontWeight: '700' },
  em: { fontStyle: 'italic' },
  strike: { textDecorationLine: 'line-through' },
  link: { color: colors.primaryText, textDecorationLine: 'underline' },
  codeInline: { fontFamily: mono, fontSize: 14, backgroundColor: colors.bgTint, borderRadius: 4 },
  codeBlock: { backgroundColor: '#F4F1E6', borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, marginBottom: 14 },
  codeText: { fontFamily: mono, fontSize: 13.5, lineHeight: 20, color: colors.text },
  quote: { borderLeftWidth: 3, borderColor: colors.primaryLine, paddingLeft: 14, marginBottom: 14 },
  quoteRtl: { borderLeftWidth: 0, borderRightWidth: 3, paddingLeft: 0, paddingRight: 14 },
  list: { marginBottom: 14, gap: 4 },
  item: { flexDirection: 'row', gap: 8 },
  marker: { minWidth: 18 },
  hr: { height: 1, backgroundColor: colors.border, marginVertical: 18 },
  tableWrap: { marginBottom: 14 },
  tr: { flexDirection: 'row' },
  td: { minWidth: 110, maxWidth: 260, borderWidth: 1, borderColor: colors.border, padding: 8, marginLeft: -1, marginTop: -1 },
  sup: { fontSize: 12, color: colors.primaryText },
  notes: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12, marginTop: 8, gap: 6 },
  noteText: { fontSize: 14, lineHeight: 21, color: colors.muted },
});
