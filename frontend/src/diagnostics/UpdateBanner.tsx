import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../theme';
import { bundleNameIn, loadedBundleName } from './bundle';

/** How often an open page checks for a newer release (also whenever the tab is shown again). */
const CHECK_EVERY_MS = 10 * 60 * 1000;

/**
 * After a release, a page that stays open keeps running the old script. When the site's current
 * index.html names a different app script, this offers a reload. It never reloads by itself, and
 * a failed check changes nothing.
 */
export function UpdateBanner() {
  const [newer, setNewer] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') return;
    const running = loadedBundleName();
    if (!running) return;
    let stopped = false;
    let checking = false;
    const check = async () => {
      if (stopped || checking) return;
      checking = true;
      try {
        const res = await fetch('/index.html', { cache: 'no-store', credentials: 'same-origin' });
        if (!res.ok) return;
        const latest = bundleNameIn(await res.text());
        if (!stopped && latest && latest !== running) {
          stopped = true;
          setNewer(true);
        }
      } catch {
        /* offline, or the check failed: try again later */
      } finally {
        checking = false;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisibility);
    const timer = setInterval(check, CHECK_EVERY_MS);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(timer);
    };
  }, []);

  if (!newer) return null;
  return (
    <View style={styles.bar} accessibilityLiveRegion="polite">
      <Text style={styles.text}>A new version of Sambandh Setu is ready.</Text>
      <Pressable
        onPress={() => window.location.reload()}
        accessibilityRole="button"
        accessibilityLabel="Reload to use the new version"
        hitSlop={6}
        style={({ hovered, pressed }: any) => [styles.button, (hovered || pressed) && styles.buttonActive]}
      >
        <Text style={styles.buttonText}>Reload</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 7,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  text: { fontFamily: fonts.medium, fontSize: 13, color: colors.text, flexShrink: 1, textAlign: 'center' },
  button: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: colors.primaryLine },
  buttonActive: { backgroundColor: colors.primarySoft },
  buttonText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primaryText },
});
