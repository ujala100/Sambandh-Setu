import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { Careers, errorMessage } from '../../careers/api';
import { SITE, useDocumentMeta } from '../../careers/meta';
import { useCareers } from '../../careers/CareersContext';
import type { PrivacyNotice } from '../../careers/types';
import { BulletList, Button, CareersLayout, ErrorState, Panel, Paused, Section, Skeleton, careersStyles, isPaused } from '../../careers/ui';
import { signInTarget, useRemote } from '../../careers/ui/public-kit';

/** A notice section. The API sends a paragraph as `body` (the type calls it `text`); both are read. */
type NoticeSection = PrivacyNotice['sections'][number] & { body?: string };

function NoticeSkeleton() {
  return (
    <View style={{ gap: space.xl }} accessibilityLabel="Loading the privacy notice">
      {Array.from({ length: 3 }).map((_, i) => (
        <View key={i} style={{ gap: 10 }}>
          <Skeleton height={20} width="40%" />
          <Skeleton height={14} />
          <Skeleton height={14} width="92%" />
          <Skeleton height={14} width="80%" />
        </View>
      ))}
    </View>
  );
}

export function CareersPrivacy({ navigation }: any) {
  const { account } = useCareers();
  const { wide } = useLayout();
  const notice = useRemote(() => Careers.privacyNotice(), 'notice');

  useDocumentMeta({
    title: 'Candidate privacy notice · Careers · Sambandh Setu',
    description: 'How Sambandh Setu Careers collects, uses and keeps applicants’ information, who can see it, and how to make a privacy request.',
    canonical: `${SITE}/careers/privacy`,
  });

  const openRequests = () => {
    if (account) navigation.navigate('CareersDashboard', { tab: 'account' });
    else navigation.navigate('CareersSignIn', signInTarget('CareersDashboard', { tab: 'account' }));
  };

  const data = notice.data;
  let content: React.ReactNode;
  if (data) {
    content = (
      <>
        {(data.sections as NoticeSection[]).map((s, i) => {
          const paragraph = s.body;
          return (
            <Section key={`${i}-${s.heading}`} title={s.heading}>
              {paragraph ? <Text style={careersStyles.body}>{paragraph}</Text> : null}
              {s.bullets?.length ? <View style={{ marginTop: paragraph ? space.sm : 0 }}><BulletList items={s.bullets} /></View> : null}
            </Section>
          );
        })}
      </>
    );
  } else if (isPaused(notice.error)) {
    content = <Paused />;
  } else if (notice.error) {
    content = <ErrorState message={errorMessage(notice.error)} onRetry={notice.reload} />;
  } else {
    content = <NoticeSkeleton />;
  }

  return (
    <CareersLayout>
      <View style={{ width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        <View style={{ gap: space.sm, marginBottom: space.xl }}>
          <Text style={styles.eyebrow}>Sambandh Setu Careers</Text>
          <Text style={[careersStyles.h1, !wide && { fontSize: 30, lineHeight: 38 }]} accessibilityRole="header">
            {data?.title || 'Privacy notice for applicants'}
          </Text>
          {data?.version ? <Text style={careersStyles.meta}>Version {data.version}</Text> : null}
          <Text style={careersStyles.body}>This notice covers your careers account and the job applications you make with it.</Text>
        </View>

        {content}

        <Panel style={{ gap: space.sm, marginBottom: space.xl }}>
          <Text style={careersStyles.h3} accessibilityRole="header">Make a privacy request</Text>
          <Text style={careersStyles.body}>
            To ask for a copy of your data, a correction, a restriction or deletion, or to download a copy of your careers data, go to Account and privacy in your careers account.
          </Text>
          {!account ? <Text style={careersStyles.meta}>You'll be asked to sign in first.</Text> : null}
          <Button title="Go to Account and privacy" icon="lock-closed-outline" full={false} onPress={openRequests} style={{ marginTop: space.xs }} />
        </Panel>
      </View>
    </CareersLayout>
  );
}

const styles = StyleSheet.create({
  eyebrow: { fontFamily: fonts.semibold, fontSize: 12.5, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.primaryText },
});
