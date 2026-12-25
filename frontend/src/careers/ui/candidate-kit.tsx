/**
 * Small pieces shared by the candidate screens (dashboard, application, apply, sign-in):
 * a loader that keeps the raw API error (so a screen can tell "paused" or "not found" apart),
 * the public meta cache, the checks the API makes on phone numbers, links and time zones, and
 * the country and time zone fields.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { colors, fonts, radius, space } from '../../theme';
import { FieldLabel, Sheet, TextField, TextLink } from '../../ui';
import { ApiError, Careers } from '../api';
import type { Country, PublicMeta } from '../types';

const webInput: any = Platform.OS === 'web' ? { outlineStyle: 'none' } : null;

// ---------------- Loading ----------------

/**
 * Loads data for a screen. Unlike useLoad it keeps the error object itself, so screens can check
 * isPaused(error) or a 404. Reloads quietly when the screen comes back into focus.
 */
export function useResource<T>(loader: () => Promise<T>, deps: unknown[], enabled = true) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(enabled);
  const seq = useRef(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const load = useCallback(async (quiet = false) => {
    const id = ++seq.current;
    if (!quiet) setLoading(true);
    try {
      const d = await loaderRef.current();
      if (id !== seq.current) return;
      setData(d);
      setError(null);
    } catch (e) {
      if (id !== seq.current) return;
      setError(e);
    } finally {
      if (id === seq.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    if (enabled) load();
    else { seq.current += 1; setLoading(false); }
  }, [load, enabled]);

  const first = useRef(true);
  useFocusEffect(useCallback(() => {
    if (first.current) { first.current = false; return; }
    if (enabled) load(true);
  }, [load, enabled]));

  return { data, setData, error, loading, reload: () => load(true), retry: () => load(false) };
}

export type Resource<T> = ReturnType<typeof useResource<T>>;

export const isNotFound = (e: unknown) => e instanceof ApiError && e.status === 404;

let metaCache: Promise<PublicMeta> | null = null;
/** GET /careers/meta once per session (countries, sources, levels…). */
export function loadMeta() {
  if (!metaCache) metaCache = Careers.meta().catch((e) => { metaCache = null; throw e; });
  return metaCache;
}
export function useMeta() {
  const [meta, setMeta] = useState<PublicMeta | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    let live = true;
    loadMeta().then((m) => { if (live) setMeta(m); }).catch((e) => { if (live) setError(e); });
    return () => { live = false; };
  }, []);
  return { meta, error };
}

// ---------------- Checks the API makes (services/hiring/common.js, catalog.js) ----------------

export const deviceTimeZone = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; }
};

/** Same test as the API: a zone Intl accepts. Without Intl support the API decides. */
export const isTimeZone = (tz: string) => {
  if (!tz.trim()) return false;
  if (typeof Intl === 'undefined' || typeof Intl.DateTimeFormat !== 'function') return true;
  try { new Intl.DateTimeFormat('en', { timeZone: tz.trim() }); return true; } catch { return false; }
};

export const PHONE_HINT = 'Include the country code, for example +91 98765 43210.';
export const PHONE_ERROR = 'Enter the phone number with its country code, for example +91 98765 43210';
const normalPhone = (v: string) => v.replace(/[\s().-]/g, '').replace(/^00/, '+');
/** "+" and 8 to 15 digits, as the API stores it. */
export const phoneOk = (v: string) => /^\+[1-9]\d{7,14}$/.test(normalPhone(v));

