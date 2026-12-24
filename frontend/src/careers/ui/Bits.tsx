import React, { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, StyleProp, StyleSheet, Text, TextInput, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Link } from '@react-navigation/native';
import { colors, fonts, radius, shadow, space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { Button, EmptyState, IconName, SelectField, TextField } from '../../ui';
import { ApiError } from '../api';
import { formatLocations, formatPay, publicStatusKey, toneFor } from '../format';
import type { RoleCard as RoleCardT } from '../types';

export { Pager } from '../../components/Pager';
export { EmptyState, ErrorState, Loading, Skeleton, SkeletonList, TextField, Button, Card, Txt, InfoNote } from '../../ui';

const webInput: any = Platform.OS === 'web' ? { outlineStyle: 'none' } : null;

// ---------------- Errors ----------------

/** The message for one field from an API validation error (details[].field), or undefined. */
export const fieldError = (error: unknown, field: string) => {
  if (!(error instanceof ApiError)) return undefined;
  const d = error.details?.find((x: any) => x?.field === field || (typeof x?.field === 'string' && x.field.startsWith(`${field}.`)));
  return d ? (d.message || error.message) : undefined;
};
export const isCode = (error: unknown, ...codes: string[]) => error instanceof ApiError && codes.includes(error.code);
/** The careers feature is switched off (403 FEATURE_OFF). */
export const isPaused = (error: unknown) => isCode(error, 'FEATURE_OFF');

// ---------------- Status and pay ----------------

export function StatusPill({ status, label, kind = 'role', style }: { status: string; label?: string; kind?: 'role' | 'application'; style?: StyleProp<ViewStyle> }) {
  const key = kind === 'role' ? publicStatusKey(status, label) : status;
  const t = toneFor(key, kind);
  return (
    <View style={[styles.pill, { backgroundColor: t.bg, borderColor: t.border }, style]} accessibilityLabel={`Status: ${label || status}`}>
      <View style={[styles.pillDot, { backgroundColor: t.fg }]} />
      <Text style={[styles.pillText, { color: t.fg }]} numberOfLines={1}>{label || status}</Text>
    </View>
  );
}

/** Approved public pay, or exactly "Compensation shared during the hiring process". */
export function PayText({ pay, country, style }: { pay: RoleCardT['pay'] | null | undefined; country?: string; style?: any }) {
  const shown = !!pay?.shown && !!pay.ranges.length;
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 6 }, style]}>
      <Ionicons name="cash-outline" size={15} color={shown ? colors.success : colors.muted} />
      <Text style={[styles.meta, shown && { color: colors.text, fontFamily: fonts.semibold }]}>{formatPay(pay, country)}</Text>
    </View>
  );
}

export function MetaLine({ icon, text, style }: { icon: IconName; text?: string | null; style?: any }) {
  if (!text) return null;
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 }, style]}>
      <Ionicons name={icon} size={15} color={colors.muted} />
      <Text style={styles.meta} numberOfLines={1}>{text}</Text>
    </View>
  );
}

// ---------------- Role card ----------------

