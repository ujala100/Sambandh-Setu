/**
 * Settings > Password & Security > Passkeys (backend services/passkeys.js): logging in with the
 * screen lock of a phone or computer instead of the password, on the website.
 *
 * - Adding asks for the password first (an account without one: a log-in in the last 15 minutes),
 *   then the device makes the passkey; the member is emailed. The device's prompt opens from the tap
 *   on Continue; if it did not open (Safari can ask for a tap of its own), "Make the passkey" asks
 *   again with the same options, which work for 6 minutes.
 * - With the `passkeys` switch off the list stays, so a member can still rename or remove passkeys.
 * - The browser's password manager is told which passkeys the account still has, on each visit and
 *   after a removal, so it stops offering removed ones where the browser can be told (Signal API).
 */
import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { ApiError, Passkey, PasskeyApi, PasskeyState, errorMessage } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useLive } from '../../context/LiveContext';
import { useLoad } from '../../hooks/useAsync';
import { CreationOptionsJSON, PasskeyError, addressFits, createPasskey, supported, syncAcceptedPasskeys } from '../../passkeys/webAuthn';
import { colors, fonts, space } from '../../theme';
import { Button, ButtonRow, Card, CheckItem, ConfirmDialog, ErrorState, InfoNote, Loading, PasswordField, Sheet, TextField, TextLink, useToast } from '../../ui';
import { formatDate } from '../../utils/format';
import { SettingsPage } from './SettingsHome';

const LABEL_MAX = 60;

/** Tells the browser which passkeys the account still has. Never throws. */
const tellBrowser = (state: PasskeyState, before?: PasskeyState | null) => {
  const rpId = state.rpId || before?.rpId;
  const handle = state.userHandle || before?.userHandle;
  if (rpId && handle && addressFits(rpId)) syncAcceptedPasskeys(rpId, handle, state.passkeys.map((p) => p.credentialId));
};

function describe(p: Passkey) {
  const where = p.synced ? 'Synced across your devices' : 'Saved on one device';
  const provider = p.provider && p.provider !== p.label ? `${p.provider}. ` : '';
  const used = p.lastUsedAt ? `Last used ${formatDate(p.lastUsedAt)}.` : 'Not used to log in yet.';
  return { first: `${provider}${where}.`, second: `Added ${formatDate(p.createdAt)}. ${used}` };
}

/**
 * Adding a passkey: the password (if the account has one), then the device's prompt. `onAdded` gets
 * the new list. The options are kept so a second tap can ask the device again without the password.
 */
function AddPasskey({ visible, hasPassword, onClose, onAdded }: { visible: boolean; hasPassword: boolean; onClose: () => void; onAdded: (state: PasskeyState, emailed: boolean) => void }) {
  const [password, setPassword] = useState('');
  const [options, setOptions] = useState<CreationOptionsJSON | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) return;
    setPassword(''); setOptions(null); setError(null); setBusy(false);
  }, [visible]);

  const make = async (publicKey: CreationOptionsJSON) => {
    let credential;
    try {
      credential = await createPasskey(publicKey);
    } catch (e) {
      // Closing the device's prompt needs no message; the button below asks again.
      if (!(e instanceof PasskeyError && e.code === 'cancelled')) setError(errorMessage(e));
      return;
    }
    try {
      const r = await PasskeyApi.add(credential);
      onAdded(r, r.emailed);
    } catch (e) {
      // The options are used up (or too old): start again from the password.
      setOptions(null);
      setError(errorMessage(e));
    }
  };

  const start = async () => {
    setError(null);
    if (hasPassword && !password) return setError('Enter your password');
    setBusy(true);
    try {
      const { publicKey } = await PasskeyApi.addOptions(hasPassword ? password : undefined);
      setPassword('');
      setOptions(publicKey);
      await make(publicKey);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const again = async () => {
    if (!options) return;
    setError(null);
    setBusy(true);
    try { await make(options); } finally { setBusy(false); }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Add a passkey" maxWidth={480}>
      {options ? (
        <>
          <Text style={[styles.body, { marginBottom: space.md }]}>
            Your device asks for your fingerprint, face, PIN or pattern, then saves the passkey. If nothing opened, or you closed it, ask again.
          </Text>
          {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginBottom: space.md }} /> : null}
          <ButtonRow>
            <Button title="Cancel" variant="ghost" onPress={onClose} />
            <Button title="Make the passkey" icon="key-outline" onPress={again} loading={busy} />
          </ButtonRow>
        </>
      ) : (
        <>
          <Text style={[styles.body, { marginBottom: space.md }]}>
            {hasPassword
              ? 'First confirm it is you. Then your device asks for your fingerprint, face, PIN or pattern, and saves the passkey, in your password manager if you use one.'
              : 'Your device asks for your fingerprint, face, PIN or pattern, and saves the passkey, in your password manager if you use one.'}
          </Text>
          {hasPassword ? (
            <PasswordField label="Your password" required value={password} onChangeText={(t) => { setPassword(t); setError(null); }} autoComplete="current-password" onSubmitEditing={start} />
          ) : null}
          {error ? <InfoNote tone="red" icon="alert-circle" text={error} style={{ marginBottom: space.md }} /> : null}
          <Button title="Continue" onPress={start} loading={busy} />
        </>
      )}
    </Sheet>
  );
}

