/**
 * CareersInvite (/careers/invite/:token): an invitation to the hiring team. Shows what it is for (the
 * hiring role, its access, a hiring partner, the invited address masked), then signs in or creates a
 * careers account with the invited address, confirms the address when the server needs it, and
 * accepts. Accepting opens the hiring console.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { colors, fonts, space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { Button, EmptyState, ErrorState, InfoNote, Loading, SuccessMark, TextLink } from '../../ui';
import { Careers, errorMessage } from '../../careers/api';
import { useCareers } from '../../careers/CareersContext';
import { useDocumentMeta } from '../../careers/meta';
import { formatDate } from '../../careers/format';
import type { Invitation } from '../../careers/types';
import { Banner, BulletList, CareersLayout, KeyValueList, Panel, careersStyles, isCode } from '../../careers/ui';
import { AuthSwitch, SeparateNote, VerifyEmailPanel, authStyles } from '../../careers/ui/candidate-auth';
import { isNotFound, useResource } from '../../careers/ui/candidate-kit';

/** The API masks the invited address as first letter, "***", then the domain. */
const mask = (email: string) => {
  const [local, domain] = String(email || '').split('@');
  return domain ? `${local.slice(0, 1)}***@${domain}`.toLowerCase() : '';
};

export function CareersInvite() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const token = route.params?.token ? String(route.params.token) : '';
  const { wide } = useLayout();
  const { ready, account, me, staff, signOut, loadStaff, refresh } = useCareers();
  useDocumentMeta({ title: 'Hiring team invitation · Sambandh Setu', noindex: true });
  const inv = useResource(() => Careers.invitation(token), [token], !!token);
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [joined, setJoined] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);

  const openConsole = async () => {
    setOpening(true);
    try { await loadStaff(true); } finally { setOpening(false); }
    if (typeof nav.replace === 'function') nav.replace('ConsoleHome');
    else nav.navigate('ConsoleHome');
  };

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await Careers.acceptInvitation(token);
      const notice = typeof res?.notice === 'string' ? res.notice : '';
      await loadStaff(true);
      refresh();
      if (notice) setJoined(notice);
      else if (typeof nav.replace === 'function') nav.replace('ConsoleHome');
      else nav.navigate('ConsoleHome');
    } catch (e) {
      setError(e);
      if (isCode(e, 'INVITE_EXPIRED', 'INVITE_NOT_FOUND')) inv.reload();
      if (isCode(e, 'EMAIL_NOT_VERIFIED')) refresh();
    } finally {
      setBusy(false);
    }
  };

  const changeAccount = async () => {
    setError(null);
    await signOut();
  };

  const onTeam = !!me?.hiringAccess || !!staff;
  let body: React.ReactNode;

  if (joined !== null) {
    body = (
      <View style={styles.narrow}>
        <SuccessMark size={96} />
        <Text style={[styles.title, { textAlign: 'center' }]} accessibilityRole="header">You've joined the hiring team</Text>
        <InfoNote tone="amber" text={joined} style={{ marginVertical: space.lg }} />
        <Text style={[careersStyles.body, { textAlign: 'center', marginBottom: space.lg }]}>
          We'll let you know when you can open the hiring console. Until then, your careers account works as usual.
        </Text>
        <Button title="Go to the careers site" variant="outline" onPress={() => nav.navigate('CareersHome')} />
      </View>
    );
  } else if (!token || isNotFound(inv.error) || isCode(error, 'INVITE_NOT_FOUND')) {
    body = (
      <View style={styles.narrow}>
        <EmptyState icon="link-outline" title="This invitation link isn't valid"
          text={`${errorMessage(inv.error || error, 'This invitation link is not complete. Open the full link from the invitation email.')} If you were expecting an invitation, ask the person who invited you to send a new link.`} />
        <View style={{ gap: space.sm, marginTop: space.lg }}>
          {onTeam ? <Button title="Open the hiring console" onPress={openConsole} loading={opening} /> : null}
          <Button title="Go to the careers site" variant="outline" onPress={() => nav.navigate('CareersHome')} />
        </View>
      </View>
    );
  } else if (inv.loading && !inv.data) {
    body = <Loading label="Opening the invitation" />;
  } else if (inv.error && !inv.data) {
    body = <ErrorState message={errorMessage(inv.error)} onRetry={inv.retry} />;
  } else if (inv.data && (inv.data.expired || isCode(error, 'INVITE_EXPIRED'))) {
    body = (
      <View style={styles.narrow}>
        <EmptyState icon="time-outline" tint="amber" title="This invitation has expired"
          text={`Invitation links work for a limited time${inv.data.expiresAt ? ` (this one ended on ${formatDate(inv.data.expiresAt)})` : ''}. Ask ${inv.data.invitedBy || 'the person who invited you'} to send you a new link.`} />
        <View style={{ marginTop: space.lg }}>
          <Button title="Go to the careers site" variant="outline" onPress={() => nav.navigate('CareersHome')} />
        </View>
      </View>
    );
  } else if (inv.data) {
    const d = inv.data;
    const wrong = !!account && !!d.email && mask(account.email) !== d.email.toLowerCase();
    let action: React.ReactNode;
    if (!ready) action = <Loading label="Checking your careers account" />;
    else if (!account) {
      action = (
        <AuthSwitch initial="join" next={{ name: 'CareersInvite', params: { token } }} onDone={(r) => setCodeSent(r.codeSent)}
          emailHint={`Use the email address this invitation was sent to (${d.email}).`} />
      );
    } else {
      action = (
        <View style={authStyles.card}>
          <SeparateNote style={{ marginBottom: space.lg }} />
          <Text style={careersStyles.label}>Signed in to Careers as</Text>
          <Text style={[careersStyles.body, { color: colors.text, marginBottom: space.xs }]}>{account.email}</Text>
          <TextLink title="Use a different account" size={13} color={colors.primaryText} onPress={changeAccount} style={{ alignSelf: 'flex-start', marginBottom: space.lg }} />
          {wrong ? (
            <Banner tone="warning" title="This invitation is for a different email address"
              text={`It was sent to ${d.email}. Sign out, then sign in or create an account with that address.`} action="Sign out" onAction={changeAccount} />
          ) : onTeam ? (
            <View style={{ gap: space.md }}>
              <Banner tone="info" text="This careers account already has hiring access. To change your hiring role, ask an administrator." />
              <Button title="Open the hiring console" onPress={openConsole} loading={opening} />
            </View>
          ) : me?.emailVerificationRequired || isCode(error, 'EMAIL_NOT_VERIFIED') ? (
            <VerifyEmailPanel sent={codeSent} intro="Confirm your email address to accept the invitation." onVerified={() => setError(null)} />
          ) : (
            <View style={{ gap: space.md }}>
              {error ? (
                <Banner tone="error" text={errorMessage(error)}
                  action={isCode(error, 'WRONG_ACCOUNT') ? 'Sign out' : isCode(error, 'ALREADY_ON_TEAM') ? 'Open the console' : undefined}
                  onAction={isCode(error, 'WRONG_ACCOUNT') ? changeAccount : isCode(error, 'ALREADY_ON_TEAM') ? openConsole : undefined} />
              ) : null}
              <Button title="Accept the invitation" arrow onPress={accept} loading={busy} />
              <Text style={careersStyles.caption}>
                {d.partner && (d.partner as Invitation['partner'] & { approved?: boolean })?.approved === false
                  ? 'You can open the hiring console once the hiring partner is approved.'
                  : 'The hiring console opens next.'}
              </Text>
            </View>
          )}
        </View>
      );
    }
    body = (
      <View style={[styles.split, !wide && { flexDirection: 'column' }]}>
        <View style={{ flex: wide ? 1 : undefined, minWidth: 0 }}><Details inv={d} /></View>
        <View style={{ width: wide ? 460 : '100%' }}>{action}</View>
      </View>
    );
  } else {
    body = <Loading label="Opening the invitation" />;
  }

  return <CareersLayout active="auth" maxWidth={1040}>{body}</CareersLayout>;
}

