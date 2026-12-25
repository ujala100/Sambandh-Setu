/**
 * CareersAlertStop (/careers/alerts/:id/stop?t=…): the link at the end of a job alert email. Opening it
 * only says which alert it is about (mail scanners open links); the button turns that alert's emails
 * off. No sign-in is needed: the link itself is the proof (services/hiring/alerts.js stopToken).
 */
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { space } from '../../theme';
import { EmptyState, Loading } from '../../ui';
import { Careers, errorMessage } from '../../careers/api';
import { useDocumentMeta } from '../../careers/meta';
import { Banner, Button, CareersLayout, NavLink, Panel, careersStyles } from '../../careers/ui';

type State = { kind: 'loading' } | { kind: 'ready'; name: string; email: boolean } | { kind: 'stopped'; name: string } | { kind: 'invalid'; message: string };

export function CareersAlertStop({ route }: any) {
  const id = typeof route.params?.id === 'string' ? route.params.id : '';
  const token = typeof route.params?.t === 'string' ? route.params.t : '';
  const [state, setState] = useState<State>(() => (id && token ? { kind: 'loading' }
    : { kind: 'invalid', message: 'This link is not complete. Open it again from the email, or manage your alerts in your careers account.' }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useDocumentMeta({ title: 'Stop job alert emails · Careers · Sambandh Setu', noindex: true });

  useEffect(() => {
    if (!id || !token) return undefined;
    let live = true;
    Careers.alertStopInfo(id, token).then(
      (r) => { if (live) setState({ kind: 'ready', name: r.name, email: r.email }); },
      (e) => { if (live) setState({ kind: 'invalid', message: errorMessage(e) }); },
    );
    return () => { live = false; };
  }, [id, token]);

  const stop = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await Careers.alertStop(id, token);
      setState({ kind: 'stopped', name: r.name });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const manage = (
    <NavLink screen="CareersDashboard" params={{ tab: 'alerts' }} style={{ alignSelf: 'flex-start', marginTop: space.md }}>
      <Text style={careersStyles.link}>Manage your job alerts</Text>
    </NavLink>
  );

  return (
    <CareersLayout active="me" maxWidth={640}>
      <Text style={[careersStyles.h1, { marginBottom: space.lg }]} accessibilityRole="header">Job alert emails</Text>
      {state.kind === 'loading' ? <Loading label="Checking the link" /> : null}
      {state.kind === 'invalid' ? (
        <Panel>
          <EmptyState icon="link-outline" title="This link does not work" text={state.message} />
          {manage}
        </Panel>
      ) : null}
      {state.kind === 'ready' ? (
        <Panel>
          {state.email ? (
            <View>
              <Text style={careersStyles.body}>Stop the emails about new roles for your alert “{state.name}”? The alert stays in your careers account, where you can still see new roles or delete it.</Text>
              {error ? <Banner tone="error" text={error} style={{ marginTop: space.md }} /> : null}
              <View style={{ flexDirection: 'row', marginTop: space.lg }}>
                <Button title="Stop these emails" full={false} loading={busy} onPress={stop} />
              </View>
            </View>
          ) : (
            <Text style={careersStyles.body}>Emails for your alert “{state.name}” are already off.</Text>
          )}
          {manage}
        </Panel>
      ) : null}
      {state.kind === 'stopped' ? (
        <Panel>
          <Banner tone="success" title="Emails stopped" text={`You will get no more emails for your alert “${state.name}”. You can turn them on again in your careers account.`} />
          {manage}
        </Panel>
      ) : null}
    </CareersLayout>
  );
}
