import React, { useEffect } from 'react';
import { Text, View } from 'react-native';
import { useLoad } from '../../hooks/useAsync';
import { space } from '../../theme';
import { errorMessage } from '../../api';
import { Button, EmptyState, Loading, useToast } from '../../ui';
import { PenApi } from '../../pen/api';
import { useMember, usePen } from '../../pen/session';
import { AuthorHeader, FeedList, PenFrame, PenHeading, penStyles, usePenFeed } from '../../pen/ui';

/** A writer's Pen page: pen name, handle, bio and the work this reader may see. */
export function PenAuthor({ route, navigation }: any) {
  const handle = String(route.params?.handle || '').replace(/^@+/, '').toLowerCase();
  const { data: author, setData, error, loading } = useLoad(() => PenApi.author(handle), [handle], { onFocus: false });
  const feed = usePenFeed((cursor) => PenApi.authorPublications(handle, cursor), [handle]);
  useEffect(() => { if (author) navigation.setOptions({ title: `${author.displayName} (@${author.handle}) · Pen` }); }, [author?.handle, author?.displayName]);

  return (
    <PenFrame title="Pen" back="PenHome" variant="center" maxWidth={720} refreshing={feed.refreshing} onRefresh={feed.refresh}>
      {loading && !author ? <Loading /> : error || !author ? (
        <EmptyState icon="person-outline" tint="slate" title="No one uses this handle on Pen" text="The writer may have changed their handle or left Pen, or the link may be incomplete." />
      ) : (
        <View>
          <AuthorHeader author={author} onChange={setData} onBlocked={() => navigation.navigate('PenHome')} />
          {author.relation?.self ? <OwnNote /> : null}
          <PenHeading title="Publications" style={{ marginTop: 0, marginBottom: space.md }} />
          <FeedList feed={feed} context="author" emptyTitle="Nothing to read here yet"
            emptyText={author.relation?.self ? 'Your published work appears here. Drafts and work you shared with fewer people are in Your publications.' : 'Work this writer shares with you will appear here.'} />
        </View>
      )}
    </PenFrame>
  );
}

function OwnNote() {
  const pen = usePen();
  const member = useMember();
  if (!member || !pen.me?.counts) return null;
  const { drafts, invitations } = pen.me.counts;
  if (!drafts && !invitations) return null;
  return (
    <Text style={[penStyles.meta, { marginBottom: space.lg }]}>
      {drafts ? `${drafts} ${drafts === 1 ? 'draft' : 'drafts'} in Your publications. ` : ''}{invitations ? `${invitations} co-author ${invitations === 1 ? 'invitation' : 'invitations'} waiting.` : ''}
    </Text>
  );
}

/** A topic: publications tagged with it that this reader may see, and following it. */
export function PenTopic({ route, navigation }: any) {
  const topic = String(route.params?.topic || '').replace(/^#+/, '');
  const pen = usePenTopic(topic);
  useEffect(() => { navigation.setOptions({ title: `#${topic} · Pen` }); }, [topic]);
  return (
    <PenFrame title={`#${topic}`} subtitle="Publications on this topic that you can read." back="PenHome" maxWidth={720} refreshing={pen.feed.refreshing} onRefresh={pen.feed.refresh}
      headerRight={<FollowTopic topic={topic} following={pen.following} onChange={pen.setFollowing} />}>
      <FeedList feed={pen.feed} emptyTitle="Nothing on this topic yet" emptyText="Publications that writers tag with this topic appear here." />
    </PenFrame>
  );
}

function usePenTopic(topic: string) {
  const [following, setFollowing] = React.useState(false);
  const feed = usePenFeed(async (cursor) => {
    const r = await PenApi.topic(topic, cursor);
    if (!cursor) setFollowing(r.following);
    return r;
  }, [topic]);
  return { feed, following, setFollowing };
}

function FollowTopic({ topic, following, onChange }: { topic: string; following: boolean; onChange: (v: boolean) => void }) {
  const pen = usePen();
  const toast = useToast();
  const [busy, setBusy] = React.useState(false);
  const toggle = async () => {
    if (!pen.member) return pen.signIn('follow topics');
    setBusy(true);
    try {
      await PenApi.followTopic(topic, !following);
      onChange(!following);
      toast.show(following ? `You no longer follow #${topic}` : `You follow #${topic}. New work on it appears in Following.`);
    } catch (e) { if (!pen.handle(e)) toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  return <Button title={following ? 'Following' : 'Follow topic'} variant={following ? 'ghost' : 'secondary'} size="sm" full={false} onPress={toggle} loading={busy} />;
}
