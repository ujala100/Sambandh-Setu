import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Devices the member trusted after the second sign-in step (backend services/trustedDevices.js): the
 * server gives this device a token that skips the authenticator code for 24 hours, and the app sends
 * it with the next password or emailed-code step. Kept on the device only, at most 5 (one per account
 * used here), and dropped once expired. Signing out keeps them: the trust belongs to the device; the
 * member removes it in Password & Security, and a password change ends it everywhere.
 */
const KEY = 'setu.trustedDevices';
const MAX = 5;
export type DeviceTrust = { token: string; expiresAt: string };

const valid = (e: any): e is DeviceTrust =>
  !!e && typeof e.token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(e.token) && typeof e.expiresAt === 'string' && Date.parse(e.expiresAt) > Date.now();

async function read(): Promise<DeviceTrust[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter(valid) : [];
  } catch {
    return [];
  }
}

export const deviceTrust = {
  /** The tokens to present at sign-in (unexpired only). */
  async tokens(): Promise<string[]> {
    return (await read()).slice(0, MAX).map((e) => e.token);
  },
  async add(entry: DeviceTrust) {
    if (!valid(entry)) return;
    const list = [entry, ...(await read()).filter((e) => e.token !== entry.token)].slice(0, MAX);
    try { await AsyncStorage.setItem(KEY, JSON.stringify(list)); } catch { /* private mode: the code is asked next time */ }
  },
};
