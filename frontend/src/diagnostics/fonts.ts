import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as Font from 'expo-font';

/**
 * Loads the app's fonts (the brand faces and the icon font), trying again when a download fails.
 *
 * On the web a failed face stays failed: expo-font keeps its @font-face rule and counts the family
 * as loaded, and the browser does not download a face again once it has failed. WebKit can even
 * report a failed face as loaded to expo-font. So after each try every family is checked in the
 * browser's own list of faces, and for a family with no loaded face the rule is removed, the file
 * is fetched again past the browser's cache (which replaces a stored copy that was cut short; the
 * font files are kept for a year), and expo-font adds the rule again, which starts a new download.
 * Safari reported "A network error occurred." for fonts on 27 Dec; most such failures are a
 * dropped connection that a second try gets past.
 */
type FontMap = Record<string, Font.FontSource>;

const TRIES = 3;
const WAITS_MS = [1500, 4000];
/** expo-font's style element on the web. */
const STYLE_ID = 'expo-generated-fonts';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const web = () => Platform.OS === 'web' && typeof document !== 'undefined';
const unquote = (name: string) => name.trim().replace(/^(['"])(.*)\1$/, '$2');

type FaceSet = { load?: (font: string) => Promise<ArrayLike<{ status: string }>> };
const VERIFY_WAIT_MS = 10000;

/**
 * Asks the browser itself to load the family now and says whether it did. expo-font's own answer
 * is not enough: when the style sheet changes while a face is loading (expo-font adds one rule per
 * family), WebKit and Chromium replace the face objects, and WebKit then reports the load as done
 * even when the file was damaged. Asked again once every rule is in, the browser answers from the
 * stored copy: quickly, and truthfully. True when the browser cannot be asked.
 */
async function browserLoaded(family: string): Promise<boolean> {
  const fonts = (document as unknown as { fonts?: FaceSet }).fonts;
  if (!fonts || typeof fonts.load !== 'function') return true;
  try {
    const faces = await Promise.race([fonts.load(`1em ${JSON.stringify(family)}`), wait(VERIFY_WAIT_MS).then(() => null)]);
    return !!faces && faces.length > 0 && Array.from(faces).every((face) => face.status === 'loaded');
  } catch {
    return false;
  }
}

type Rule = { sheet: CSSStyleSheet; index: number; family: string; file?: string };

/** The @font-face rules of these families in expo-font's style sheet. */
function rulesOf(families: string[]): Rule[] {
  const found: Rule[] = [];
  try {
    const sheet = (document.getElementById(STYLE_ID) as HTMLStyleElement | null)?.sheet;
    if (!sheet || typeof CSSFontFaceRule === 'undefined') return found;
    for (let i = 0; i < sheet.cssRules.length; i += 1) {
      const rule = sheet.cssRules[i];
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const family = unquote(rule.style.getPropertyValue('font-family'));
      if (!families.includes(family)) continue;
      found.push({ sheet, index: i, family, file: rule.style.getPropertyValue('src').match(/url\((['"]?)([^'")]+)\1\)/)?.[2] });
    }
  } catch {
    /* nothing found */
  }
  return found;
}

/**
 * Makes expo-font and the browser forget these families: expo-font's unloadAsync clears its note
 * that the family is loaded and removes the rules; any rule left is removed here. Returns the file
 * each family's rule named.
 */
async function forget(families: string[]): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  for (const rule of rulesOf(families)) if (rule.file && !files[rule.family]) files[rule.family] = rule.file;
  for (const family of families) {
    try { await Font.unloadAsync(family); } catch { /* removed below */ }
  }
  try {
    for (const rule of rulesOf(families).reverse()) rule.sheet.deleteRule(rule.index);
  } catch {
    /* the next try goes ahead without it */
  }
  return files;
}

/** Fetches each file past the cache, which replaces a stored copy that was cut short. */
async function refetch(files: string[]) {
  if (typeof fetch !== 'function') return;
  await Promise.all(files.map((file) =>
    fetch(file, { cache: 'reload', credentials: 'same-origin' }).then((r) => r.arrayBuffer()).catch(() => null)));
}

/** The same file at a new address, so the browser cannot answer from a copy it keeps for this page. */
const retryAddress = (file: string, attempt: number) => {
  const plain = file.replace(/([?&])font-retry=\d+(&|$)/, '$1').replace(/[?&]$/, '');
  return `${plain}${plain.includes('?') ? '&' : '?'}font-retry=${attempt}`;
};

/**
 * Each family loads on its own, so a failure is tried again only for the families that failed. On
 * the web a new try asks for the file at a new address: Chromium keeps a font that arrived damaged
 * for the life of the page and would hand the same copy to a new rule for the same address.
 */
export async function loadFontsWithRetry(map: FontMap): Promise<void> {
  const sources: FontMap = { ...map };
  let pending = Object.keys(map);
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= TRIES; attempt += 1) {
    const results = await Promise.allSettled(pending.map((family) => Font.loadAsync({ [family]: sources[family] })));
    // expo-font said loaded: on the web, make sure the browser agrees (every rule is in by now).
    const confirmed = await Promise.all(pending.map((family, i) =>
      results[i].status === 'fulfilled' && web() ? browserLoaded(family) : Promise.resolve(results[i].status === 'fulfilled')));
    const failed = pending.filter((family, i) => {
      if (confirmed[i]) return false;
      const result = results[i];
      lastError = result.status === 'rejected' ? result.reason : new Error(`The font ${family} did not load`);
      return true;
    });
    if (!failed.length) return;
    if (attempt === TRIES) break;
    if (web()) {
      const files = await forget(failed);
      // The stored copy at the usual address is replaced too, so the next visit gets a whole file.
      await refetch(Object.values(files).map((file) => file.replace(/([?&])font-retry=\d+(&|$)/, '$1').replace(/[?&]$/, '')));
      for (const family of failed) if (files[family]) sources[family] = { uri: retryAddress(files[family], attempt) };
    }
    pending = failed;
    await wait(WAITS_MS[attempt - 1] ?? 4000);
  }
  throw lastError;
}

/** Like expo-font's useFonts, with the retries above: [loaded, error after the last try]. */
export function useFontsWithRetry(map: FontMap): [boolean, Error | null] {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  useEffect(() => {
    let live = true;
    loadFontsWithRetry(map).then(
      () => { if (live) setLoaded(true); },
      (e) => { if (live) setError(e instanceof Error ? e : new Error(String(e))); },
    );
    return () => { live = false; };
    // The map is fixed for the life of the app.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return [loaded, error];
}
