/**
 * Passkeys on this device (web only): the browser side of backend/backend/services/passkeys.js.
 * The server sends WebAuthn options as JSON with binary values in base64url; this turns them into what
 * navigator.credentials expects, and the browser's answer back into JSON.
 *
 * The member's fingerprint, face, PIN or screen lock is checked by the device and never reaches us.
 */
import { Platform } from 'react-native';

export type CreationOptionsJSON = {
  rp: { id: string; name: string };
  user: { id: string; name: string; displayName: string };
  challenge: string;
  pubKeyCredParams: { type: 'public-key'; alg: number }[];
  timeout?: number;
  excludeCredentials?: { type: 'public-key'; id: string; transports?: string[] }[];
  authenticatorSelection?: { residentKey?: string; requireResidentKey?: boolean; userVerification?: string; authenticatorAttachment?: string };
  attestation?: string;
  extensions?: Record<string, unknown>;
};
export type RequestOptionsJSON = {
  challenge: string;
  rpId: string;
  timeout?: number;
  userVerification?: string;
  allowCredentials?: { type: 'public-key'; id: string; transports?: string[] }[];
};
export type CredentialJSON = {
  id: string;
  rawId: string;
  type: 'public-key';
  authenticatorAttachment?: string | null;
  clientExtensionResults: Record<string, unknown>;
  response: Record<string, string | string[]>;
};

/** Why a passkey step did not finish, in plain words. `cancelled` needs no message: the member closed the prompt. */
export class PasskeyError extends Error {
  constructor(public code: 'cancelled' | 'exists' | 'unsupported' | 'address' | 'failed', message: string) {
    super(message);
  }
}

const isWeb = () => Platform.OS === 'web' && typeof window !== 'undefined' && typeof navigator !== 'undefined';

/** The browser can make and use passkeys here (a secure page with WebAuthn). */
export const supported = () => isWeb() && window.isSecureContext && typeof window.PublicKeyCredential === 'function' && !!navigator.credentials;

/**
 * Whether this page's address belongs to the passkeys' domain: sambandh.online covers
 * www.sambandh.online. Elsewhere (a preview address) the browser refuses them.
 */
export const addressFits = (rpId: string | null | undefined) => {
  if (!isWeb() || !rpId) return false;
  const host = window.location.hostname.toLowerCase();
  return host === rpId || host.endsWith(`.${rpId}`);
};

/** Passkeys can be offered in the email field's autofill (conditional mediation). */
export async function autofillAvailable(): Promise<boolean> {
  if (!supported()) return false;
  const PKC = window.PublicKeyCredential as any;
  try {
    return typeof PKC.isConditionalMediationAvailable === 'function' && (await PKC.isConditionalMediationAvailable()) === true;
  } catch {
    return false;
  }
}

