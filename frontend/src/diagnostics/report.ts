import { Platform } from 'react-native';
import { API_BASE, tokenStore } from '../api/client';
import { navigationRef } from '../navigation/navRef';
import { buildId } from './bundle';

/**
 * Client error reports (POST /api/client-errors). A report never carries the session token or any
 * account detail, only what went wrong and where: the error text, its stack, the screen name, the
 * build, whether someone was signed in, the platform, and whether a program is running the browser
 * (navigator.webdriver, set by test tools such as our own release checks; App health lists those apart). The server cleans the text again and
 * keeps counts per day; it does not store the address or the browser string.
 */
export type ClientErrorKind = 'error' | 'rejection' | 'render' | 'navigation' | 'boot' | 'resource';
export type ClientErrorInput = { kind: ClientErrorKind; message: string; stack?: string; screen?: string };

/** At most this many reports per page load, and the same kind and message at most MAX_SAME times. */
const MAX_REPORTS = 20;
const MAX_SAME = 3;
let sent = 0;
const counts = new Map<string, number>();

const SCREEN_NAME = /^[A-Za-z][A-Za-z0-9_]{0,59}$/;
const BUILD_NAME = /^[A-Za-z0-9._-]{1,40}$/;

/** Removes email addresses, tokens and the query part of web addresses. */
function scrub(text: string): string {
  return text
    .replace(/(https?:\/\/[^\s?#)'"]+)[?#][^\s)'"]*/gi, '$1')
    .replace(/(\/[\w.~%/-]*)\?[^\s)'"]*/g, '$1')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[token]')
    .replace(/\b(Bearer)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 [token]');
}

/** For the message only (stack positions are long numbers too): phone-like runs of 7 or more digits. */
const scrubNumbers = (text: string) => text.replace(/\+?\d(?:[\s-]?\d){6,}/g, '[number]');

/**
 * Set while the page is being left (a link, a reload, closing the tab). Browsers end the downloads
 * still running at that moment and report them as failed; those are not faults anyone saw, so
 * download ('resource') reports are not sent then.
 */
let leaving = false;
if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('pagehide', () => { leaving = true; });
  // A page kept in the back-forward cache comes back running.
  window.addEventListener('pageshow', () => { leaving = false; });
}

/** True when the browser says a program is driving it (the WebDriver standard's navigator.webdriver). */
function automatedBrowser(): boolean {
  try {
    return Platform.OS === 'web' && typeof navigator !== 'undefined' && (navigator as { webdriver?: boolean }).webdriver === true;
  } catch {
    return false;
  }
}

function currentScreen(): string | undefined {
  try {
    return navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : undefined;
  } catch {
    return undefined;
  }
}

/** Sends one error report. Never throws, never waits, and does nothing in development builds. */
export function reportClientError(input: ClientErrorInput): void {
  try {
    if (__DEV__ && !(globalThis as any).__SETU_REPORT_IN_DEV__) return;
    if (typeof fetch !== 'function') return;
    if (leaving && input.kind === 'resource') return;
    const message = scrubNumbers(scrub(String(input.message ?? ''))).trim().slice(0, 500) || 'Unknown error';
    const key = `${input.kind}\n${message}`;
    const same = counts.get(key) ?? 0;
    if (sent >= MAX_REPORTS || same >= MAX_SAME) return;
    counts.set(key, same + 1);
    sent += 1;

    const screen = input.screen || currentScreen();
    const build = buildId();
    const stack = input.stack ? scrub(String(input.stack)).slice(0, 4000) : '';
    const body = {
      kind: input.kind,
      message,
      ...(stack ? { stack } : {}),
      ...(screen && SCREEN_NAME.test(screen) ? { screen } : {}),
      ...(build && BUILD_NAME.test(build) ? { build } : {}),
      signedIn: tokenStore.current() !== null,
      platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web',
      automated: automatedBrowser(),
    };
    // No Authorization header and no cookies: a report is never linked to a member.
    fetch(`${API_BASE}/client-errors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* reporting must never break the app */
  }
}