function Details({ inv }: { inv: Invitation }) {
  const partner = inv.partner as (NonNullable<Invitation['partner']> & { approved?: boolean }) | null;
  return (
    <View>
      <Text style={styles.eyebrow}>Hiring team invitation</Text>
      <Text style={styles.title} accessibilityRole="header">Join the Sambandh Setu hiring team</Text>
      <Text style={[careersStyles.body, { marginTop: space.xs }]}>
        {inv.invitedBy ? `${inv.invitedBy} invited you` : 'You have been invited'} to help with hiring at Sambandh Setu{partner?.name ? ` for ${partner.name}` : ''}.
      </Text>
      <Panel style={{ marginTop: space.lg }}>
        <KeyValueList items={[
          { label: 'Hiring role', value: inv.roleName || inv.role },
          { label: 'Access', value: inv.scopeName },
          { label: 'Hiring partner', value: partner?.name },
          { label: 'Sent to', value: inv.email },
          { label: 'Invited by', value: inv.invitedBy },
          { label: 'Link expires', value: inv.expiresAt ? formatDate(inv.expiresAt) : '' },
        ]} />
      </Panel>
      {partner && partner.approved === false ? (
        <Banner tone="warning" style={{ marginTop: space.md }}
          text={`${partner.name} hasn't been approved as a hiring partner yet. You can accept now, and open the hiring console once it is approved.`} />
      ) : null}
      <View style={{ marginTop: space.lg }}>
        <BulletList items={[
          'The hiring console is where the team manages roles and reviews applications.',
          'Your access comes from this invitation. An administrator can change or remove it at any time.',
          'The link works once. To accept, sign in to a careers account with the invited email address, or create one.',
        ]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  narrow: { width: '100%', maxWidth: 520, alignSelf: 'center', paddingVertical: space.lg },
  split: { flexDirection: 'row', alignItems: 'flex-start', gap: space.xl, paddingVertical: space.md },
  eyebrow: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.primaryText, marginBottom: space.xs },
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 36, color: colors.navy },
});
