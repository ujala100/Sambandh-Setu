import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Animated, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextInputProps } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fonts, radius, shadow, space, TintName } from '../theme';
import { useLayout } from '../hooks/useLayout';
import { Button } from './Button';
import type { IconName } from './Basics';

const webInput: any = Platform.OS === 'web' ? { outlineStyle: 'none' } : null;

/**
 * Bottom sheet on phones, centred dialog on desktop. `focusTitle`: on the web, focus moves to the
 * title when the sheet opens (the dialog already keeps focus inside it), so a screen reader starts there.
 */
export function Sheet({ visible, onClose, children, title, maxWidth = 460, focusTitle }: { visible: boolean; onClose: () => void; children: React.ReactNode; title?: string; maxWidth?: number; focusTitle?: boolean }) {
  const { wide } = useLayout();
  const titleRef = useRef<any>(null);
  useEffect(() => {
    if (!visible || !focusTitle || Platform.OS !== 'web') return;
    const t = setTimeout(() => titleRef.current?.focus?.(), 60);
    return () => clearTimeout(t);
  }, [visible, focusTitle]);
  return (
    <Modal visible={visible} transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={onClose}>
      <View style={[styles.backdrop, wide ? styles.center : styles.bottom]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, wide ? [styles.dialog, { maxWidth }] : styles.bottomSheet]} accessibilityViewIsModal>
          {title ? (
            <View style={styles.sheetHead}>
              <Text ref={titleRef} style={styles.sheetTitle} {...(focusTitle ? ({ accessibilityRole: 'header', tabIndex: -1 } as any) : null)}>{title}</Text>
              <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} style={styles.close}><Ionicons name="close" size={22} color={colors.muted} /></Pressable>
            </View>
          ) : null}
          {children}
        </View>
      </View>
    </Modal>
  );
}

export type SelectOption = { value: string; label: string; description?: string; group?: string };

const foldText = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * A list to choose one option from. With `searchable` (or a `search` function) a search box sits on
 * top; `search` returns the options for what was typed and whether more were left out. Options with
 * a `group` get a heading where the group changes. `allowCustom` lets the member type their own
 * value, starting from what they searched for.
 */
