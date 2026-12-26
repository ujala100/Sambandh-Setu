/**
 * Push notifications on this device (web only). Settings > Notifications turns them on and off; the
 * server side is backend/backend/services/push.js and the service worker is public/push-sw.js.
 *
 * The worker is registered with the scope /push/, so it never controls the app's pages; it only shows
 * notifications. The browser's permission is asked only when the member turns push on, from that tap.
 */
import { Platform } from 'react-native';
import { Push as PushApi, PushState } from '../api';

const SW_URL = '/push-sw.js';
const SCOPE = '/push/';
const ACTIVATE_WAIT_MS = 15000;

export type Unsupported = 'native' | 'insecure' | 'unsupported' | 'ios_home_screen' | 'ios_version';
export type Support = { ok: true } | { ok: false; reason: Unsupported };

/** Why turning push on did not work: shown to the member in plain words. */
export class PushError extends Error {
  constructor(public code: 'denied' | 'dismissed' | 'unsupported' | 'worker' | 'subscribe' | 'server', message: string) {
    super(message);
  }
}

const isWeb = () => Platform.OS === 'web' && typeof window !== 'undefined' && typeof navigator !== 'undefined';

export const isIOS = () => isWeb() && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

/** Opened from the Home Screen (installed), not in a browser tab. */
export const isStandalone = () => isWeb() && (!!window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true);

export function support(): Support {
  if (!isWeb()) return { ok: false, reason: 'native' };
  if (!window.isSecureContext) return { ok: false, reason: 'insecure' };
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return { ok: true };
  // iPhone and iPad: push works only in a Home Screen web app, from iOS 16.4.
  if (isIOS()) return { ok: false, reason: isStandalone() ? 'ios_version' : 'ios_home_screen' };
  return { ok: false, reason: 'unsupported' };
}

/** The browser's notification permission for this site, or 'unsupported'. */
export const permission = (): NotificationPermission | 'unsupported' => (support().ok ? Notification.permission : 'unsupported');

const keyBytes = (b64url: string) => {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4);
  const raw = atob((b64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
};

/** Whether a subscription was made with this server key (unknown counts as yes). */
const sameKey = (sub: PushSubscription, publicKey: string) => {
  const key = sub.options?.applicationServerKey;
  if (!key) return true;
  const a = new Uint8Array(key);
  const b = keyBytes(publicKey);
  return a.length === b.length && a.every((v, i) => v === b[i]);
};

/** Resolves once the registration has an active worker (the page is not in its scope, so `ready` never resolves). */
function activated(reg: ServiceWorkerRegistration): Promise<ServiceWorkerRegistration> {
  if (reg.active) return Promise.resolve(reg);
  const worker = reg.installing || reg.waiting;
  if (!worker) return Promise.reject(new PushError('worker', 'The notification service could not start. Please reload the page and try again.'));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new PushError('worker', 'The notification service took too long to start. Please try again.')), ACTIVATE_WAIT_MS);
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated') { clearTimeout(timer); resolve(reg); }
      else if (worker.state === 'redundant') { clearTimeout(timer); reject(new PushError('worker', 'The notification service could not start. Please reload the page and try again.')); }
    });
  });
}

let preparing: Promise<ServiceWorkerRegistration> | null = null;
let ready: ServiceWorkerRegistration | null = null;

/**
 * Registers the worker ahead of the tap (no permission needed for that), so that turning push on can
 * ask the browser straight away: Safari accepts the request only from the tap itself.
 */
export function prepare(): Promise<ServiceWorkerRegistration | null> {
  if (!support().ok) return Promise.resolve(null);
  if (!preparing) {
    preparing = navigator.serviceWorker.register(SW_URL, { scope: SCOPE }).then(activated).then((reg) => { ready = reg; return reg; });
    preparing.catch(() => { preparing = null; });
  }
  return preparing;
}

/** The worker's registration if it already exists (never registers it). */
async function existing(): Promise<ServiceWorkerRegistration | null> {
  if (!support().ok) return null;
  try { return (await navigator.serviceWorker.getRegistration(SCOPE)) || null; } catch { return null; }
}

