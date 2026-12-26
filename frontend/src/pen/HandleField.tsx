/**
 * The Pen handle field. The server checks the handle a moment after typing stops: free, already
 * yours, taken, too like another member's, or kept back. Kept back are system words, Sambandh's own
 * names and abusive words (never given out), and well-known people's and organisations' names and
 * reserved words (these can be asked for from Pen settings; the team decides). Free handles are
 * suggested from the pen name.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, space } from '../theme';
import { TextField } from '../ui';
import { PenApi, PenHandleCheck } from './api';

/** What the member typed, as a handle: no @, no spaces, lowercase. */
export const cleanHandle = (t: string) => t.trim().replace(/^@+/, '').toLowerCase();
/** For the field's onChangeText: no spaces, lowercase, at most 31 characters (the server says what is wrong with 31). */
export const typedHandle = (t: string) => t.replace(/\s/g, '').toLowerCase().slice(0, 31);

const GOOD = new Set(['available', 'yours']);
/** True when the last check says this handle can be saved. */
export const handleIsGood = (c: PenHandleCheck | null, handle: string) => !!c && c.handle === cleanHandle(handle) && GOOD.has(c.status);
/** True when the last check says this handle cannot be saved now. */
export const handleIsBad = (c: PenHandleCheck | null, handle: string) => !!c && c.handle === cleanHandle(handle) && !GOOD.has(c.status) && c.status !== 'empty';

/** Checks `handle`, with suggestions from `name`, a moment after either stops changing. */
export function useHandleCheck(handle: string, name: string, enabled = true) {
  const [check, setCheck] = useState<PenHandleCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const seq = useRef(0);
  useEffect(() => {
    const n = ++seq.current;
    if (!enabled) { setChecking(false); return; }
    setChecking(true);
    const t = setTimeout(() => {
      PenApi.checkHandle(cleanHandle(handle), name.trim())
        .then((c) => { if (n === seq.current) setCheck(c); })
        .catch(() => { if (n === seq.current) setCheck(null); })
        .finally(() => { if (n === seq.current) setChecking(false); });
    }, 350);
    return () => clearTimeout(t);
  }, [handle, name, enabled]);
  return { check, checking };
}

type Props = {
  value: string;
  onChange: (handle: string) => void;
  check: PenHandleCheck | null;
  checking: boolean;
  /** A save error from the server, shown on the field. */
  error?: string | null;
  /** Shown for a handle that can be asked for. Without it the member is told where to ask. */
  onAsk?: (handle: string) => void;
  /** What a free handle means here, for example "Changing it changes your Pen address". */
  note?: string;
};

export function HandleField({ value, onChange, check, checking, error, onAsk, note }: Props) {
  const handle = cleanHandle(value);
  const current = check && check.handle === handle ? check : null;
  const status = current?.status;
  const good = status === 'available' || status === 'yours';
  const suggestions = (check?.suggestions || []).filter((s) => s !== handle).slice(0, 4);
  return (
    <View style={{ marginBottom: space.lg }}>
      <TextField label="Handle" value={value} onChangeText={(t) => onChange(typedHandle(t))} autoCapitalize="none" autoCorrect={false}
        placeholder="for example ink_and_rain" error={error || null} containerStyle={{ marginBottom: 6 }} />
      <View accessibilityLiveRegion="polite">
        {!handle ? <Text style={styles.line}>Lowercase letters, numbers and underscores, 3 to 30 characters.</Text>
          : !current ? <Text style={styles.line}>{checking ? 'Checking…' : ' '}</Text>
          : good ? (
            <Text style={[styles.line, { color: colors.success }]}>
              {status === 'yours' ? 'This is your handle.' : `@${handle} is free.`}
              <Text style={styles.soft}>{`  Your Pen address: /pen/@${handle}${note ? `. ${note}` : ''}`}</Text>
            </Text>
          ) : (
            <>
              <Text style={[styles.line, !current.canRequest && { color: colors.danger }]}>{current.message || 'That handle is not available.'}</Text>
              {current.canRequest ? (
                onAsk
                  ? <Text style={[styles.line, styles.link, { alignSelf: 'flex-start' }]} onPress={() => onAsk(handle)} accessibilityRole="button">Ask for @{handle}</Text>
                  : <Text style={styles.line}>Once Pen is set up, you can ask for it from Pen settings.</Text>
              ) : null}
            </>
          )}
        {!good && suggestions.length ? (
          <Text style={[styles.line, { marginTop: 4 }]}>
            <Text style={styles.soft}>Free handles: </Text>
            {suggestions.map((s, i) => (
              <Text key={s}>
                {i ? <Text style={styles.soft}>  ·  </Text> : null}
                <Text style={styles.link} onPress={() => onChange(s)} accessibilityRole="button" accessibilityLabel={`Use @${s}`}>{s}</Text>
              </Text>
            ))}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.textSoft },
  soft: { fontFamily: fonts.regular, color: colors.muted },
  link: { fontFamily: fonts.semibold, color: colors.primaryText },
});
