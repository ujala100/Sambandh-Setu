import { Dimensions, Platform } from 'react-native';

/**
 * "Desktop site" on a phone (Chrome's "Request desktop site", and the like): the browser ignores the
 * page's `width=device-width`, lays the page out about 980 CSS pixels wide and shows it zoomed out to
 * fit the screen. react-native-web measures the window as the visual viewport times its zoom
 * (visualViewport.width × scale). That product is the device's own width at any zoom, which is the
 * page's width only when the page is laid out at the device's width.
 *
 * On a phone (the screen's short side under 600 pixels) the app is fitted to the screen. It is laid out
 * for the phone's own width (and the page's height in the same proportion) and drawn as many times
 * larger as the page is wider than the phone, so it fills the zoomed-out page exactly and looks and
 * works as it does in the phone's normal mode: the phone design, the welcome's "Get started" and its
 * swipe pages, sheets and dialogs. The scale is a CSS transform on <body>, so the pop-ups that
 * react-native-web puts outside #root are fitted too. History (owner reports, 25 Dec 2026): at first
 * the phone design, laid out 360 pixels wide, filled only the top third of the 980-pixel page; then
 * such phones got the desktop design, shown at about a third of its size and without the welcome's
 * swipe pages.
 *
 * A larger screen asking for the desktop site (a tablet) gets the page's own layout size, and so the
 * desktop design it asked for. When the two sizes agree (phones in their normal mode, computers) the
 * react-native-web measure is kept, since its height follows the on-screen keyboard on iPhones.
 *
 * Imported for its effect by index.ts, before the app, so every reader of the window size
 * (useWindowDimensions, Dimensions.get, navigation and safe-area libraries) gets the corrected size,
 * and the page is fitted before the first render.
 */

type Size = { width: number; height: number; scale: number; fontScale: number };
/** The app laid out width × height, drawn `scale` times larger. */
type Fit = { scale: number; width: number; height: number };

let last: { from: Size; width: number; height: number; out: Size } | null = null;
let fit: Fit | null = null;

const FIT_STYLE_ID = 'setu-fit';

/** The fit for a phone showing the desktop site, or null when the page is not to be fitted. */
const fitFor = (from: Size, pageWidth: number, pageHeight: number): Fit | null => {
  const sw = window.screen?.width || 0;
  const sh = window.screen?.height || 0;
  if (!sw || !sh || Math.min(sw, sh) >= 600) return null;
  if (from.width < 240 || pageWidth - from.width <= 40) return null;
  const scale = pageWidth / from.width;
  return { scale, width: from.width, height: pageHeight / scale };
};

const sameFit = (a: Fit | null, b: Fit | null) =>
  a === b || (!!a && !!b && a.scale === b.scale && a.width === b.width && a.height === b.height);

/** Lays <body> out at the fit's size and scales it up to the page, or undoes that. */
const applyFit = (next: Fit | null) => {
  if (sameFit(fit, next)) return;
  fit = next;
  if (typeof document === 'undefined' || !document.head) return;
  let style = document.getElementById(FIT_STYLE_ID) as HTMLStyleElement | null;
  if (!next) {
    if (style) style.textContent = '';
    return;
  }
  if (!style) {
    style = document.createElement('style');
    style.id = FIT_STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent =
    'html{overflow:hidden!important}' +
    `body{margin:0!important;width:${next.width}px!important;height:${next.height.toFixed(3)}px!important;` +
    `overflow:hidden!important;transform:scale(${next.scale.toFixed(5)});transform-origin:0 0}`;
};

/** The window size to lay the app out for. */
const layoutSize = (from: Size): Size => {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !from) return from;
  const el = document.documentElement;
  if (!window.visualViewport || !el || !el.clientWidth || !el.clientHeight || Math.abs(el.clientWidth - from.width) <= 2) {
    applyFit(null);
    return from;
  }
  const next = fitFor(from, el.clientWidth, el.clientHeight);
  applyFit(next);
  const width = next ? next.width : el.clientWidth;
  const height = next ? Math.round(next.height) : el.clientHeight;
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
    // Fit the page now, before the app's first render. Later sizes (turning the phone) refit it when
    // the app next reads the window size, which react-native-web's resize events make it do.
    try {
      D.get('window');
    } catch {
      // Never let the size fix stop the app from starting.
    }
  }
}

/**
 * How many times larger than its layout the app is drawn: more than 1 only on a phone showing the
 * desktop site (see above). Touch positions and gesture distances come in the page's pixels; divide
 * them by this for the app's own.
 */
export function pageScale() {
  return fit ? fit.scale : 1;
}

/**
 * Whether the browser lays this page out much wider than the device's screen without the app being
 * fitted to it: "desktop site" on a tablet-sized screen. Then the app uses its desktop design, which is
 * what the visitor asked for, rather than a phone design stretched to 980 pixels. A phone showing the
 * desktop site is fitted instead (see above) and so is laid out at its own width, where this is false.
 * Pinch zoom does not change the answer.
 */
export function desktopSiteOnSmallScreen(width: number) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  const screenWidth = window.screen?.width || 0;
  return width >= 960 && screenWidth > 0 && width > screenWidth * 1.5;
}