export function SelectSheet({ visible, title, options, value, onSelect, onClose, allowCustom = false, customLabel = 'Enter manually', customPlaceholder = 'Enter a value', customKeyboardType, customMaxLength, searchable = false, searchPlaceholder = 'Search', search, footnote }: {
  visible: boolean; title: string; options: SelectOption[]; value: string; onSelect: (v: string) => void; onClose: () => void;
  allowCustom?: boolean; customLabel?: string; customPlaceholder?: string; customKeyboardType?: TextInputProps['keyboardType']; customMaxLength?: number;
  searchable?: boolean; searchPlaceholder?: string; search?: (query: string) => { options: SelectOption[]; more?: boolean }; footnote?: string;
}) {
  const [manualEntry, setManualEntry] = useState(false);
  const [manualValue, setManualValue] = useState(value);
  const [customFocused, setCustomFocused] = useState(false);
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const hasSearch = searchable || !!search;
  useEffect(() => {
    if (visible) {
      setManualEntry(false);
      setManualValue(value);
      setQuery('');
    }
  }, [visible, value]);

  const result = React.useMemo(() => {
    if (search) return search(query);
    const q = foldText(query.trim());
    if (!q) return { options, more: false };
    return { options: options.filter((o) => foldText(`${o.label} ${o.description || ''} ${o.group || ''}`).includes(q)), more: false };
  }, [search, query, options]);
  const shown = result.options;
  const startManual = () => { setManualValue(query.trim() || value); setManualEntry(true); };

  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      {hasSearch && !manualEntry ? (
        <View style={[styles.searchBox, searchFocused && styles.customInputFocused]}>
          <Ionicons name="search" size={17} color={colors.faint} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={searchPlaceholder}
            placeholderTextColor={colors.faint}
            autoFocus={Platform.OS === 'web'}
            autoCorrect={false}
            autoCapitalize="none"
            accessibilityLabel={searchPlaceholder}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            onSubmitEditing={() => { if (shown.length === 1) onSelect(shown[0].value); }}
            style={[styles.searchInput, webInput]}
          />
          {query ? <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8}><Ionicons name="close-circle" size={18} color={colors.faint} /></Pressable> : null}
        </View>
      ) : null}
      <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ paddingBottom: space.lg }} keyboardShouldPersistTaps="handled">
        {manualEntry ? (
          <View>
            <TextInput
              value={manualValue}
              onChangeText={setManualValue}
              placeholder={customPlaceholder}
              keyboardType={customKeyboardType}
              maxLength={customMaxLength}
              accessibilityLabel={customLabel}
              autoFocus={Platform.OS === 'web'}
              onFocus={() => setCustomFocused(true)}
              onBlur={() => setCustomFocused(false)}
              style={[styles.customInput, webInput, customFocused && styles.customInputFocused]}
            />
            <View style={{ flexDirection: 'row', gap: space.md, marginTop: space.lg }}>
              <View style={{ flex: 1 }}><Button title="Back to options" variant="ghost" size="sm" onPress={() => setManualEntry(false)} /></View>
              <View style={{ flex: 1 }}><Button title="Use value" size="sm" onPress={() => onSelect(manualValue.trim())} disabled={!manualValue.trim()} /></View>
            </View>
          </View>
        ) : (
          <>
            {shown.map((o, i) => {
              const on = o.value === value;
              const heading = o.group && o.group !== shown[i - 1]?.group ? o.group : null;
              return (
                <React.Fragment key={`${o.group || ''}|${o.value}`}>
                  {heading ? <Text style={styles.groupHeading} accessibilityRole="header">{heading}</Text> : null}
                  <Pressable onPress={() => onSelect(o.value)} accessibilityRole="radio" aria-checked={on}
                    style={({ hovered }: any) => [styles.option, on && { backgroundColor: colors.primarySoft }, hovered && !on && { backgroundColor: colors.primarySoft }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.optionText, on && { color: colors.primary, fontFamily: fonts.semibold }]}>{o.label}</Text>
                      {o.description ? <Text style={styles.optionDesc}>{o.description}</Text> : null}
                    </View>
                    {on ? <Ionicons name="checkmark" size={18} color={colors.primary} /> : null}
                  </Pressable>
                </React.Fragment>
              );
            })}
            {hasSearch && query.trim() && !shown.length ? <Text style={styles.searchNote} accessibilityLiveRegion="polite">Nothing matches "{query.trim()}".</Text> : null}
            {result.more ? <Text style={styles.searchNote}>Keep typing to narrow the list.</Text> : null}
            {allowCustom ? (
              <Pressable onPress={startManual} accessibilityRole="button"
                style={({ hovered }: any) => [styles.option, hovered && { backgroundColor: colors.primarySoft }]}>
                <View style={{ flex: 1 }}><Text style={styles.customOptionText}>{customLabel}</Text></View>
                <Ionicons name="create-outline" size={18} color={colors.primary} />
              </Pressable>
            ) : null}
            {footnote ? <Text style={styles.footnote}>{footnote}</Text> : null}
          </>
        )}
      </ScrollView>
    </Sheet>
  );
}

