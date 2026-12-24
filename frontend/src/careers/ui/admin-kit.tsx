/**
 * Small pieces shared by the hiring console's admin pages (imports, team, partners, listing reports,
 * privacy, audit log, settings). Presentation only, apart from loadStaffMeta (one cached GET /hiring/meta).
 */
import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { colors, fonts, radius, shadow, space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { EmptyState, IconName } from '../../ui';
import { ApiError, errorMessage, Hiring } from '../api';
import type { HiringPermission, StaffMe, StaffMeta } from '../types';
import { fieldError } from './Bits';

let metaRequest: Promise<StaffMeta> | null = null;
/** The staff catalogue (partner kinds, countries, regions, report reasons, role statuses), loaded once per session. */
export const loadStaffMeta = () => {
  if (!metaRequest) metaRequest = Hiring.meta().catch((e) => { metaRequest = null; throw e; });
  return metaRequest;
};

/**
 * The message to show above a form's buttons: null when the error belongs to one of the form's
 * fields (fieldError shows it next to that field), otherwise the error's message.
 */
export const formError = (error: unknown, fields: string[]) => {
  if (!error) return null;
  if (error instanceof ApiError && fields.some((f) => fieldError(error, f))) return null;
  return errorMessage(error);
};

/** True when the signed-in person's hiring role holds the permission. */
export const holds = (staff: StaffMe, permission: HiringPermission) => staff.permissions.includes(permission);

/** The readable name of a permission, as the API words it. */
export const permissionName = (staff: StaffMe, permission: HiringPermission) => staff.permissionNames?.[permission] || permission;

/** Shown instead of a page when the person's hiring role lacks the permission the page needs. */
export function NoAccess({ staff, permissions, title = 'Your hiring role does not include this page' }: { staff: StaffMe; permissions: HiringPermission[]; title?: string }) {
  const names = permissions.map((p) => `"${permissionName(staff, p)}"`).join(' or ');
  return (
    <EmptyState icon="lock-closed-outline" tint="slate" title={title}
      text={`It needs the permission ${names}. You are signed in as ${staff.actor.roleName}. A hiring administrator can change your hiring role.`} />
  );
}

// ---------------- Badges and counts ----------------

export type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'info' | 'muted';
const TONES: Record<Tone, { fg: string; bg: string; line: string }> = {
  neutral: { fg: colors.textSoft, bg: '#F1EEE8', line: colors.border },
  good: { fg: colors.success, bg: colors.successSoft, line: '#D3E5D6' },
  warn: { fg: '#7A5418', bg: colors.warningSoft, line: '#EED9B5' },
  bad: { fg: '#963C3C', bg: colors.dangerSoft, line: '#F3C9C9' },
  info: { fg: colors.primaryText, bg: colors.primarySoft, line: colors.primaryLine },
  muted: { fg: colors.muted, bg: colors.bg, line: colors.border },
};
export const toneColor = (tone: Tone) => TONES[tone].fg;

export function Badge({ label, tone = 'neutral', icon }: { label: string; tone?: Tone; icon?: IconName }) {
  const t = TONES[tone];
  return (
    <View style={[s.badge, { backgroundColor: t.bg, borderColor: t.line }]}>
      {icon ? <Ionicons name={icon} size={12} color={t.fg} /> : null}
      <Text style={[s.badgeText, { color: t.fg }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

/** A wrapping row of badges or small controls. */
export function Inline({ children, gap = 6, style }: { children: React.ReactNode; gap?: number; style?: any }) {
  return <View style={[{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Stat({ label, value, tone = 'neutral', hint }: { label: string; value: number | string; tone?: Tone; hint?: string }) {
  return (
    <View style={s.stat} accessible accessibilityLabel={`${label}: ${value}${hint ? `. ${hint}` : ''}`}>
      <Text style={[s.statValue, tone !== 'neutral' && { color: TONES[tone].fg }]}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
      {hint ? <Text style={s.statHint}>{hint}</Text> : null}
    </View>
  );
}

export function StatGrid({ children, style }: { children: React.ReactNode; style?: any }) {
  return <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }, style]}>{children}</View>;
}

// ---------------- Lists and tables ----------------

/** A bordered box for DataRow lists (the last row's line closes the box). */
export function RowList({ children, label, style }: { children: React.ReactNode; label?: string; style?: any }) {
  return <View style={[s.rowList, style]} role="list" accessibilityLabel={label}>{children}</View>;
}

export type TableColumn<T> = { key: string; label: string; flex?: number; width?: number; render: (row: T, index: number) => React.ReactNode };

const cell = (v: React.ReactNode) => (typeof v === 'string' || typeof v === 'number' ? <Text style={s.td}>{v}</Text> : v);

/**
 * A table on tablets and desktops; on phones every row becomes a card of label and value pairs.
 * `stackBelow: 'wide'` keeps cards until the desktop layout (for tables inside a narrow pane).
 */
export function Table<T>({ columns, rows, rowKey, label, stackBelow = 'tablet' }: {
  columns: TableColumn<T>[]; rows: T[]; rowKey: (row: T, index: number) => string; label: string; stackBelow?: 'tablet' | 'wide';
}) {
  const { tablet, wide } = useLayout();
  const asTable = stackBelow === 'wide' ? wide : tablet;
  const width = (c: TableColumn<T>) => (c.width ? { width: c.width, flexShrink: 0 } : { flex: c.flex ?? 1, minWidth: 0 });
  if (!asTable) {
    return (
      <View style={{ gap: space.sm }} role="list" accessibilityLabel={label}>
        {rows.map((r, i) => (
          <View key={rowKey(r, i)} style={s.card} role="listitem">
            {columns.map((c) => (
              <View key={c.key} style={{ marginBottom: 8 }}>
                <Text style={s.cardLabel}>{c.label}</Text>
                {cell(c.render(r, i))}
              </View>
            ))}
          </View>
        ))}
      </View>
    );
  }
  return (
    <View style={s.table} role="table" accessibilityLabel={label}>
      <View style={[s.tr, s.thead]} role="row">
        {columns.map((c) => <View key={c.key} style={width(c)} role="columnheader"><Text style={s.th}>{c.label}</Text></View>)}
      </View>
      {rows.map((r, i) => (
        <View key={rowKey(r, i)} style={[s.tr, i < rows.length - 1 && s.trLine]} role="row">
          {columns.map((c) => <View key={c.key} style={width(c)} role="cell">{cell(c.render(r, i))}</View>)}
        </View>
      ))}
    </View>
  );
}

/** Side by side on tablets and wider, stacked on phones (for form fields). */
export function Columns({ children, gap = space.md }: { children: React.ReactNode; gap?: number }) {
  const { tablet } = useLayout();
  const items = React.Children.toArray(children).filter(Boolean);
  if (!tablet) return <>{items}</>;
  return <View style={{ flexDirection: 'row', gap, alignItems: 'flex-start' }}>{items.map((c, i) => <View key={i} style={{ flex: 1, minWidth: 0 }}>{c}</View>)}</View>;
}

/** List and detail side by side on wide screens (1200 px and up); one at a time below that. */
export const useSplit = () => {
  const { wide, width } = useLayout();
  return wide && width >= 1200;
};

export function Split({ list, detail, showDetail, detailWidth = 460 }: { list: React.ReactNode; detail: React.ReactNode; showDetail: boolean; detailWidth?: number }) {
  const split = useSplit();
  if (!split) return <>{showDetail ? detail : list}</>;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.lg }}>
      <View style={{ flex: 1, minWidth: 0 }}>{list}</View>
      <View style={{ width: detailWidth, flexShrink: 0 }}>{detail}</View>
    </View>
  );
}

export function BackLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={label} style={s.back} hitSlop={6}>
      <Ionicons name="arrow-back" size={16} color={colors.primaryText} />
      <Text style={s.backText}>{label}</Text>
    </Pressable>
  );
}

// ---------------- Forms in a sheet ----------------

/**
 * A form in a bottom sheet on phones and a dialog on desktop. Scrolls when the form is long and moves
 * above the keyboard on iOS. Show one at a time: never open another dialog while this one is open.
 */
export function FormSheet({ visible, title, subtitle, onClose, children, footer, maxWidth = 580 }: {
  visible: boolean; title: string; subtitle?: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; maxWidth?: number;
}) {
  const { wide, height } = useLayout();
  return (
    <Modal visible={visible} transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[s.backdrop, wide ? s.center : s.bottom]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[s.sheet, wide ? [s.dialog, { maxWidth }] : s.bottomSheet, { maxHeight: Math.round(height * (wide ? 0.9 : 0.94)) }]} accessibilityViewIsModal>
          <View style={s.sheetHead}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.sheetTitle} accessibilityRole="header">{title}</Text>
              {subtitle ? <Text style={s.sheetSub}>{subtitle}</Text> : null}
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} style={s.close}>
              <Ionicons name="close" size={22} color={colors.muted} />
            </Pressable>
          </View>
          <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ paddingBottom: space.sm }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer ? <View style={s.sheetFoot}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Copies text to the clipboard. Resolves false when the device refused. */