const fromB64url = (value: string): ArrayBuffer => {
  const b64 = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
};
const toB64url = (buf: ArrayBuffer | ArrayBufferView | null | undefined): string => {
  if (!buf) return '';
  const bytes = buf instanceof ArrayBuffer ? new Uint8Array(buf) : new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const descriptors = (list?: { type: 'public-key'; id: string; transports?: string[] }[]) =>
  (list || []).map((c) => ({ type: c.type, id: fromB64url(c.id), ...(c.transports?.length ? { transports: c.transports as AuthenticatorTransport[] } : {}) }));

const toJSON = (cred: PublicKeyCredential): CredentialJSON => {
  const r = cred.response as any;
  const response: Record<string, string | string[]> = { clientDataJSON: toB64url(r.clientDataJSON) };
  if (r.attestationObject) {
    response.attestationObject = toB64url(r.attestationObject);
    if (typeof r.getTransports === 'function') {
      try { response.transports = r.getTransports(); } catch { /* optional */ }
    }
  } else {
    response.authenticatorData = toB64url(r.authenticatorData);
    response.signature = toB64url(r.signature);
    if (r.userHandle) response.userHandle = toB64url(r.userHandle);
  }
  let extensions: Record<string, unknown> = {};
  try { extensions = (cred.getClientExtensionResults?.() as Record<string, unknown>) || {}; } catch { /* optional */ }
  return { id: cred.id, rawId: toB64url(cred.rawId), type: 'public-key', authenticatorAttachment: (cred as any).authenticatorAttachment ?? null, clientExtensionResults: extensions, response };
};

const fail = (error: any, during: 'create' | 'get'): PasskeyError => {
  const name = error?.name || '';
  if (name === 'NotAllowedError' || name === 'AbortError') return new PasskeyError('cancelled', '');
  if (name === 'InvalidStateError' && during === 'create') return new PasskeyError('exists', 'This device or password manager already has a passkey for your account.');
  if (name === 'SecurityError') return new PasskeyError('address', 'Passkeys cannot be used on this web address. Open www.sambandh.online and try again.');
  if (name === 'NotSupportedError') return new PasskeyError('unsupported', 'This browser cannot make a passkey that works here. Try another browser, or your phone.');
  return new PasskeyError('failed', 'The passkey did not work. Please try again.');
};

/** Makes a passkey on this device (or a phone nearby, or a password manager) for the options from the server. */
export async function createPasskey(options: CreationOptionsJSON): Promise<CredentialJSON> {
  if (!supported()) throw new PasskeyError('unsupported', 'This browser cannot make passkeys. Try Chrome, Safari, Edge or Firefox, or your phone.');
  const publicKey: PublicKeyCredentialCreationOptions = {
    rp: options.rp,
    user: { id: fromB64url(options.user.id), name: options.user.name, displayName: options.user.displayName },
    challenge: fromB64url(options.challenge),
    pubKeyCredParams: options.pubKeyCredParams,
    timeout: options.timeout,
    excludeCredentials: descriptors(options.excludeCredentials),
    authenticatorSelection: options.authenticatorSelection as AuthenticatorSelectionCriteria,
    attestation: (options.attestation || 'none') as AttestationConveyancePreference,
    extensions: options.extensions as AuthenticationExtensionsClientInputs,
  };
  try {
    const cred = (await navigator.credentials.create({ publicKey })) as PublicKeyCredential | null;
    if (!cred) throw new PasskeyError('failed', 'The passkey was not made. Please try again.');
    return toJSON(cred);
  } catch (error) {
    if (error instanceof PasskeyError) throw error;
    throw fail(error, 'create');
  }
}

/**
 * Asks the device for a passkey to sign in. `autofill`: offered in the email field's suggestions
 * (conditional mediation) instead of a prompt; it waits until the member picks one or `signal` aborts.
 */
export async function getPasskey(options: RequestOptionsJSON, { autofill = false, signal }: { autofill?: boolean; signal?: AbortSignal } = {}): Promise<CredentialJSON> {
  if (!supported()) throw new PasskeyError('unsupported', 'This browser cannot use passkeys. Log in with your password.');
  const publicKey: PublicKeyCredentialRequestOptions = {
    challenge: fromB64url(options.challenge),
    rpId: options.rpId,
    timeout: options.timeout,
    userVerification: (options.userVerification || 'required') as UserVerificationRequirement,
    allowCredentials: descriptors(options.allowCredentials),
  };
  try {
    const cred = (await navigator.credentials.get({ publicKey, signal, ...(autofill ? { mediation: 'conditional' as CredentialMediationRequirement } : {}) })) as PublicKeyCredential | null;
    if (!cred) throw new PasskeyError('cancelled', '');
    return toJSON(cred);
  } catch (error) {
    if (error instanceof PasskeyError) throw error;
    throw fail(error, 'get');
  }
}

/**
 * Tells the device's passkey provider that a passkey is not on any account here any more, so it stops
 * offering it (WebAuthn Signal API, where the browser has it). Never throws.
 */
export function forgetUnknownPasskey(rpId: string, credentialId: string) {
  const PKC = isWeb() ? (window.PublicKeyCredential as any) : null;
  if (!PKC || typeof PKC.signalUnknownCredential !== 'function') return;
  PKC.signalUnknownCredential({ rpId, credentialId }).catch(() => {});
}

/** After the member removes passkeys here: the provider hides the ones no longer listed. Never throws. */
export function syncAcceptedPasskeys(rpId: string, userHandle: string, credentialIds: string[]) {
  const PKC = isWeb() ? (window.PublicKeyCredential as any) : null;
  if (!PKC || typeof PKC.signalAllAcceptedCredentials !== 'function') return;
  PKC.signalAllAcceptedCredentials({ rpId, userId: userHandle, allAcceptedCredentialIds: credentialIds }).catch(() => {});
}