/** A public role in a list. `selected` highlights it in the desktop split view. */
export function RoleCard({ role, onPress, selected, saved, onToggleSave, compact }: {
  role: RoleCardT; onPress?: () => void; selected?: boolean; saved?: boolean; onToggleSave?: () => void; compact?: boolean;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={`${role.title}, ${role.family.name}, ${formatLocations(role.locations)}`} accessibilityState={{ selected: !!selected }}
      style={({ hovered, pressed }: any) => [styles.card, selected && styles.cardOn, (hovered || pressed) && !selected && styles.cardHover]}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.sm }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.cardTitle} numberOfLines={2}>{role.title}</Text>
          <Text style={styles.cardSub} numberOfLines={1}>{[role.family.name, role.team].filter(Boolean).join(' · ')}{role.partner ? ` · with ${role.partner}` : ''}</Text>
        </View>
        {onToggleSave ? (
          <Pressable onPress={onToggleSave} hitSlop={8} accessibilityRole="button" accessibilityLabel={saved ? `Remove ${role.title} from saved roles` : `Save ${role.title}`} style={styles.saveBtn}>
            <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={19} color={colors.primary} />
          </Pressable>
        ) : null}
      </View>
      <View style={{ gap: 4, marginTop: space.sm }}>
        <MetaLine icon="location-outline" text={formatLocations(role.locations)} />
        <MetaLine icon="briefcase-outline" text={[role.workModeName, role.employmentTypeName, role.levelName].filter(Boolean).join(' · ')} />
        <PayText pay={role.pay} />
      </View>
      {!compact && role.summary ? <Text style={styles.cardSummary} numberOfLines={2}>{role.summary}</Text> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm, flexWrap: 'wrap' }}>
        <StatusPill status={role.status} label={role.statusName} />
        {role.deadline ? <Text style={styles.caption}>Apply by {new Date(`${role.deadline}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</Text> : null}
      </View>
    </Pressable>
  );
}

// ---------------- Inputs ----------------

export type Option = { value: string; label: string; description?: string };

/** Accessible picker: a button that opens a list (sheet on phones, dialog on desktop). */
export function Select({ label, value, options, onChange, placeholder = 'Any', required, optional, error, style }: {
  label?: string; value: string; options: Option[]; onChange: (v: string) => void; placeholder?: string; required?: boolean; optional?: boolean; error?: string | null; style?: any;
}) {
  return <View style={style}><SelectField label={label} value={value} options={options} onChange={onChange} placeholder={placeholder} required={required} optional={optional} error={error} /></View>;
}

/** Chips that filter a list. With `multi`, value is a comma-separated list of keys. */
export function FilterChips({ options, value, onChange, multi, label }: { options: { key: string; label: string; count?: number }[]; value: string; onChange: (v: string) => void; multi?: boolean; label?: string }) {
  const selected = multi ? value.split(',').filter(Boolean) : [value];
  const toggle = (k: string) => {
    if (!multi) return onChange(k === value ? '' : k);
    const next = selected.includes(k) ? selected.filter((x) => x !== k) : [...selected, k];
    onChange(next.join(','));
  };
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} accessibilityLabel={label} accessibilityRole={'radiogroup' as any}>
      {options.map((o) => {
        const on = selected.includes(o.key);
        return (
          <Pressable key={o.key} onPress={() => toggle(o.key)} accessibilityRole={multi ? 'checkbox' : 'radio'} accessibilityState={multi ? { checked: on } : { selected: on }}
            style={({ hovered }: any) => [styles.chip, on && styles.chipOn, hovered && !on && { borderColor: colors.primaryLine }]}>
            <Text style={[styles.chipText, on && { color: '#fff' }]}>{o.label}{o.count != null ? ` (${o.count})` : ''}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SearchBar({ value, onChangeText, onSubmit, placeholder = 'Search roles, skills or teams', label = 'Search', style, buttonLabel = 'Search' }: {
  value: string; onChangeText: (v: string) => void; onSubmit: () => void; placeholder?: string; label?: string; style?: any; buttonLabel?: string;
}) {
  return (
    <View style={[styles.search, style]} accessibilityRole="search">
      <Ionicons name="search" size={18} color={colors.muted} />
      <TextInput value={value} onChangeText={onChangeText} onSubmitEditing={onSubmit} placeholder={placeholder} placeholderTextColor={colors.faint}
        accessibilityLabel={label} returnKeyType="search" style={[styles.searchInput, webInput]} />
      {value ? <Pressable onPress={() => { onChangeText(''); }} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8}><Ionicons name="close-circle" size={18} color={colors.faint} /></Pressable> : null}
      <Pressable onPress={onSubmit} accessibilityRole="button" accessibilityLabel={buttonLabel} style={({ hovered }: any) => [styles.searchBtn, hovered && { backgroundColor: colors.primaryHover }]}>
        <Text style={styles.searchBtnText}>{buttonLabel}</Text>
      </Pressable>
    </View>
  );
}

// ---------------- Layout pieces ----------------

export function Section({ title, subtitle, action, children, style, id }: { title?: string; subtitle?: string; action?: React.ReactNode; children?: React.ReactNode; style?: any; id?: string }) {
  return (
    <View style={[{ marginBottom: space.xl }, style]} nativeID={id}>
      {title || action ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: subtitle ? 4 : space.md }}>
          {title ? <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text> : <View style={{ flex: 1 }} />}
          {action}
        </View>
      ) : null}
      {subtitle ? <Text style={[styles.meta, { marginBottom: space.md }]}>{subtitle}</Text> : null}
      {children}
    </View>
  );
}

export function Panel({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.panel, style]}>{children}</View>;
}

export function BulletList({ items, icon = 'ellipse', color = colors.primary }: { items: string[]; icon?: IconName; color?: string }) {
  if (!items?.length) return null;
  return (
    <View style={{ gap: 8 }}>
      {items.map((t, i) => (
        <View key={`${i}-${t}`} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          <Ionicons name={icon} size={icon === 'ellipse' ? 7 : 16} color={color} style={{ marginTop: icon === 'ellipse' ? 8 : 3 }} />
          <Text style={[styles.body, { flex: 1 }]}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

export function KeyValueList({ items, style }: { items: { label: string; value?: React.ReactNode }[]; style?: any }) {
  const shown = items.filter((i) => i.value !== undefined && i.value !== null && i.value !== '');
  const { tablet } = useLayout();
  return (
    <View style={[{ gap: 10 }, style]}>
      {shown.map((i) => (
        <View key={i.label} style={{ flexDirection: tablet ? 'row' : 'column', gap: tablet ? space.md : 2 }}>
          <Text style={[styles.kvLabel, tablet && { width: 180 }]}>{i.label}</Text>
          {typeof i.value === 'string' || typeof i.value === 'number' ? <Text style={[styles.body, { flex: 1, color: colors.text }]}>{i.value}</Text> : <View style={{ flex: 1 }}>{i.value}</View>}
        </View>
      ))}
    </View>
  );
}

export function Timeline({ items }: { items: { title: string; at?: string | null; note?: string; by?: string; tone?: 'done' | 'current' | 'muted' }[] }) {
  return (
    <View accessibilityRole="list">
      {items.map((it, i) => (
        <View key={`${i}-${it.title}`} style={{ flexDirection: 'row', gap: space.md }} accessibilityRole={'listitem' as any}>
          <View style={{ alignItems: 'center', width: 16 }}>
            <View style={[styles.tlDot, it.tone === 'current' && { backgroundColor: colors.primary, borderColor: colors.primary }, it.tone === 'muted' && { backgroundColor: '#fff' }]} />
            {i < items.length - 1 ? <View style={styles.tlLine} /> : null}
          </View>
          <View style={{ flex: 1, paddingBottom: space.lg }}>
            <Text style={styles.tlTitle}>{it.title}</Text>
            {it.at || it.by ? <Text style={styles.caption}>{[it.at ? new Date(it.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '', it.by].filter(Boolean).join(' · ')}</Text> : null}
            {it.note ? <Text style={[styles.body, { marginTop: 4 }]}>{it.note}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

const BANNER = {
  info: { bg: colors.primarySoft, line: colors.primaryLine, fg: colors.primaryText, icon: 'information-circle-outline' },
  success: { bg: colors.successSoft, line: '#D3E5D6', fg: colors.success, icon: 'checkmark-circle-outline' },
  warning: { bg: colors.warningSoft, line: '#F1DDBB', fg: '#7A5418', icon: 'alert-circle-outline' },
  error: { bg: colors.dangerSoft, line: '#F3C9C9', fg: colors.danger, icon: 'close-circle-outline' },
} as const;

export function Banner({ tone = 'info', title, text, action, onAction, style, children }: { tone?: keyof typeof BANNER; title?: string; text?: string; action?: string; onAction?: () => void; style?: any; children?: React.ReactNode }) {
  const t = BANNER[tone];
  return (
    <View style={[styles.banner, { backgroundColor: t.bg, borderColor: t.line }, style]} accessibilityRole={tone === 'error' ? 'alert' : undefined} accessibilityLiveRegion="polite">
      <Ionicons name={t.icon as IconName} size={20} color={t.fg} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: 2 }}>
        {title ? <Text style={[styles.bannerTitle, { color: t.fg }]}>{title}</Text> : null}
        {text ? <Text style={styles.body}>{text}</Text> : null}
        {children}
      </View>
      {action && onAction ? <Button title={action} size="sm" variant="outline" full={false} onPress={onAction} /> : null}
    </View>
  );
}

/** A responsive row for console lists: one line on desktop, stacked on phones. */
export function DataRow({ title, subtitle, meta, right, onPress, selected, left, accessibilityLabel }: {
  title: string; subtitle?: string; meta?: React.ReactNode; right?: React.ReactNode; onPress?: () => void; selected?: boolean; left?: React.ReactNode; accessibilityLabel?: string;
}) {
  const { tablet } = useLayout();
  const body = (
    <>
      {left}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.rowTitle} numberOfLines={2}>{title}</Text>
        {subtitle ? <Text style={styles.caption} numberOfLines={2}>{subtitle}</Text> : null}
        {!tablet && meta ? <View style={{ marginTop: 6 }}>{meta}</View> : null}
      </View>
      {tablet && meta ? <View style={{ flexShrink: 0, maxWidth: '45%' as any }}>{meta}</View> : null}
      {right}
      {onPress ? <Ionicons name="chevron-forward" size={18} color={colors.faint} /> : null}
    </>
  );
  if (!onPress) return <View style={[styles.row, selected && styles.rowOn]}>{body}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel || title} style={({ hovered }: any) => [styles.row, selected && styles.rowOn, hovered && !selected && { backgroundColor: '#FFFFFF' }]}>
      {body}
    </Pressable>
  );
}

/**
 * Confirmation with a note. `required` (or minLength) makes the note mandatory, as the API does for
 * pausing, declining, suspending and similar steps.
 */
export function NoteDialog({ visible, title, message, confirmLabel, noteLabel = 'Note', placeholder, required, minLength = 0, destructive, busy, error, onConfirm, onCancel, initial = '', children }: {
  visible: boolean; title: string; message?: string; confirmLabel: string; noteLabel?: string; placeholder?: string; required?: boolean; minLength?: number;
  destructive?: boolean; busy?: boolean; error?: string | null; onConfirm: (note: string) => void; onCancel: () => void; initial?: string; children?: React.ReactNode;
}) {
  const [note, setNote] = useState(initial);
  useEffect(() => { if (visible) setNote(initial); }, [visible, initial]);
  const min = Math.max(minLength, required ? 1 : 0);
  const short = note.trim().length < min;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel="Cancel" />
        <View style={styles.dialog} accessibilityViewIsModal>
          <Text style={styles.dialogTitle} accessibilityRole="header">{title}</Text>
          {message ? <Text style={[styles.body, { marginBottom: space.md }]}>{message}</Text> : null}
          {children}
          <TextField label={noteLabel} required={min > 0} optional={min === 0} value={note} onChangeText={setNote} placeholder={placeholder} multiline
            helper={min > 1 ? `At least ${min} characters` : undefined} error={error || undefined} />
          <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <Button title="Cancel" variant="ghost" full={false} onPress={onCancel} />
            <Button title={confirmLabel} variant={destructive ? 'danger' : 'primary'} full={false} loading={busy} disabled={short} onPress={() => onConfirm(note.trim())} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** The careers section is switched off by the team (feature flag). */
export function Paused({ style }: { style?: any }) {
  return (
    <EmptyState icon="pause-circle-outline" tint="amber" style={style} title="Careers is paused right now"
      text="The careers pages are temporarily unavailable. Applications you have already sent are safe. Please come back later." />
  );
}

/** A link with a real address on the web (good for sharing and search) that navigates in the app. */
export function NavLink({ screen, params, children, style, accessibilityLabel }: { screen: string; params?: Record<string, unknown>; children: React.ReactNode; style?: any; accessibilityLabel?: string }) {
  const target: any = { screen, params };
  return <Link {...target} style={style} accessibilityLabel={accessibilityLabel}>{children}</Link>;
}

export const careersStyles = StyleSheet.create({
  h1: { fontFamily: fonts.display, fontSize: 34, lineHeight: 42, color: colors.navy },
  h2: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 30, color: colors.text },
  h3: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 24, color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 23, color: colors.textSoft },
  meta: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19, color: colors.muted },
  caption: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  label: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, color: colors.textSoft },
  link: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primaryText },
});

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  pillDot: { width: 7, height: 7, borderRadius: 4 },
  pillText: { fontFamily: fonts.semibold, fontSize: 12 },
  meta: careersStyles.meta,
  caption: careersStyles.caption,
  body: careersStyles.body,
  card: { backgroundColor: colors.surface, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, padding: space.lg },
  cardOn: { borderColor: colors.primary, backgroundColor: '#FFFFFF', ...shadow.card },
  cardHover: { borderColor: colors.primaryLine, backgroundColor: '#FFFFFF' },
  cardTitle: { fontFamily: fonts.semibold, fontSize: 16.5, lineHeight: 22, color: colors.text },
  cardSub: { fontFamily: fonts.medium, fontSize: 13.5, color: colors.primaryText, marginTop: 2 },
  cardSummary: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.textSoft, marginTop: space.sm },
  saveBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
  chip: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontFamily: fonts.medium, fontSize: 13.5, color: colors.text },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, paddingLeft: 14, paddingRight: 5, minHeight: 50 },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.text, minHeight: 44 },
  searchBtn: { backgroundColor: colors.primary, borderRadius: 8, paddingHorizontal: 16, minHeight: 40, justifyContent: 'center' },
  searchBtnText: { fontFamily: fonts.semibold, fontSize: 14, color: '#fff' },
  sectionTitle: { flex: 1, fontFamily: fonts.bold, fontSize: 19, lineHeight: 26, color: colors.text },
  panel: { backgroundColor: colors.surface, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, padding: space.lg },
  kvLabel: { fontFamily: fonts.semibold, fontSize: 13.5, lineHeight: 21, color: colors.muted },
  tlDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: colors.mint, backgroundColor: colors.mint, marginTop: 4 },
  tlLine: { flex: 1, width: 2, backgroundColor: colors.border, marginTop: 2 },
  tlTitle: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  banner: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderWidth: 1, borderRadius: radius.card, padding: space.md },
  bannerTitle: { fontFamily: fonts.semibold, fontSize: 14.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface, minHeight: 56 },
  rowOn: { backgroundColor: colors.primarySoft },
  rowTitle: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  backdrop: { flex: 1, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center', padding: space.lg },
  dialog: { width: '100%', maxWidth: 480, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.xl, ...shadow.modal },
  dialogTitle: { fontFamily: fonts.bold, fontSize: 19, color: colors.text, marginBottom: space.sm },
});