/** This browser's push subscription, if push is on here. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = ready || (await existing());
  if (!reg) return null;
  try { return await reg.pushManager.getSubscription(); } catch { return null; }
}

export const currentEndpoint = async () => (await currentSubscription())?.endpoint || null;

const subscribeOptions = (publicKey: string): PushSubscriptionOptionsInit => ({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });

const refusal = (e: any) => {
  if (permission() === 'denied') return new PushError('denied', 'Notifications are blocked for Sambandh in this browser. Allow them in the browser\'s site settings, then try again.');
  if (e?.name === 'NotAllowedError') return new PushError('dismissed', 'Notifications were not allowed. Turn this on again when you are ready, and choose Allow.');
  return new PushError('subscribe', 'This browser could not set up notifications. Please try again later.');
};

/**
 * Turns push on for this device. Call it straight from the tap, before anything else is awaited: it
 * asks the browser first (the subscription itself asks for permission when the worker is ready).
 */
export async function enable(publicKey: string): Promise<PushState> {
  if (!support().ok) throw new PushError('unsupported', 'This browser cannot show push notifications.');
  let sub: PushSubscription;
  const reg = ready;
  try {
    if (reg?.active) {
      // First call in the tap: the browser asks for permission here if it has not been given.
      sub = await reg.pushManager.subscribe(subscribeOptions(publicKey)).catch(async (e) => {
        // A subscription made with another server key: replace it (permission is given by now).
        if (e?.name !== 'InvalidStateError') throw e;
        const old = await reg.pushManager.getSubscription();
        if (old) await old.unsubscribe().catch(() => false);
        return reg.pushManager.subscribe(subscribeOptions(publicKey));
      });
    } else {
      const answer = await Notification.requestPermission();
      if (answer !== 'granted') throw Object.assign(new Error(answer), { name: 'NotAllowedError' });
      const r = await prepare();
      if (!r) throw new PushError('unsupported', 'This browser cannot show push notifications.');
      const old = await r.pushManager.getSubscription();
      if (old && !sameKey(old, publicKey)) await old.unsubscribe().catch(() => false);
      sub = (old && sameKey(old, publicKey) ? old : await r.pushManager.subscribe(subscribeOptions(publicKey)));
    }
  } catch (e: any) {
    throw e instanceof PushError ? e : refusal(e);
  }
  try {
    return await PushApi.subscribe(sub.toJSON());
  } catch (e) {
    // Keep the browser and the server in step: no subscription the server does not know.
    await sub.unsubscribe().catch(() => false);
    throw e;
  }
}

/** Turns push off for this device, on the server and in the browser. */
export async function disable(): Promise<PushState | null> {
  const sub = await currentSubscription();
  if (!sub) return null;
  let state: PushState | null = null;
  try { state = await PushApi.unsubscribe(sub.endpoint); } finally { await sub.unsubscribe().catch(() => false); }
  return state;
}

/** Forgets this device's subscription in the browser only (after signing out; the server was told by the logout). */
export async function forgetHere() {
  const sub = await currentSubscription();
  if (sub) await sub.unsubscribe().catch(() => false);
}

/**
 * At start-up while signed in: tells the server this device is still in use, drops a subscription the
 * server does not know for this member (left by someone who used this browser before, or ended by the
 * server), and subscribes again if the server's key has changed.
 */
export async function syncAtStart(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  try {
    const st = await PushApi.state(sub.endpoint);
    if (!st.current) {
      await sub.unsubscribe().catch(() => false);
      return;
    }
    if (st.publicKey && !sameKey(sub, st.publicKey)) {
      await PushApi.unsubscribe(sub.endpoint).catch(() => null);
      await sub.unsubscribe().catch(() => false);
      const reg = await existing();
      if (reg && st.available && Notification.permission === 'granted') {
        const next = await reg.pushManager.subscribe(subscribeOptions(st.publicKey));
        await PushApi.subscribe(next.toJSON());
      }
    }
  } catch { /* checked again at the next start */ }
}

/**
 * Messages from the worker: a notification was tapped (open that page here), or a push arrived while
 * this page was focused (no notification was shown). Returns a function that stops listening.
 */
export function listen(handlers: { open: (path: string) => void; arrived: (title: string, path: string) => void }): () => void {
  if (!support().ok) return () => {};
  const container = navigator.serviceWorker;
  const onMessage = (event: MessageEvent) => {
    const d = event.data;
    if (!d || typeof d !== 'object' || typeof d.url !== 'string' || !d.url.startsWith('/')) return;
    if (d.type === 'sambandh:open') handlers.open(d.url);
    else if (d.type === 'sambandh:push') handlers.arrived(String(d.title || ''), d.url);
  };
  container.addEventListener('message', onMessage);
  try { container.startMessages(); } catch { /* older browsers start on their own */ }
  return () => container.removeEventListener('message', onMessage);
}
