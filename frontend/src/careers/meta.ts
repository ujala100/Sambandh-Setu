import { useEffect } from 'react';
import { Platform } from 'react-native';

/** The site's canonical address: the bare domain redirects here (308), and the sitemaps use it. */
export const SITE = 'https://www.sambandh.online';

type Meta = { title?: string; description?: string; canonical?: string; jsonLd?: Record<string, unknown> | null; noindex?: boolean };

const upsert = (selector: string, create: () => HTMLElement) => {
  let el = document.head.querySelector(selector) as HTMLElement | null;
  const made = !el;
  if (!el) { el = create(); document.head.appendChild(el); }
  return { el, made };
};

/**
 * Web only: page title, meta description, canonical link, robots and one JSON-LD block (for example the
 * JobPosting the API returns for a role). Everything it added or changed is put back on unmount.
 * Does nothing in the Android and iOS apps.
 */
export function useDocumentMeta({ title, description, canonical, jsonLd, noindex }: Meta) {
  const ld = jsonLd ? JSON.stringify(jsonLd) : '';
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return undefined;
    const undo: (() => void)[] = [];
    // Head tags the server put into a careers page it rendered (services/hiring/pages.js) are the app's
    // to manage from here on: remove them so they are never doubled or left behind on another page.
    document.head.querySelectorAll('[data-ssr="careers"]').forEach((el) => el.remove());
    if (title) {
      const before = document.title;
      // React Navigation sets the title from the screen options after render; set ours after that.
      const t = setTimeout(() => { document.title = title; }, 0);
      undo.push(() => { clearTimeout(t); document.title = before; });
    }
    const meta = (name: string, content: string) => {
      const { el, made } = upsert(`meta[name="${name}"]`, () => { const m = document.createElement('meta'); m.setAttribute('name', name); return m; });
      const before = el.getAttribute('content');
      el.setAttribute('content', content);
      undo.push(() => { if (made) el.remove(); else if (before != null) el.setAttribute('content', before); });
    };
    if (description) meta('description', description.slice(0, 300));
    if (noindex) meta('robots', 'noindex');
    if (canonical) {
      const { el, made } = upsert('link[rel="canonical"]', () => { const l = document.createElement('link'); l.setAttribute('rel', 'canonical'); return l; });
      const before = el.getAttribute('href');
      el.setAttribute('href', canonical);
      undo.push(() => { if (made) el.remove(); else if (before != null) el.setAttribute('href', before); });
    }
    if (ld) {
      const s = document.createElement('script');
      s.type = 'application/ld+json';
      s.setAttribute('data-careers', '1');
      s.text = ld;
      document.head.appendChild(s);
      undo.push(() => s.remove());
    }
    return () => undo.reverse().forEach((f) => f());
  }, [title, description, canonical, ld, noindex]);
}
