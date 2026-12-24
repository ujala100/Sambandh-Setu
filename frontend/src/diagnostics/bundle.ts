import { Platform } from 'react-native';
import Constants from 'expo-constants';

/** The app script a web page loads: /_expo/static/js/web/index-<hash>.js */
const BUNDLE = /\/_expo\/static\/js\/web\/(index-([A-Za-z0-9_-]+)\.js)/;

/** File name of the app script this page is running (web only), e.g. "index-e242bbd83d0c….js". */
export function loadedBundleName(): string | null {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return null;
  try {
    const src = document.querySelector('script[src*="/_expo/static/js/web/index-"]')?.getAttribute('src') || '';
    return src.match(BUNDLE)?.[1] ?? null;
  } catch {
    return null;
  }
}

/** File name of the app script a copy of index.html would load. */
export function bundleNameIn(html: string): string | null {
  return html.match(BUNDLE)?.[1] ?? null;
}

/** Short build name for error reports: the first 12 characters of the script hash on the web, the app version elsewhere. */
export function buildId(): string | undefined {
  try {
    if (Platform.OS === 'web') {
      const name = loadedBundleName();
      return name ? name.replace(/^index-/, '').replace(/\.js$/, '').slice(0, 12) : undefined;
    }
    return Constants.expoConfig?.version || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Tells the page outside React (the start-up shell and its watchdog in index.html) that the app is
 * running: window.__SETU_BOOTED__ and the "setu:booted" event. Called when navigation is ready.
 */
export function markBooted() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const w = window as any;
  if (w.__SETU_BOOTED__) return;
  w.__SETU_BOOTED__ = true;
  try {
    window.dispatchEvent(new Event('setu:booted'));
  } catch {
    /* very old browsers: the flag is enough */
  }
}