/** Confirmation dialog ("Remove Family Member?", "Unblock User?", "Delete conversation?"). */
export function ConfirmDialog({ visible, title, message, confirmLabel, cancelLabel = 'Cancel', onConfirm, onCancel, destructive, icon = 'alert-circle-outline', tint, busy }: {
  visible: boolean; title: string; message?: string; confirmLabel: string; cancelLabel?: string; onConfirm: () => void; onCancel: () => void; destructive?: boolean; icon?: IconName; tint?: TintName; busy?: boolean;
}) {
  const t = colors.tint[tint || (destructive ? 'red' : 'blue')];
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={[styles.backdrop, styles.center]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel="Cancel" />
        <View style={[styles.sheet, styles.dialog, { maxWidth: 400, alignItems: 'center' }]} accessibilityViewIsModal accessibilityRole="alert">
          <Pressable onPress={onCancel} style={[styles.close, { position: 'absolute', right: 12, top: 12 }]} accessibilityLabel="Close"><Ionicons name="close" size={20} color={colors.muted} /></Pressable>
          <View style={[styles.confirmIcon, { backgroundColor: t.bg }]}><Ionicons name={icon} size={26} color={t.fg} /></View>
          <Text style={styles.confirmTitle}>{title}</Text>
          {message ? <Text style={styles.confirmMsg}>{message}</Text> : null}
          <View style={{ alignSelf: 'stretch', gap: 10, marginTop: space.lg }}>
            <Button title={confirmLabel} variant={destructive ? 'danger' : 'primary'} onPress={onConfirm} loading={busy} />
            <Button title={cancelLabel} variant="ghost" onPress={onCancel} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ---------------- Toast ----------------

type ToastCtx = { show: (message: string, tone?: 'success' | 'error' | 'info') => void };
const ToastContext = createContext<ToastCtx>({ show: () => {} });
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<{ message: string; tone: string } | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const timer = useRef<any>(null);
  const show = useCallback((message: string, tone: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, tone });
    Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: Platform.OS !== 'web' }).start();
    clearTimeout(timer.current);
    timer.current = setTimeout(() => Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: Platform.OS !== 'web' }).start(() => setToast(null)), 2600);
  }, [opacity]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      {toast ? (
        <Animated.View pointerEvents="none" style={[styles.toastWrap, { opacity }]} accessibilityLiveRegion="polite">
          <View style={[styles.toast, toast.tone === 'error' && { backgroundColor: '#7F1D1D' }]}>
            <Ionicons name={toast.tone === 'error' ? 'alert-circle' : toast.tone === 'info' ? 'information-circle' : 'checkmark-circle'} size={18} color="#fff" />
            <Text style={styles.toastText}>{toast.message}</Text>
          </View>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay },
  center: { alignItems: 'center', justifyContent: 'center', padding: space.lg },
  bottom: { justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, ...shadow.modal },
  dialog: { width: '100%' as any, borderRadius: radius.lg, padding: space.xl },
  bottomSheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: space.lg, paddingBottom: space.xxl },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md },
  sheetTitle: { fontFamily: fonts.bold, fontSize: 18, color: colors.text, flex: 1 },
  close: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18 },
  option: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 12, borderRadius: radius.sm },
  optionText: { fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  optionDesc: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted, marginTop: 2 },
  customOptionText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 46, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, backgroundColor: colors.surface, paddingHorizontal: 12, marginBottom: space.sm },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.text, paddingVertical: 10 },
  searchNote: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted, paddingHorizontal: 12, paddingVertical: 10 },
  groupHeading: { fontFamily: fonts.semibold, fontSize: 13, color: colors.muted, paddingHorizontal: 12, paddingTop: 14, paddingBottom: 6 },
  footnote: { fontFamily: fonts.regular, fontSize: 11.5, color: colors.faint, paddingHorizontal: 12, paddingTop: 10 },
  customInput: { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, backgroundColor: colors.surface, paddingHorizontal: 14, fontFamily: fonts.regular, fontSize: 15, color: colors.text },
  customInputFocused: { borderColor: colors.primary, borderWidth: 1.5 },
  confirmIcon: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', marginBottom: space.md },
  confirmTitle: { fontFamily: fonts.bold, fontSize: 19, color: colors.text, textAlign: 'center' },
  confirmMsg: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.muted, textAlign: 'center', marginTop: 8 },
  toastWrap: { position: 'absolute', left: 0, right: 0, bottom: 110, alignItems: 'center', paddingHorizontal: 16 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.navy, borderRadius: radius.pill, paddingHorizontal: 18, paddingVertical: 12, maxWidth: 520, ...shadow.elevated },
  toastText: { fontFamily: fonts.medium, fontSize: 14, color: '#fff', flexShrink: 1 },
});
