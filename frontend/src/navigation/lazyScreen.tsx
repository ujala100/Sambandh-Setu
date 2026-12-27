import React from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { colors } from '../theme';
import { reportClientError } from '../diagnostics/report';

/**
 * Screens that load their code when first opened. Careers, the hiring console, Pen and the team
 * console are kept out of the app script that every visit downloads, so the first start downloads
 * less (on the web each group is its own file under /_expo/static/js/web/).
 *
 * When a group's file fails to load (a dropped connection, a copy the browser stored cut short, or
 * a page left open across a release whose files are gone), it is fetched again past the browser's
 * cache and loaded once more. If that fails too, the page reloads once per tab session; after that
 * the screen's error notice shows, and its "Try again" loads the file again.
 *
 * A file cut short still "loads" as far as Expo's loader is concerned (the script element fires
 * load after its SyntaxError), so the loader will not add it again and the screen's module stays
 * unknown. Such files are noted from their SyntaxError, fetched again past the cache, and run once
 * more here, which registers their modules.
 */
type Module = Record<string, unknown>;

const RELOAD_KEY = 'setu.reload.chunk';
const RETRY_WAIT_MS = 600;
const APP_FILE = /\/_expo\/static\/js\/web\/[A-Za-z0-9_-]+\.js/;

/** App files that failed to parse (cut short) since the page opened, by address path. */
const damaged = new Set<string>();
if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('error', (event: ErrorEvent) => {
    const file = String(event?.filename || '').match(APP_FILE)?.[0];
    if (file && event.error?.name === 'SyntaxError') damaged.add(file);
  });
}

/** Addresses of app files named in a failed load (Expo puts the address in the message). */
function filesIn(error: unknown): string[] {
  const text = String((error as { message?: unknown } | null)?.message ?? '');
  return Array.from(new Set(text.match(/\/_expo\/static\/js\/web\/[A-Za-z0-9_-]+\.js/g) || []));
}

/** Fetches each file past the cache, which replaces a stored copy that was cut short. */
async function refetch(paths: string[]) {
  if (Platform.OS !== 'web' || typeof fetch !== 'function') return;
  await Promise.all(paths.map((p) =>
    fetch(p, { cache: 'reload', credentials: 'same-origin' }).then((r) => r.text()).catch(() => null)));
}

/** Runs an app file again from a new script element (after refetch, the whole copy). */
function runScript(path: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      const el = document.createElement('script');
      el.src = path;
      el.async = true;
      const done = () => { el.parentNode?.removeChild(el); resolve(); };
      el.onload = done;
      el.onerror = done;
      document.head.appendChild(el);
    } catch {
      resolve();
    }
  });
}

/** Reloads the page at most once per tab session. Returns true when it reloads. */
function reloadOnce(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  try {
    const s = window.sessionStorage;
    if (s.getItem(RELOAD_KEY)) return false;
    s.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function loadWithRetry<M extends Module>(load: () => Promise<M>, group: string): Promise<M> {
  try {
    return await load();
  } catch (first) {
    const cut = Platform.OS === 'web' ? Array.from(damaged) : [];
    await refetch(Array.from(new Set([...filesIn(first), ...cut])));
    for (const file of cut) {
      damaged.delete(file);
      await runScript(file);
    }
    await wait(RETRY_WAIT_MS);
    try {
      return await load();
    } catch (second) {
      const message = String((second as { message?: unknown } | null)?.message ?? second).slice(0, 300);
      reportClientError({ kind: 'resource', message: `Screen code did not load (${group}): ${message}` });
      // While the page reloads nothing more is drawn.
      if (reloadOnce()) return new Promise<M>(() => {});
      throw second;
    }
  }
}

function Loading() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

/**
 * A group of screens kept in one file: `const careers = lazyGroup('careers', () => import('./x'))`,
 * then `careers('CareersHome')` is a screen component. The file loads the first time one of its
 * screens draws, or earlier with `careers.preload()`; a failed load is forgotten, so drawing the
 * screen again tries again.
 */
export function lazyGroup<M extends Module>(group: string, load: () => Promise<M>) {
  let loaded: M | null = null;
  let pending: Promise<M> | null = null;
  const get = (): Promise<M> => {
    if (!pending) {
      const attempt: Promise<M> = loadWithRetry(load, group).then(
        (m) => { loaded = m; return m; },
        (error) => { if (pending === attempt) pending = null; throw error; },
      );
      pending = attempt;
    }
    return pending;
  };
  const made = new Map<keyof M, React.ComponentType<any>>();

  function screen(name: keyof M & string): React.ComponentType<any> {
    const existing = made.get(name);
    if (existing) return existing;
    function Inner(props: object) {
      const mod = loaded ?? React.use(get());
      const Screen = mod[name] as React.ComponentType<any> | undefined;
      if (!Screen) throw new Error(`Screen ${name} is missing from ${group}`);
      return <Screen {...props} />;
    }
    function LazyScreen(props: object) {
      return (
        <React.Suspense fallback={<Loading />}>
          <Inner {...props} />
        </React.Suspense>
      );
    }
    LazyScreen.displayName = name;
    made.set(name, LazyScreen);
    return LazyScreen;
  }

  /** Starts loading the file now (a page opened at one of the group's addresses), without waiting. */
  const preload = () => { get().catch(() => { /* the screen tries again when it draws */ }); };
  return Object.assign(screen, { preload });
}