function RenamePasskey({ passkey, onClose, onSaved }: { passkey: Passkey | null; onClose: () => void; onSaved: (state: PasskeyState) => void }) {
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The field starts from the passkey's name in the same render that opens the sheet (not an effect
  // after it), so nothing typed at once is overwritten.
  const [openFor, setOpenFor] = useState<string | null>(null);
  if ((passkey?.id || null) !== openFor) {
    setOpenFor(passkey?.id || null);
    if (passkey) { setLabel(passkey.label); setError(null); setBusy(false); }
  }
  const save = async () => {
    if (!passkey) return;
    if (!label.trim()) return setError('Enter a name');
    setBusy(true);
    try { onSaved(await PasskeyApi.rename(passkey.id, label.trim())); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={!!passkey} onClose={onClose} title="Rename passkey" maxWidth={460}>
      <Text style={[styles.body, { marginBottom: space.md }]}>A name that tells you where this passkey is, such as "My phone" or "Work laptop".</Text>
      <TextField label="Name" required value={label} onChangeText={(t) => { setLabel(t.slice(0, LABEL_MAX)); setError(null); }} counter={LABEL_MAX} error={error} onSubmitEditing={save} />
      <Button title="Save" onPress={save} loading={busy} disabled={!label.trim()} />
    </Sheet>
  );
}

export function Passkeys({ navigation }: any) {
  const { user } = useAuth();
  const toast = useToast();
  const on = useLive().on('passkeys');
  const { data, setData, error, loading, reload } = useLoad(() => PasskeyApi.list());
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<Passkey | null>(null);
  const [removing, setRemoving] = useState<Passkey | null>(null);
  const [busy, setBusy] = useState(false);

  // Once a visit: passkeys removed elsewhere (another browser, a password reset) stop being offered here.
  const told = useRef(false);
  useEffect(() => {
    if (!data || told.current) return;
    told.current = true;
    tellBrowser(data);
  }, [data]);

  const page = (children: React.ReactNode) => (
    <SettingsPage active="security" title="Passkeys" subtitle="Log in with the screen lock of your phone or computer.">{children}</SettingsPage>
  );
  if (loading && !data) return page(<Loading />);
  if (error && !data) return page(<ErrorState message={error} onRetry={reload} />);
  if (!data) return page(null);

  const passkeys = data.passkeys;
  const web = Platform.OS === 'web';
  const fits = addressFits(data.rpId);

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    try {
      const next = await PasskeyApi.remove(removing.id);
      tellBrowser(next, data);
      setData(next);
      setRemoving(null);
      toast.show('Passkey removed');
    } catch (e) {
      toast.show(errorMessage(e), 'error');
      if (e instanceof ApiError && e.status === 404) { setRemoving(null); reload(); }
    } finally {
      setBusy(false);
    }
  };

  // Why a passkey cannot be added here, if it cannot.
  const blocked = !on
    ? 'Adding passkeys and logging in with them is switched off for now. The passkeys you added are kept and work again when it is back on. You can still rename or remove them.'
    : !web
      ? 'Passkeys work on the Sambandh website for now. To add one, open www.sambandh.online in the browser on this phone or on your computer, and log in there.'
      : !supported()
        ? 'This browser cannot make passkeys. Use a recent version of Chrome, Safari, Edge or Firefox, or your phone.'
        : !fits
          ? 'Passkeys work only on www.sambandh.online. Open it there to add one.'
          : passkeys.length >= data.max
            ? `You have ${data.max} passkeys, the most an account can keep. Remove one you no longer use to add another.`
            : null;

  return page(
    <>
      <Card>
        <Text style={styles.h} accessibilityRole="header">Log in without typing your password</Text>
        <Text style={[styles.body, { marginBottom: space.md }]}>
          A passkey lets you log in with what unlocks your phone or computer: your fingerprint, face, PIN or pattern.
        </Text>
        <CheckItem icon="finger-print-outline" tone="blue" text="Your device checks your fingerprint, face or PIN. It never reaches Sambandh: we keep only a key that can check a log-in, not make one." />
        <CheckItem icon="globe-outline" tone="blue" text="A passkey works only on sambandh.online, so a site pretending to be Sambandh cannot use it." />
        <CheckItem icon="sync-outline" tone="blue" text="A passkey saved in Google Password Manager, iCloud Keychain or another password manager also works on your other devices that use it." />
        <CheckItem icon="key-outline" tone="blue" text="Your password keeps working. If you reset it, your passkeys are removed, and you can add them again." />
      </Card>

      <Card style={{ marginTop: space.lg }}>
        <Text style={styles.h} accessibilityRole="header">Your passkeys</Text>
        {passkeys.length === 0 ? <Text style={styles.body}>None yet.</Text> : null}
        {passkeys.map((p) => {
          const d = describe(p);
          return (
            <View key={p.id} style={styles.row}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.label} numberOfLines={2}>{p.label}</Text>
                <Text style={styles.small}>{d.first}</Text>
                <Text style={styles.small}>{d.second}</Text>
              </View>
              <View style={styles.actions}>
                <TextLink title="Rename" size={13} onPress={() => setRenaming(p)} />
                <TextLink title="Remove" size={13} color={colors.dangerStrong} onPress={() => setRemoving(p)} />
              </View>
            </View>
          );
        })}
        {blocked ? (
          <InfoNote tone={on ? 'blue' : 'amber'} icon={on ? 'information-circle' : 'time-outline'} text={blocked} style={{ marginTop: space.md }} />
        ) : (
          <Button title="Add a passkey" icon="add" variant={passkeys.length ? 'secondary' : 'primary'} onPress={() => setAdding(true)} style={{ marginTop: space.md }} />
        )}
      </Card>

      <Text style={[styles.small, { marginTop: space.lg }]}>
        A removed passkey stops working at once. Your device or password manager may keep showing it until you delete it there.
      </Text>

      <AddPasskey visible={adding} hasPassword={!!user?.hasPassword} onClose={() => setAdding(false)}
        onAdded={(next, emailed) => {
          setData(next);
          tellBrowser(next, data);
          setAdding(false);
          toast.show(emailed ? 'Passkey added. We emailed you about it.' : 'Passkey added');
        }} />
      <RenamePasskey passkey={renaming} onClose={() => setRenaming(null)} onSaved={(next) => { setData(next); setRenaming(null); toast.show('Passkey renamed'); }} />
      <ConfirmDialog visible={!!removing} title={`Remove "${removing?.label || ''}"?`}
        message="You will not be able to log in with this passkey any more."
        confirmLabel="Remove" destructive icon="key-outline" busy={busy} onCancel={() => setRemoving(null)} onConfirm={remove} />
    </>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text, marginBottom: 8 },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.textSoft },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  label: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text, marginBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: space.md },
  actions: { flexDirection: 'row', gap: space.lg, paddingTop: 2 },
});
