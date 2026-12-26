/**
 * Logging in with a passkey on the Login screen (website only, behind the `passkeys` switch): a
 * button that asks the device, and, where the browser offers it, the passkeys in the email field's
 * suggestions (conditional mediation, the field's autocomplete ends in "webauthn").
 *
 * - The options (a challenge that works once, for 6 minutes) are fetched when the screen opens, so a
 *   tap on the button asks the device straight away: Safari asks only from a tap.
 * - One request at a time: the suggestions request is stopped before the button's, and started again
 *   with new options after any attempt the server saw (its challenge is then used up).
 * - A passkey the server no longer knows is reported to the device's password manager, which stops
 *   offering it where the browser can be told (WebAuthn Signal API).
 * - On an address the passkeys do not belong to (a preview address), nothing is offered.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, Auth, Me } from '../api';
import { CredentialJSON, PasskeyError, RequestOptionsJSON, addressFits, autofillAvailable, forgetUnknownPasskey, getPasskey, supported } from './webAuthn';

/** Options older than this are fetched again before use (the server keeps a challenge for 6 minutes). */
const FRESH_MS = 4 * 60 * 1000;
/** The suggestions request is started again after it ends by itself only if it lasted this long (a member's choice, not a refusal). */
const REARM_AFTER_MS = 2000;
/** After this many refused attempts on one visit the suggestions are not offered again; the button still works. */
const MAX_FAILURES = 5;

type Options = { publicKey: RequestOptionsJSON; at: number };

export function usePasskeyLogin({ enabled, onSession, onError }: {
  /** The `passkeys` switch is on and the screen wants it (not during the second step). */
  enabled: boolean;
  onSession: (session: { token: string; user: Me; reactivated: boolean }) => Promise<void> | void;
  /** An ApiError, or a PasskeyError other than `cancelled` (closing the device's prompt needs no message). */
  onError: (error: unknown) => void;
}) {
  const on = enabled && supported();
  // null until the options say where passkeys belong; false on another address.
  const [fits, setFits] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);
  const options = useRef<Options | null>(null);
  const fetching = useRef<Promise<Options> | null>(null);
  const suggestions = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const busyRef = useRef(false);
  const failures = useRef(0);
  const callbacks = useRef({ onSession, onError });
  callbacks.current = { onSession, onError };

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; suggestions.current?.abort(); };
  }, []);

  // One request for options at a time: a tap while the screen's own request is on its way waits for it.
  const freshOptions = useCallback((): Promise<Options> => {
    const current = options.current;
    if (current && Date.now() - current.at < FRESH_MS) return Promise.resolve(current);
    if (!fetching.current) {
      fetching.current = Auth.passkeyOptions()
        .then((r) => {
          options.current = { publicKey: r.publicKey, at: Date.now() };
          if (alive.current) setFits(addressFits(r.publicKey.rpId));
          return options.current;
        })
        .finally(() => { fetching.current = null; });
    }
    return fetching.current;
  }, []);

  /** Sends the device's answer. The challenge is used up whatever the answer, so the next attempt gets new options. */
  const finish = useCallback(async (credential: CredentialJSON, rpId: string) => {
    busyRef.current = true;
    setBusy(true);
    options.current = null;
    try {
      const session = await Auth.passkeyLogin(credential);
      await callbacks.current.onSession(session);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'PASSKEY_UNKNOWN') {
        const detail = (error.details?.[0] || {}) as { credentialId?: string };
        forgetUnknownPasskey(rpId, String(detail.credentialId || credential.id));
      }
      callbacks.current.onError(error);
      failures.current += 1;
      if (alive.current && failures.current < MAX_FAILURES) setRound((n) => n + 1);
    } finally {
      busyRef.current = false;
      if (alive.current) setBusy(false);
    }
  }, []);

  // The suggestions request: started when the screen opens and again after each attempt.
  useEffect(() => {
    if (!on) return;
    let stopped = false;
    const ctl = new AbortController();
    suggestions.current = ctl;
    (async () => {
      let o: Options;
      try {
        o = await freshOptions();
      } catch {
        return; // Switched off, too many tries or offline: the button tries again and says why.
      }
      if (stopped || !addressFits(o.publicKey.rpId) || !(await autofillAvailable()) || stopped) return;
      const began = Date.now();
      let credential: CredentialJSON;
      try {
        credential = await getPasskey(o.publicKey, { autofill: true, signal: ctl.signal });
      } catch {
        // Stopped for the button or on leaving: nothing to do. Ended by itself after a while
        // (the member closed the device's prompt): offer the suggestions again.
        if (!stopped && !ctl.signal.aborted && Date.now() - began > REARM_AFTER_MS && alive.current) setRound((n) => n + 1);
        return;
      }
      if (stopped || ctl.signal.aborted) return;
      await finish(credential, o.publicKey.rpId);
    })();
    return () => { stopped = true; ctl.abort(); };
  }, [on, round, freshOptions, finish]);

  /** The button: asks the device for a passkey (a prompt listing the passkeys it has for Sambandh). */
  const start = useCallback(async () => {
    if (!on || busyRef.current) return;
    suggestions.current?.abort();
    let o: Options;
    try {
      o = await freshOptions();
    } catch (error) {
      callbacks.current.onError(error);
      return;
    }
    if (!addressFits(o.publicKey.rpId)) {
      callbacks.current.onError(new PasskeyError('address', 'Passkeys cannot be used on this web address. Open www.sambandh.online and try again.'));
      return;
    }
    let credential: CredentialJSON;
    try {
      credential = await getPasskey(o.publicKey);
    } catch (error) {
      if (!(error instanceof PasskeyError && error.code === 'cancelled')) callbacks.current.onError(error);
      if (alive.current) setRound((n) => n + 1);
      return;
    }
    await finish(credential, o.publicKey.rpId);
  }, [on, freshOptions, finish]);

  return {
    /** Show the button: the switch is on, the browser has passkeys and this address can use them. */
    available: on && fits !== false,
    /** The email field may offer passkeys among its suggestions (its autocomplete ends in "webauthn"). */
    suggest: on,
    busy,
    start,
  };
}
