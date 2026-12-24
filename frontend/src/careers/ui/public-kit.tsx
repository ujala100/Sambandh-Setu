import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, Platform, ScrollView, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { useToast } from '../../ui';
import { Careers, errorMessage } from '../api';
import { useCareers } from '../CareersContext';
import type { Overview, PublicMeta, SavedRole } from '../types';
import { CareersFooter, CareersLayout } from './Layouts';

/**
 * Helpers shared by the public careers pages (screens/careers/Home, Jobs, Role, Privacy).
 */

// ---------------- Loading ----------------

type Remote<T> = { key: string | null; data: T | null; error: unknown; busy: boolean };

/**
 * Loads data for a page and reloads it whenever `key` changes. Unlike useLoad it keeps the error
 * object, so a page can tell "not found" (404) and "careers paused" (FEATURE_OFF) from other failures.
 * `keep`: show the previous answer while the next one loads.
 */
export function useRemote<T>(loader: () => Promise<T>, key: string, { keep = false }: { keep?: boolean } = {}) {
  const [state, setState] = useState<Remote<T>>({ key: null, data: null, error: null, busy: true });
  const seq = useRef(0);
  const current = useRef(loader);
  current.current = loader;

  const load = useCallback(async (k: string) => {
    const id = ++seq.current;
    setState((s) => ({ ...s, busy: true, error: null }));
    try {
      const data = await current.current();
      if (id === seq.current) setState({ key: k, data, error: null, busy: false });
    } catch (error) {
      if (id === seq.current) setState((s) => ({ key: k, data: keep ? s.data : null, error, busy: false }));
    }
  }, [keep]);

  useEffect(() => {
    load(key);
    // An answer that arrives after the key changed (or the page closed) is ignored.
    return () => { seq.current += 1; };
  }, [key, load]);

  const fresh = state.key === key;
  return {
    data: fresh || keep ? state.data : null,
    error: fresh ? state.error : null,
    loading: !fresh || state.busy,
    reload: () => { load(key); },
  };
}

/** One shared request at a time, kept for `ttlMs`. A failed request is forgotten so the next call retries. */
function shared<T>(ttlMs: number, fetch: () => Promise<T>) {
  let at = 0;
  let pending: Promise<T> | null = null;
  let value: T | null = null;
  return {
    get(fresh = false): Promise<T> {
      if (pending && !fresh && Date.now() - at < ttlMs) return pending;
      at = Date.now();
      const mine = fetch();
      pending = mine;
      mine.then((v) => { if (pending === mine) value = v; }, () => { if (pending === mine) pending = null; });
      return mine;
    },
    peek: () => value,
  };
}

/** GET /careers/meta: levels, types, modes, countries, languages and report reasons. */
export const publicMeta = shared<PublicMeta>(10 * 60 * 1000, () => Careers.meta());
/** GET /careers/overview: open-role counts for the landing page and the job filters. */
export const careersOverview = shared<Overview>(60 * 1000, () => Careers.overview());

export function usePublicMeta() {
  const [meta, setMeta] = useState<PublicMeta | null>(() => publicMeta.peek());
  const [error, setError] = useState<unknown>(null);
  const load = useCallback(() => {
    setError(null);
    publicMeta.get().then(setMeta, setError);
  }, []);
  useEffect(() => { if (!meta) load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { meta, error, reload: load };
}

// ---------------- Saved roles ----------------

export type SavedRoles = {
  /** A careers account is signed in (saving needs one). */
  signedIn: boolean;
  /** False while the sign-in or the saved list is still being checked. */
  ready: boolean;
  isSaved: (slug: string) => boolean;
  /** Slug being saved or removed right now. */
  busy: string | null;
  toggle: (slug: string) => Promise<void>;
};

/** Saved roles of the signed-in candidate (GET/POST/DELETE /careers/me/saved-roles). */
export function useSavedRoles(): SavedRoles {
  const { account, ready } = useCareers();
  const toast = useToast();
  const [items, setItems] = useState<SavedRole[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const accountId = account?.id || null;

  useEffect(() => {
    setItems(null);
    if (!accountId) return undefined;
    let live = true;
    Careers.savedRoles().then((r) => { if (live) setItems(r.items); }, () => { if (live) setItems([]); });
    return () => { live = false; };
  }, [accountId]);

  const isSaved = useCallback((slug: string) => !!items?.some((s) => s.slug === slug), [items]);

  const toggle = useCallback(async (slug: string) => {
    if (!accountId || busy) return;
    const existing = items?.find((s) => s.slug === slug);
    setBusy(slug);
    try {
      const r = existing ? await Careers.unsaveRole(existing.roleId) : await Careers.saveRole(slug);
      setItems(r.items);
      toast.show(existing ? 'Removed from your saved roles' : 'Saved. You can find it under Saved roles in your careers account.', existing ? 'info' : 'success');
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  }, [accountId, busy, items, toast]);

  return { signedIn: !!accountId, ready: ready && (!accountId || items !== null), isSaved, busy, toggle };
}

/** Params for CareersSignIn that bring the person back to `screen` afterwards. */
export const signInTarget = (screen: string, params?: Record<string, unknown>) => ({
  next: screen,
  ...(params ? { nextParams: JSON.stringify(params) } : {}),
});

// ---------------- Scrolling to a part of the page ----------------

/**
 * Anchors a page can scroll to. On the web the element id is used (scrollIntoView). In the apps the
 * page needs its own scroll view (CareersPage), and an anchor must be a direct child of the page
 * content so its measured position is the scroll position.
 * `prefix` keeps ids unique: on the web the stack keeps earlier screens in the page, hidden.
 */
export function useAnchors(prefix: string) {
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const ys = useRef<Record<string, number>>({});
  const idOf = useCallback((name: string) => `${prefix}-${name}`.replace(/[^A-Za-z0-9_-]/g, '-'), [prefix]);

  const anchor = useCallback((name: string) => ({
    nativeID: idOf(name),
    onLayout: (e: LayoutChangeEvent) => { ys.current[name] = e.nativeEvent.layout.y; },
  }), [idOf]);

  const scrollTo = useCallback((name: string, animated = true) => {
    if (Platform.OS === 'web') {
      const el = typeof document !== 'undefined' ? document.getElementById(idOf(name)) : null;
      el?.scrollIntoView?.({ behavior: animated ? 'smooth' : 'auto', block: 'start' });
      return;
    }
    const y = name === 'top' ? 0 : ys.current[name];
    if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - space.sm), animated });
  }, [idOf]);

  return { scrollRef, anchor, scrollTo };
}

/**
 * CareersLayout for a page that scrolls to anchors. The web keeps the layout's own scrolling; the apps
 * get a scroll view this page controls (same padding and footer as CareersLayout).
 */
export function CareersPage({ children, active, scrollRef, footer = true, hero }: {
  children: React.ReactNode; active?: 'home' | 'jobs' | 'how' | 'me' | 'auth'; scrollRef: React.RefObject<ScrollViewInstance | null>; footer?: boolean;
  /** Full-width band above the content (see CareersLayout). */
  hero?: React.ReactNode;
}) {
  const { gutter } = useLayout();
  if (Platform.OS === 'web') return <CareersLayout active={active} footer={footer} hero={hero}>{children}</CareersLayout>;
  return (
    <CareersLayout active={active} scroll={false} padded={false}>
      <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        {hero}
        <View style={{ width: '100%', paddingHorizontal: gutter, paddingTop: space.lg }}>{children}</View>
        {footer ? <CareersFooter /> : null}
      </ScrollView>
    </CareersLayout>
  );
}
