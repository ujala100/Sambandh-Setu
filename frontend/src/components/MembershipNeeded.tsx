import React from 'react';
import { View } from 'react-native';
import { EmptyState, InfoNote, TextLink } from '../ui';
import { space } from '../theme';

/**
 * Shown when the API answers MEMBERSHIP_REQUIRED (402): after the free first month, discovering people,
 * sending interest and sending messages need a membership (backend services/membership.js). Says what
 * stays free, and opens Membership.
 */
export const MEMBERSHIP_STAYS_FREE = 'Your chats, answering interest, safety tools and your account stay free.';

export function MembershipNeeded({ title, navigation }: { title: string; navigation: any }) {
  return (
    <EmptyState icon="card-outline" tint="pink" title={title}
      text={`A membership lets you discover people, send interest and send messages. ${MEMBERSHIP_STAYS_FREE}`}
      action="See membership" onAction={() => navigation.navigate('Membership')} />
  );
}

/** Above the chat composer, after a message could not be sent because a membership is needed. */
export function MembershipComposerNote({ navigation }: { navigation: any }) {
  return (
    <View style={{ paddingHorizontal: 10, paddingTop: 10 }}>
      <InfoNote tone="pink" icon="card-outline" title="Sending messages needs a membership"
        text="You can still read this chat. Your message is kept in the box below.">
        <View style={{ marginTop: space.xs }}>
          <TextLink title="See membership" onPress={() => navigation.navigate('Membership')} />
        </View>
      </InfoNote>
    </View>
  );
}
