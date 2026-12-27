import React from 'react';
import { View } from 'react-native';
import { EmptyState, InfoNote, TextLink } from '../ui';
import { space } from '../theme';
import { useBlock } from './People';

/**
 * Shown when the API answers MEMBERSHIP_REQUIRED (402): after the free first month, discovering people,
 * sending interest and sending messages need a membership (backend services/membership.js). Says what
 * stays free, and opens Membership. With `person` (a profile that could not open), reporting and blocking
 * them stay one tap away: safety never needs a membership.
 */
export const MEMBERSHIP_STAYS_FREE = 'Your chats, answering interest, safety tools and your account stay free.';

export function MembershipNeeded({ title, navigation, person }: { title: string; navigation: any; person?: { id: string; name: string } | null }) {
  return (
    <View>
      <EmptyState icon="card-outline" tint="pink" title={title}
        text={`A membership lets you discover people, send interest and send messages. ${MEMBERSHIP_STAYS_FREE}`}
        action="See membership" onAction={() => navigation.navigate('Membership')} />
      {person ? <ReportOrBlock person={person} navigation={navigation} /> : null}
    </View>
  );
}

/** Report and Block for the person whose profile could not open (a membership needed, or a limit reached). */
function ReportOrBlock({ person, navigation }: { person: { id: string; name: string }; navigation: any }) {
  const block = useBlock();
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.lg, marginTop: space.sm }}>
        <TextLink title={`Report ${person.name}`} icon="flag-outline" size={13} onPress={() => navigation.navigate('ReportFlow', { userId: person.id, name: person.name })} />
        <TextLink title={`Block ${person.name}`} icon="ban-outline" size={13} onPress={() => block.ask(person.id, person.name)} />
      </View>
      {block.dialog}
    </>
  );
}

/** The title for a reached limit: "today's" only for a daily one (the API's details[0].period). */
export const limitTitle = (period?: string | null) => (period === 'day' ? "You've reached today's limit" : "You've reached a limit");
/** The period of a LIMIT_REACHED answer, from its details. */
export const limitPeriod = (details?: any[] | null): string | null => (Array.isArray(details) && details[0] && typeof details[0].period === 'string' ? details[0].period : null);

/**
 * Shown when the API answers LIMIT_REACHED (429): free access ended while payments are off, and a daily
 * (or other) limit is reached. Nothing is charged; the server's message says when it starts again. With
 * `person`, reporting and blocking them stay one tap away: safety is never limited.
 */
export function LimitReached({ message, period, navigation, person }: { message: string | null; period?: string | null; navigation: any; person?: { id: string; name: string } | null }) {
  return (
    <View>
      <EmptyState icon="time-outline" tint="blue" title={limitTitle(period)}
        text={message || 'Nothing is charged, and you can ask for more time in Settings > Membership.'}
        action="See your limits" onAction={() => navigation.navigate('Membership')} />
      {person ? <ReportOrBlock person={person} navigation={navigation} /> : null}
    </View>
  );
}

/** Above a list that stays shown when the next page was refused because a limit is reached. */
export function LimitNote({ message, period, navigation }: { message: string; period?: string | null; navigation: any }) {
  return (
    <InfoNote tone="blue" icon="time-outline" title={limitTitle(period)} text={message}>
      <View style={{ marginTop: space.xs }}>
        <TextLink title="See your limits" onPress={() => navigation.navigate('Membership')} />
      </View>
    </InfoNote>
  );
}

/** Above the chat composer, after a first message could not be sent because a limit is reached. */
export function LimitComposerNote({ message, navigation }: { message: string; navigation: any }) {
  return (
    <View style={{ paddingHorizontal: 10, paddingTop: 10 }}>
      <InfoNote tone="blue" icon="time-outline" title="New conversations are limited for now" text={`${message} Your message is kept in the box below.`}>
        <View style={{ marginTop: space.xs }}>
          <TextLink title="See your limits" onPress={() => navigation.navigate('Membership')} />
        </View>
      </InfoNote>
    </View>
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
