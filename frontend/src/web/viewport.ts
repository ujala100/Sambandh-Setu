import { Dimensions, Platform } from 'react-native';

/**
 * "Desktop site" on a phone (Chrome's "Request desktop site", and the like): the browser ignores the
 * page's `width=device-width`, lays the page out about 980 CSS pixels wide and shows it zoomed out to
 * fit the screen. react-native-web measures the window as the visual viewport times its zoom
 * (visualViewport.width × scale). That product is the device's own width at any zoom, which is the
 * page's width only when the page is laid out at the device's width. In "desktop site" mode it is about
 * 360 inside a 980-pixel page, so the app laid itself out for 360 pixels: three phone screens side by
 * side in the top third and the rest blank (owner report, 25 Dec 2026).
 *
 * When the two differ, the size that counts is the page's own layout size (documentElement.clientWidth
 * and clientHeight), at every zoom. When they agree (phones in their normal mode, computers) the
 * react-native-web measure is kept, since its height follows the on-screen keyboard on iPhones.
 *
 * Imported for its effect by index.ts, before the app, so every reader of the window size
 * (useWindowDimensions, Dimensions.get, navigation and safe-area libraries) gets the corrected size.
 */

type Size = { width: number; height: number; scale: number; fontScale: number };

let last: { from: Size; width: number; height: number; out: Size } | null = null;

/** The window size to lay the app out for: the page's layout size when it differs from the measured one. */
const layoutSize = (from: Size): Size => {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !from) return from;
  const el = document.documentElement;
  if (!window.visualViewport || !el || !el.clientWidth || !el.clientHeight || Math.abs(el.clientWidth - from.width) <= 2) return from;
  const width = el.clientWidth;
  const height = el.clientHeight;
  // The same object while nothing changed, so React sees no new size.
  if (last && last.from === from && last.width === width && last.height === height) return last.out;
  last = { from, width, height, out: { ...from, width, height } };
  return last.out;
};

if (Platform.OS === 'web') {
  const D = Dimensions as unknown as {
    get: (dim: string) => any;
    addEventListener: (type: string, handler: (d: any) => void) => { remove: () => void };
    removeEventListener?: (type: string, handler: (d: any) => void) => void;
    __layoutSizeFix?: boolean;
  };
  if (!D.__layoutSizeFix) {
    D.__layoutSizeFix = true;
    const get = D.get.bind(D);
    D.get = (dim: string) => (dim === 'window' ? layoutSize(get('window')) : get(dim));
    const add = D.addEventListener.bind(D);
    const remove = D.removeEventListener?.bind(D);
    const wrappers = new WeakMap<object, (d: any) => void>();
    D.addEventListener = (type: string, handler: (d: any) => void) => {
      if (type !== 'change') return add(type, handler);
      const wrapper = (d: any) => handler(d && d.window ? { ...d, window: layoutSize(d.window) } : d);
      wrappers.set(handler, wrapper);
      return add(type, wrapper);
    };
    if (remove) D.removeEventListener = (type: string, handler: (d: any) => void) => remove(type, wrappers.get(handler) || handler);
  }
}

/**
 * Whether the browser lays this page out much wider than the device's screen: "desktop site" on a
 * phone. Then the app uses its desktop design, which is what the visitor asked for, rather than a
 * phone design stretched to 980 pixels. Pinch zoom does not change the answer.
 */
export function desktopSiteOnSmallScreen(width: number) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  const screenWidth = window.screen?.width || 0;
  return width >= 960 && screenWidth > 0 && width > screenWidth * 1.5;
}
