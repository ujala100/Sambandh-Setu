import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fonts, radius } from '../theme';
import { useLayout } from '../hooks/useLayout';

/**
 * Page numbers to show for `page` of `total`: the first and last page and `around` pages either
 * side of the current one. `null` marks a gap ("…"); a gap of a single page shows that page instead.
 */
export function pageWindow(page: number, total: number, around = 1): (number | null)[] {
  const keep = new Set<number>([1, total]);
  for (let n = page - around; n <= page + around; n++) if (n >= 1 && n <= total) keep.add(n);
  const sorted = [...keep].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((n, i) => {
    const prev = sorted[i - 1];
    if (prev !== undefined && n - prev === 2) out.push(prev + 1);
    else if (prev !== undefined && n - prev > 2) out.push(null);
    out.push(n);
  });
  return out;
}

function Step({ icon, text, onPress, disabled, showText }: { icon: 'chevron-back' | 'chevron-forward'; text: string; onPress: () => void; disabled: boolean; showText: boolean }) {
  const back = icon === 'chevron-back';
  return (
    <Pressable onPress={disabled ? undefined : onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={`${text} page`} accessibilityState={{ disabled }}
      style={({ hovered }: any) => [styles.step, hovered && !disabled && { borderColor: colors.primaryLine }, disabled && { opacity: 0.45 }]}>
      {back ? <Ionicons name={icon} size={16} color={colors.text} /> : null}
      {showText ? <Text style={styles.stepText}>{text}</Text> : null}
      {!back ? <Ionicons name={icon} size={16} color={colors.text} /> : null}
    </Pressable>
  );
}

/**
 * Previous / next with windowed page numbers on wide screens ("1 … 4 5 6 … 20"), and
 * "Page 5 of 20" between previous and next on phones. Works for any number of pages.
 */
export function Pager({ page, totalPages, onChange, label = 'Pages' }: { page: number; totalPages: number; onChange: (page: number) => void; label?: string }) {
  const { wide } = useLayout();
  if (totalPages <= 1) return null;
  const current = Math.min(Math.max(1, page), totalPages);
  const go = (n: number) => { if (n >= 1 && n <= totalPages && n !== current) onChange(n); };
  return (
    <View style={styles.pager} role="navigation" accessibilityLabel={label}>
      <Step icon="chevron-back" text="Previous" onPress={() => go(current - 1)} disabled={current <= 1} showText={!wide} />
      {wide ? pageWindow(current, totalPages).map((n, i) => (n === null ? (
        <Text key={`gap${i}`} style={styles.gap} accessibilityElementsHidden importantForAccessibility="no">…</Text>
      ) : (
        <Pressable key={n} onPress={() => go(n)} accessibilityRole="button" accessibilityLabel={n === current ? `Page ${n}, current page` : `Page ${n}`} accessibilityState={{ selected: n === current }}
          style={({ hovered }: any) => [styles.page, n === current && styles.pageOn, hovered && n !== current && { borderColor: colors.primaryLine }]}>
          <Text style={[styles.pageText, n === current && { color: '#fff' }]}>{n}</Text>
        </Pressable>
      ))) : (
        <Text style={styles.count} accessibilityLiveRegion="polite">Page {current} of {totalPages}</Text>
      )}
      <Step icon="chevron-forward" text="Next" onPress={() => go(current + 1)} disabled={current >= totalPages} showText={!wide} />
    </View>
  );
}

const styles = StyleSheet.create({
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' },
  step: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 44, minHeight: 44, paddingHorizontal: 10, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff', justifyContent: 'center' },
  stepText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  page: { minWidth: 44, height: 44, paddingHorizontal: 6, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  pageOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  pageText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  gap: { fontFamily: fonts.semibold, fontSize: 13, color: colors.muted, paddingHorizontal: 2 },
  count: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSoft, paddingHorizontal: 8 },
});
