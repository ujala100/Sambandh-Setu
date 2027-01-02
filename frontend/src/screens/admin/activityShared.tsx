import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '../../api';
import type { ActivityStatus, CasePriority } from '../../api/activity';
import { colors, fonts, radius, space } from '../../theme';
import { Card, InfoNote, useToast } from '../../ui';

/**
 * Shared pieces of Team console > Member activity and Flags & cases: times in IST, priority words, the
 * "switched off" state and a runner for actions. Nothing here holds member data.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/** "1 Jan 2027, 14:42 IST": the server's time shown in India time on every device. */
export function stamp(iso?: string | null) {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const d = new Date(t + 330 * 60000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} IST`;
}
/** "1 Jan 2027" in India time. */
export function day(iso?: string | null) {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const d = new Date(t + 330 * 60000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
/** "in 4 min", "12 min overdue". */
export function dueWords(iso?: string | null, now = Date.now()) {
  if (!iso) return '';
  const diff = Math.round((Date.parse(iso) - now) / 60000);
  const span = (m: number) => (m < 60 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} days`);
  return diff >= 0 ? `due in ${span(diff)}` : `${span(-diff)} overdue`;
}

export const PRIORITY_WORDS: Record<CasePriority, string> = { P0: 'P0 · Critical', P1: 'P1 · High', P2: 'P2 · Medium', P3: 'P3 · Low' };
const PRIORITY_COLOR: Record<CasePriority, string> = { P0: colors.dangerStrong, P1: colors.danger, P2: colors.warning, P3: colors.muted };
export function PriorityText({ p, style }: { p: CasePriority; style?: any }) {
  return <Text style={[s.priority, { color: PRIORITY_COLOR[p] || colors.muted }, style]}>{PRIORITY_WORDS[p] || p}</Text>;
}

export const ROLE_WORDS: Record<string, string> = {
  subject: 'Subject', recipient: 'Recipient', reporter: 'Reporter', support: 'Asked for support', witness: 'Witness', unknown: 'Unknown: needs checking',
  staff_actor: 'Team member', context: 'Linked',
};
export const ORIGIN_WORDS: Record<string, string> = { rule: 'Automated rule match', report: 'Member report', concern: 'Safety Centre', manual: 'Flagged by the team', system: 'System check' };
export const NATURE_WORDS: Record<string, string> = { inference: 'Automated inference', allegation: 'Member allegation', team: 'Team flag', system: 'System record' };
export const MODE_WORDS: Record<string, string> = { setu: 'Setu journey', friends: 'Friends', casual: 'Casual', date: 'Date' };
export const STATE_WORDS: Record<string, string> = { active: 'Active', paused: 'Paused', closed: 'Closed', blocked: 'Blocked' };

/** The console's vocabulary, from GET /admin/activity/status. */
export type Vocab = Pick<ActivityStatus, 'priorities' | 'purposes' | 'outcomes' | 'states' | 'categories' | 'teams' | 'roles'>;
export const options = (rec: Record<string, string>, first?: { value: string; label: string }) =>
  [...(first ? [first] : []), ...Object.entries(rec).map(([value, label]) => ({ value, label }))];

/** The state when a switch is off: no request is made for member data. */
export function SwitchedOff({ title, text }: { title: string; text: string }) {
  return (
    <Card>
      <Text style={s.h}>{title}</Text>
      <Text style={s.body}>{text}</Text>
    </Card>
  );
}

/** Runs a console action with a busy flag; shows the result or the server's reason. */
export function useAct() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async <T,>(fn: () => Promise<T>, done?: string): Promise<T | null> => {
    setBusy(true);
    try {
      const r = await fn();
      if (done) toast.show(done);
      return r;
    } catch (e) {
      toast.show(errorMessage(e), 'error');
      return null;
    } finally { setBusy(false); }
  };
  return { busy, run };
}

/** A labelled line of plain text (label left, value right on wide screens, stacked on phones). */
export function Line({ label, value, last, tone }: { label: string; value?: string | null; last?: boolean; tone?: 'danger' | 'muted' }) {
  return (
    <View style={[s.line, last && { borderBottomWidth: 0 }]}>
      <Text style={s.lineLabel}>{label}</Text>
      <Text style={[s.lineValue, tone === 'danger' && { color: colors.danger }, tone === 'muted' && { color: colors.muted }]} selectable>{value || '—'}</Text>
    </View>
  );
}

export function Gap({ text }: { text: string }) {
  return <InfoNote icon="time-outline" tone="amber" text={text} />;
}

export const s = StyleSheet.create({
  h: { fontFamily: fonts.semibold, fontSize: 15.5, color: colors.text, marginBottom: 6 },
  h2: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.text, marginTop: space.md, marginBottom: 6 },
  body: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.textSoft },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  strong: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  priority: { fontFamily: fonts.semibold, fontSize: 12.5 },
  link: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primaryText },
  row: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border, gap: 3 },
  rowHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  line: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  lineLabel: { flexBasis: 180, flexGrow: 0, fontFamily: fonts.medium, fontSize: 12.5, color: colors.muted },
  lineValue: { flex: 1, minWidth: 160, fontFamily: fonts.regular, fontSize: 13.5, color: colors.text },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: space.md },
  counts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  count: { flexGrow: 1, flexBasis: 120, paddingVertical: 10, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.surface },
  countNum: { fontFamily: fonts.bold, fontSize: 20, color: colors.text },
  countLabel: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'flex-start' },
  filter: { flexBasis: 180, flexGrow: 1, minWidth: 150 },
  message: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: 4 },
  marked: { borderColor: colors.danger, backgroundColor: colors.dangerSoft },
  mono: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted },
});

export const ID_RE = /^[0-9a-f]{24}$/;
export const REF_RE = /^F-[2-9A-HJ-NP-Z]{6}$/;
/** A typed YYYY-MM-DD as the start of that day in India time; anything incomplete is left out of the query. */
export function istDay(v?: string | null) {
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? `${v}T00:00:00.000+05:30` : undefined;
}

/**
 * "Show more" on top of a first page that useLoad holds. Extra pages belong to the first page they were
 * loaded after, so a new first page (other filters, a reload) starts again without an effect.
 */
export function useMore<T, C = string>(base: { items: T[]; next: C | null } | null | undefined) {
  const [extra, setExtra] = useState<{ base: unknown; items: T[]; next: C | null } | null>(null);
  const cur = extra && extra.base === base ? extra : null;
  const items = [...(base?.items || []), ...(cur?.items || [])];
  const next = cur ? cur.next : (base?.next ?? null);
  const add = (p: { items: T[]; next: C | null }) => setExtra({ base, items: [...(cur?.items || []), ...p.items], next: p.next });
  return { items, next, add };
}

/**
 * Opening a record in place of a long list: on the web, bring its top into view (the console's scroll area
 * stays where the list was otherwise). Attach the returned ref to the record's first element.
 */
export function useTopOnOpen() {
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = ref.current as unknown as { scrollIntoView?: (o: object) => void } | null;
    node?.scrollIntoView?.({ block: 'start' });
  }, []);
  return ref;
}