/** An http(s) link with a real host name, as the API's cleanLinks accepts. */
export const linkOk = (raw: string) => {
  const v = raw.trim();
  if (!v) return true;
  const full = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  if (full.length > 300 || /\s/.test(full)) return false;
  const m = /^https?:\/\/(?:[^@/?#\s]+@)?([^:/?#\s]+)(?::\d{1,5})?(?:[/?#]\S*)?$/i.exec(full);
  const host = m?.[1] || '';
  return host.includes('.') && !host.startsWith('.') && !host.endsWith('.');
};
export const LINK_ERROR = 'Enter a full link, for example https://github.com/your-name';

export const numberOk = (v: string) => /^-?\d+(\.\d+)?$/.test(v.trim());

/** Country name from the API's list, or from Intl, or the code itself. */
export function countryName(code: string, countries?: Country[] | null) {
  if (!code) return '';
  const hit = countries?.find((c) => c.code === code);
  if (hit) return hit.name;
  try {
    const D = (Intl as any).DisplayNames;
    if (D) return new D(['en'], { type: 'region' }).of(code) || code;
  } catch { /* fall through */ }
  return code;
}

// ---------------- Fields ----------------

/** Country picker with a search box (the list has about 250 entries). Worldwide is not offered. */
export function CountryField({ label = 'Country', value, onChange, countries, required, optional, error, helper, placeholder = 'Choose your country' }: {
  label?: string; value: string; onChange: (code: string) => void; countries?: Country[] | null; required?: boolean; optional?: boolean; error?: string | null; helper?: string;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const list = useMemo(() => (countries || []).filter((c) => c.code !== 'WW'), [countries]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? list.filter((c) => c.name.toLowerCase().includes(s) || c.code.toLowerCase() === s) : list;
  }, [list, q]);
  const current = countryName(value, list);
  const pick = (code: string) => { onChange(code); setOpen(false); setQ(''); };
  const unavailable = !list.length;
  return (
    <View style={{ marginBottom: space.lg }}>
      <FieldLabel label={label} required={required} optional={optional} />
      <Pressable onPress={() => (unavailable ? undefined : setOpen(true))} accessibilityRole="button" accessibilityState={{ disabled: unavailable }}
        accessibilityLabel={`${label}: ${current || 'not chosen'}. ${unavailable ? 'The list of countries is not available right now.' : 'Change'}`}
        style={({ hovered }: any) => [styles.box, hovered && !unavailable && { borderColor: colors.primaryLine, backgroundColor: colors.primarySoft }, !!error && { borderColor: colors.danger }]}>
        <Ionicons name="earth-outline" size={18} color={colors.faint} style={{ marginRight: 10 }} />
        <Text style={[styles.value, !current && { color: colors.faint }]} numberOfLines={1}>{current || (unavailable ? 'Loading countries…' : placeholder)}</Text>
        <Ionicons name="chevron-down" size={18} color={colors.muted} />
      </Pressable>
      {error ? (
        <View style={styles.errorRow} accessibilityLiveRegion="polite"><Ionicons name="alert-circle-outline" size={14} color={colors.danger} /><Text style={styles.error}>{error}</Text></View>
      ) : helper ? <Text style={styles.helper}>{helper}</Text> : null}
      <Sheet visible={open} onClose={() => { setOpen(false); setQ(''); }} title={label}>
        <View style={[styles.box, { marginBottom: space.sm }]}>
          <Ionicons name="search" size={17} color={colors.faint} style={{ marginRight: 8 }} />
          <TextInput value={q} onChangeText={setQ} placeholder="Search countries" placeholderTextColor={colors.faint} autoFocus accessibilityLabel="Search countries"
            autoCorrect={false} returnKeyType="done" onSubmitEditing={() => { if (shown[0]) pick(shown[0].code); }} style={[styles.value, webInput]} />
        </View>
        <ScrollView style={{ maxHeight: 360 }} keyboardShouldPersistTaps="handled" accessibilityRole={'radiogroup' as any}>
          {shown.map((c) => {
            const on = c.code === value;
            return (
              <Pressable key={c.code} onPress={() => pick(c.code)} accessibilityRole="radio" accessibilityState={{ checked: on }}
                style={({ hovered }: any) => [styles.option, (on || hovered) && { backgroundColor: colors.primarySoft }]}>
                <Text style={[styles.optionText, on && { color: colors.primaryText, fontFamily: fonts.semibold }]}>{c.name}</Text>
                {on ? <Ionicons name="checkmark" size={18} color={colors.primary} /> : null}
              </Pressable>
            );
          })}
          {!shown.length ? <Text style={[styles.helper, { padding: space.md }]}>No country matches “{q.trim()}”.</Text> : null}
        </ScrollView>
      </Sheet>
    </View>
  );
}

/** IANA time zone as text, with a shortcut to this device's zone. */
export function TimeZoneField({ value, onChangeText, onBlur, error, required, optional, helper = 'Interview times are shown in this time zone.' }: {
  value: string; onChangeText: (v: string) => void; onBlur?: () => void; error?: string | null; required?: boolean; optional?: boolean; helper?: string;
}) {
  const device = deviceTimeZone();
  const offer = !!device && device !== value.trim();
  return (
    <View style={{ marginBottom: space.lg }}>
      <TextField label="Time zone" required={required} optional={optional} value={value} onChangeText={onChangeText} onBlur={onBlur} placeholder="For example Asia/Kolkata"
        autoCapitalize="none" autoCorrect={false} icon="time-outline" error={error} helper={helper} containerStyle={{ marginBottom: offer ? space.xs : 0 }} />
      {offer ? <TextLink title={`Use this device's time zone (${device})`} size={13} onPress={() => onChangeText(device)} style={{ alignSelf: 'flex-start' }} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, backgroundColor: colors.surface, paddingHorizontal: 14 },
  value: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.text, paddingVertical: 12 },
  helper: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted, marginTop: 6 },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  error: { fontFamily: fonts.medium, fontSize: 12, color: colors.danger, flex: 1 },
  option: { flexDirection: 'row', alignItems: 'center', minHeight: 46, paddingHorizontal: 12, borderRadius: radius.sm },
  optionText: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.text },
});