export async function copyToClipboard(text: string) {
  try {
    await Clipboard.setStringAsync(text);
    return true;
  } catch {
    return false;
  }
}

const s = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 2, maxWidth: '100%' as any },
  badgeText: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 17 },
  stat: { flexGrow: 1, flexBasis: 140, minWidth: 130, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, paddingVertical: space.md, paddingHorizontal: space.lg },
  statValue: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, color: colors.text },
  statLabel: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, color: colors.textSoft },
  statHint: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: colors.muted, marginTop: 2 },
  rowList: { borderWidth: 1, borderBottomWidth: 0, borderColor: colors.border, borderRadius: radius.card, overflow: 'hidden', backgroundColor: colors.surface },
  table: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, overflow: 'hidden', backgroundColor: colors.surface },
  tr: { flexDirection: 'row', gap: space.md, paddingHorizontal: space.md, paddingVertical: 10, alignItems: 'flex-start' },
  thead: { backgroundColor: colors.bg, borderBottomWidth: 1, borderBottomColor: colors.border },
  trLine: { borderBottomWidth: 1, borderBottomColor: colors.border },
  th: { fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  td: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.text },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.md },
  cardLabel: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 17, color: colors.muted, marginBottom: 2 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 36, marginBottom: space.sm },
  backText: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.primaryText },
  backdrop: { flex: 1, backgroundColor: colors.overlay },
  center: { alignItems: 'center', justifyContent: 'center', padding: space.lg },
  bottom: { justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, ...shadow.modal },
  dialog: { width: '100%' as any, borderRadius: radius.lg, padding: space.xl },
  bottomSheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: space.lg, paddingBottom: space.xl },
  sheetHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, marginBottom: space.md },
  sheetTitle: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 25, color: colors.text },
  sheetSub: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.muted, marginTop: 2 },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20 },
  sheetFoot: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space.sm, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
});
