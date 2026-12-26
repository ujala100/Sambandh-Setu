import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '../api';
import { colors, fonts, space } from '../theme';
import { Button, ButtonRow, CheckRow } from '../ui';
import { MEET_GENDERS, MEET_TEXT, toggleMeetGender } from '../content/matching';

type Props = {
  initial?: string[];
  /** Saves the choice (PUT /me/matching `date`); an error is shown under the choices. */
  onSave: (genders: string[]) => Promise<void>;
  saveLabel: string;
  onCancel?: () => void;
  cancelLabel?: string;
  intro?: string;
};

/**
 * "Who would you like to meet?" for Date: Women, Men, Non-binary people, or Everyone. Used in
 * Discover (members who have not chosen yet) and where Date is turned on in Settings > Matching.
 */
export function MeetChooser({ initial = [], onSave, saveLabel, onCancel, cancelLabel = 'Not now', intro }: Props) {
  const [genders, setGenders] = useState<string[]>(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!genders.length) { setError(MEET_TEXT.required); return; }
    setBusy(true);
    setError(null);
    try { await onSave(genders); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <View>
      {intro ? <Text style={styles.body}>{intro}</Text> : null}
      <View accessibilityRole="none" accessibilityLabel={MEET_TEXT.question}>
        {MEET_GENDERS.map((g) => (
          <CheckRow key={g.value} label={g.label} checked={genders.includes(g.value)} onPress={() => { setGenders((cur) => toggleMeetGender(cur, g.value)); setError(null); }} />
        ))}
      </View>
      {error ? <Text style={styles.err} accessibilityLiveRegion="polite">{error}</Text> : null}
      <Text style={styles.small}>{MEET_TEXT.note}</Text>
      <ButtonRow style={{ marginTop: space.md }}>
        {onCancel ? <Button title={cancelLabel} variant="ghost" onPress={onCancel} /> : null}
        <Button title={saveLabel} onPress={save} loading={busy} />
      </ButtonRow>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.textSoft, marginBottom: space.sm },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted, marginTop: space.sm },
  err: { fontFamily: fonts.medium, fontSize: 13, color: colors.danger, marginTop: 6 },
});
