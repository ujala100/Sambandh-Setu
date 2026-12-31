import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * What a visitor came for from a guide page: /signup?from=guide-<slug>&interest=<community> for an open
 * community, or &private=1 for the confidential ones (never named on the page). It is kept on this
 * device through sign-up, signing in and onboarding, so Home can lead to Settings > Personalised
 * matchmaking afterwards (owner directive of 30 Dec 2026, section 14: keep the intention through
 * onboarding). Nothing about the person is sent until they are signed in; then only the community's
 * key, as interest from a guide (backend services/matchmaking/communities.js interest()).
 */
export type MatchmakingIntent = { interest?: string; private?: boolean; from?: string; at: string; sent?: boolean };

const STORE_KEY = 'setu.matchmaking.intent';
const COMMUNITY_KEY = /^[a-z][a-z0-9_]{1,40}$/;
const GUIDE_SLUG = /^[a-z0-9-]{2,80}$/;
/** An intention older than this is dropped: the visitor has moved on. */
const KEEP_DAYS = 30;

export const intentFromParams = (params: Record<string, unknown> | undefined, from?: string | null): MatchmakingIntent | null => {
  const interest = typeof params?.interest === 'string' && COMMUNITY_KEY.test(params.interest) ? params.interest : undefined;
  const priv = params?.private === '1' || params?.private === 1 || params?.private === true;
  if (!interest && !priv) return null;
  return { ...(interest ? { interest } : { private: true }), ...(from && GUIDE_SLUG.test(from) ? { from } : {}), at: new Date().toISOString() };
};

export const saveIntent = async (intent: MatchmakingIntent) => {
  try { await AsyncStorage.setItem(STORE_KEY, JSON.stringify(intent)); } catch { /* the note is a convenience, never worth an error */ }
};

export const loadIntent = async (): Promise<MatchmakingIntent | null> => {
  try {
    const raw = await AsyncStorage.getItem(STORE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as MatchmakingIntent;
    const fresh = typeof v?.at === 'string' && Date.now() - Date.parse(v.at) < KEEP_DAYS * 86400000;
    const valid = (typeof v.interest === 'string' && COMMUNITY_KEY.test(v.interest)) || v.private === true;
    if (!fresh || !valid) { await AsyncStorage.removeItem(STORE_KEY); return null; }
    return v;
  } catch { return null; }
};

export const clearIntent = async () => {
  try { await AsyncStorage.removeItem(STORE_KEY); } catch { /* nothing to do */ }
};
