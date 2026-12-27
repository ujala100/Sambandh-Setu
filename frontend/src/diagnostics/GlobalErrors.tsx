import { useEffect } from 'react';
import { Platform } from 'react-native';
import { ApiError } from '../api/client';
import { useToast } from '../ui';
import { reportClientError } from './report';

/**
 * Errors nobody caught (a press handler that throws, a promise that rejects with no catch) used to
 * leave the member pressing a button that seemed to do nothing. On the web they now show a short
 * message and are reported (src/diagnostics/report.ts). Errors from the app's own API show the
 * server's message; only server faults and unreadable answers are reported. A file the browser could
 * not download (see isDownloadFailure) is reported without a message: there is nothing to retry.
 */
const GENERIC = 'Something went wrong. Please try again.';
/** Never more than one message in this time. */
const TOAST_GAP_MS = 3000;

type Shared = { toast: ((message: string) => void) | null; lastToast: number; installed: boolean };
/** Kept on globalThis so a module reload in development does not add the listeners twice. */
const shared: Shared = ((globalThis as any).__setuGlobalErrors ??= { toast: null, lastToast: 0, installed: false });

function notify(message: string) {
  const now = Date.now();
  if (!shared.toast || now - shared.lastToast < TOAST_GAP_MS) return;
  shared.lastToast = now;
  shared.toast(message);
}

function describe(reason: unknown): { message: string; stack?: string } {
  if (reason instanceof Error) return { message: reason.message || reason.name || 'Error', stack: reason.stack };
  if (typeof reason === 'string') return { message: reason };
  const r = reason as any;
  if (r && typeof r === 'object' && typeof r.message === 'string' && r.message) {
    return { message: r.message, stack: typeof r.stack === 'string' ? r.stack : undefined };
  }
  // Other values are not sent as they are: they could hold anything.
  return { message: `Non-error value (${r === null ? 'null' : typeof r})` };
}

/**
 * A font the browser could not download. The icon set loads its font when an icon first appears and
 * does not catch a failure, so a refused or cut-off font request (a weak connection, a blocker) ended up
 * here and showed "Something went wrong" on the welcome page to someone who had pressed nothing. The
 * browser's font loading rejects with a DOMException named NetworkError; expo-font gives up after
 * 12 seconds with ERR_DOWNLOAD. The app's own requests fail as ApiError instead (code NETWORK).
 */
function isDownloadFailure(reason: unknown): boolean {
  const r = reason as any;
  return Boolean(r) && typeof r === 'object' && (r.name === 'NetworkError' || r.code === 'ERR_DOWNLOAD');
}

function handle(reason: unknown, kind: 'error' | 'rejection') {
  try {
    // A request the app cancelled on purpose (leaving a screen) is not a failure.
    if ((reason as any)?.name === 'AbortError') return;
    if (reason instanceof ApiError) {
      notify(reason.message || GENERIC);
      if (reason.status >= 500 || reason.code === 'INVALID_RESPONSE') {
        reportClientError({ kind, message: `API ${reason.status} ${reason.code}: ${reason.message}`, stack: reason.stack });
      }
      return;
    }
    if (isDownloadFailure(reason)) {
      reportClientError({ kind: 'resource', message: `Download failed: ${describe(reason).message}` });
      return;
    }
    notify(GENERIC);
    const { message, stack } = describe(reason);
    reportClientError({ kind, message, stack });
  } catch {
    /* never let the handler itself fail */
  }
}

function install() {
  if (shared.installed || Platform.OS !== 'web' || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  shared.installed = true;
  // Without capture this hears script errors only; failed images and scripts have no error object.
  window.addEventListener('error', (event: ErrorEvent) => {
    if (!event || !event.error) return;
    // One of the app's own files that arrived cut short: the start-up helper (public/setu-boot.js)
    // or the screen loader (navigation/lazyScreen.tsx) fetches it again and reports it if that fails.
    if (event.error?.name === 'SyntaxError' && /\/_expo\/static\/js\/web\//.test(String(event.filename || ''))) return;
    handle(event.error, 'error');
  });
  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    handle(event?.reason, 'rejection');
  });
}

// Listening from the moment the app script runs reports failures during start-up too; the message
// appears once GlobalErrors is on screen (inside ToastProvider).
install();

export function GlobalErrors() {
  const { show } = useToast();
  useEffect(() => {
    install();
    const toast = (message: string) => show(message, 'error');
    shared.toast = toast;
    return () => {
      if (shared.toast === toast) shared.toast = null;
    };
  }, [show]);
  return null;
}
