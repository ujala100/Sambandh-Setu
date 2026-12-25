import React, { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import { Auth, errorMessage } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { Loading, ResultView, Screen } from '../../ui';
import { maskEmail } from '../../utils/format';

/** Links are 32 random bytes in base64url (services/otpService.js on the server). */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/**
 * The token travels in the address fragment (#t=...), which browsers never send to a server, so it
 * is not written to any request log. It is read when the app starts, before navigation can rewrite
 * the address, and then taken out of the address bar and the browser history.
 */
let startHash = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.hash : '';

const tokenFrom = (hash: string) => {
  const t = new URLSearchParams(hash.replace(/^#/, '')).get('t');
  return t && TOKEN.test(t) ? t : null;
};

function takeWebToken(): string | null {
  if (typeof window === 'undefined') return null;
  const token = tokenFrom(window.location.hash) || tokenFrom(startHash);
  startHash = '';
  try {
    if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  } catch { /* the address keeps the fragment; the token is single-use either way */ }
  return token;
}

type Outcome =
  | { kind: 'checking' }
  | { kind: 'confirmed'; signedIn: boolean }
  | { kind: 'other'; email: string }
  | { kind: 'already' }
  | { kind: 'failed'; message: string };

/**
 * "Confirm your email" from the link in the sign-up email (valid once, for 24 hours). Works signed
 * in or out: the same member gets a fresh session; anyone else only learns that the address is
 * confirmed and is asked to log in.
 */
export default function EmailLink({ navigation }: any) {
  const { user, startSession, signOut } = useAuth();
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'checking' });
  const started = useRef(false);
  // In the apps the link arrives as the opening address (or a later one while the app is open).
  const nativeUrl = Linking.useURL();

  useEffect(() => {
    if (started.current) return;
    let token: string | null = null;
    if (Platform.OS === 'web') token = takeWebToken();
    else if (nativeUrl) token = tokenFrom(nativeUrl.includes('#') ? nativeUrl.slice(nativeUrl.indexOf('#')) : '');
    else return; // wait for the opening address
    started.current = true;
    // Who was signed in when the link was opened (a new session below changes it).
    const me = user;
    (async () => {
      if (!token) {
        setOutcome(me?.emailVerified
          ? { kind: 'already' }
          : { kind: 'failed', message: 'This link is incomplete. Open it again from the email, or log in and ask for a new code.' });
        return;
      }
      try {
        const r = await Auth.verifyEmailLink(token);
        if (r.token && r.user) {
          await startSession(r.token, r.user);
          setOutcome({ kind: 'confirmed', signedIn: true });
        } else if (me) {
          setOutcome({ kind: 'other', email: me.email || '' });
        } else {
          setOutcome({ kind: 'confirmed', signedIn: false });
        }
      } catch (e) {
        setOutcome(me?.emailVerified ? { kind: 'already' } : { kind: 'failed', message: errorMessage(e) });
      }
    })();
  }, [nativeUrl, startSession, user]);

  /** Wherever this person goes next: the member home, onboarding, email confirmation or Log in. */
  const goOn = () => {
    const names: string[] = navigation.getState()?.routeNames ?? [];
    const next = ['Main', 'Onboarding', 'VerifyEmail', 'Login', 'Landing'].find((n) => names.includes(n)) || 'Landing';
    navigation.reset({ index: 0, routes: [next === 'Main' ? { name: 'Main', params: { screen: 'Home' } } : { name: next }] });
  };
  const nextLabel = () => {
    const names: string[] = navigation.getState()?.routeNames ?? [];
    if (names.includes('Main')) return 'Continue to Sambandh';
    if (names.includes('Onboarding')) return 'Continue to your profile';
    if (names.includes('VerifyEmail')) return 'Get a new code';
    return 'Log in';
  };

  if (outcome.kind === 'checking') return <Screen title="Confirm your email" variant="center"><Loading label="Confirming your email address" /></Screen>;

  let view: React.ReactNode;
  if (outcome.kind === 'confirmed') {
    view = (
      <ResultView
        title="Your email address is confirmed"
        message={outcome.signedIn ? 'Thank you for confirming it.' : 'Thank you for confirming it. Log in to continue.'}
        primary={{ label: nextLabel(), onPress: goOn, arrow: true }}
      />
    );
  } else if (outcome.kind === 'already') {
    view = <ResultView title="Your email address is already confirmed" message="There is nothing more to do." primary={{ label: nextLabel(), onPress: goOn, arrow: true }} />;
  } else if (outcome.kind === 'other') {
    view = (
      <ResultView
        title="That email address is confirmed"
        message={`The link was for a different account from the one logged in here (${maskEmail(outcome.email)}). To use that account, log out and log in to it.`}
        primary={{ label: nextLabel(), onPress: goOn, arrow: true }}
        secondary={{ label: 'Log out', onPress: () => { signOut().catch(() => {}); } }}
      />
    );
  } else {
    view = <ResultView tone="amber" icon="time-outline" title="This link can't be used" message={outcome.message} primary={{ label: nextLabel(), onPress: goOn, arrow: true }} />;
  }
  return <Screen variant="none" title="Confirm your email">{view}</Screen>;
}
