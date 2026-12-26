import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { errorMessage } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useLoad } from '../../hooks/useAsync';
import { colors, fonts, space } from '../../theme';
import { Button, CheckRow, ConfirmDialog, EmptyState, ErrorState, Loading, SelectField, Sheet, SkeletonList, TextField, ToggleRow, UnderlineTabs, useToast } from '../../ui';
import { formatDate, timeAgo } from '../../utils/format';
import { serif } from '../../pen/Markdown';
import { PenApi, PenHandleRequest, PenItem, PenPerson } from '../../pen/api';
import { HandleField, cleanHandle, handleIsBad, useHandleCheck } from '../../pen/HandleField';
import { usePen, usePenConfig } from '../../pen/session';
import { FeedList, KindLine, PenCard, PenFrame, PenHeading, PenSheet, PersonRow, dateLine, penStyles, usePenFeed } from '../../pen/ui';

// ---------------- Your publications ----------------

type MineTab = 'draft' | 'scheduled' | 'published' | 'removed';

/** Your own work by status. Drafts open in the editor; published work opens as readers see it. */
export function PenMine({ route, navigation }: any) {
  const [tab, setTab] = useState<MineTab>(route.params?.tab || 'draft');
  const { data, error, loading, reload } = useLoad(() => PenApi.mine(tab), [tab]);
  const open = (i: PenItem) => (tab === 'published' ? navigation.navigate('PenPublication', { slug: i.path.split('/').pop() }) : navigation.navigate('PenCompose', { id: i.id }));
  return (
    <PenFrame title="Your publications" subtitle="Drafts are private until you publish them." back="PenHome" maxWidth={760}
      headerRight={<WriteLink />}>
      <UnderlineTabs value={tab} onChange={(t) => { setTab(t); navigation.setParams({ tab: t }); }} options={[
        { key: 'draft', label: 'Drafts' }, { key: 'scheduled', label: 'Scheduled' }, { key: 'published', label: 'Published' }, { key: 'removed', label: 'Removed' },
      ]} style={{ marginBottom: space.lg }} />
      {loading && !data ? <SkeletonList rows={3} /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data?.items.length ? (
        <EmptyState icon="document-text-outline" tint="green" title={{ draft: 'No drafts', scheduled: 'Nothing scheduled', published: 'Nothing published yet', removed: 'Nothing removed' }[tab]}
          text={tab === 'removed' ? 'If our team removes something you published, it appears here with the reason, and you can ask for a review.' : 'Start writing: drafts save themselves as you type.'}
          action={tab === 'removed' ? undefined : 'Write'} onAction={() => navigation.navigate('PenCompose')} />
      ) : (
        <PenSheet>
          {data.items.map((i) => (
            <Pressable key={i.id} onPress={() => open(i)} accessibilityRole="button" style={({ hovered }: any) => [styles.mineRow, hovered && { backgroundColor: colors.bgTint }]}>
              <KindLine item={i} own />
              <Text style={styles.mineTitle} numberOfLines={2}>{i.title || i.summary || 'Untitled'}</Text>
              <Text style={penStyles.meta}>
                {tab === 'draft' ? `Edited ${timeAgo(i.updatedAt)}` : dateLine(i)}
                {i.counts && tab === 'published' ? `  ·  ${i.counts.appreciations} appreciations  ·  ${i.counts.responses} responses` : ''}
              </Text>
              {tab === 'removed' ? (
                <View style={{ marginTop: 8 }}>
                  {i.removedReason ? <Text style={styles.removed}>{i.removedReason}</Text> : null}
                  <Text style={penStyles.link} onPress={() => navigation.navigate('Appeals')} accessibilityRole="link">Ask for a review</Text>
                </View>
              ) : null}
            </Pressable>
          ))}
        </PenSheet>
      )}
    </PenFrame>
  );
}

function WriteLink() {
  const nav = useNavigation<any>();
  return <Button title="Write" icon="create-outline" size="sm" full={false} onPress={() => nav.navigate('PenCompose')} />;
}

// ---------------- Saved and collections ----------------

/** What you saved, and your collections. Private: nobody else sees either. */
export function PenSaved({ navigation }: any) {
  const feed = usePenFeed((cursor) => PenApi.saved(cursor), []);
  const { data: cols, reload } = useLoad(() => PenApi.collections());
  const [creating, setCreating] = useState(false);
  return (
    <PenFrame title="Saved" subtitle="Only you can see what you save and your collections." back="PenHome" maxWidth={760} refreshing={feed.refreshing} onRefresh={feed.refresh}>
      <PenHeading title="Collections" right={<Text style={penStyles.link} onPress={() => setCreating(true)} accessibilityRole="button">New collection</Text>} style={{ marginTop: 0 }} />
      {cols === null ? <Loading /> : !cols.items.length ? (
        <Text style={[penStyles.body, { paddingVertical: space.md }]}>Group pieces you love into collections, such as “Poems for winter”.</Text>
      ) : (
        <View style={{ marginBottom: space.lg }}>
          {cols.items.map((c, n) => (
            <Pressable key={c.id} onPress={() => navigation.navigate('PenCollection', { id: c.id })} accessibilityRole="link" style={({ hovered }: any) => [styles.colRow, n < cols.items.length - 1 && penStyles.rule, hovered && { backgroundColor: colors.bgTint }]}>
              <Text style={styles.colTitle}>{c.title}</Text>
              <Text style={penStyles.meta}>{c.items} {c.items === 1 ? 'piece' : 'pieces'}{c.description ? `  ·  ${c.description}` : ''}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <PenHeading title="Saved" style={{ marginBottom: space.md }} />
      <FeedList feed={feed} context="saved" emptyTitle="Nothing saved yet" emptyText="Use Save under any publication to keep it here." />
      <CollectionSheet visible={creating} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); reload(); }} />
    </PenFrame>
  );
}

function CollectionSheet({ visible, id, initial, onClose, onSaved }: { visible: boolean; id?: string; initial?: { title: string; description: string }; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) { setTitle(initial?.title || ''); setDescription(initial?.description || ''); } }, [visible]);
  const save = async () => {
    setBusy(true);
    try {
      if (id) await PenApi.updateCollection(id, { title: title.trim(), description: description.trim() });
      else await PenApi.createCollection(title.trim(), description.trim() || undefined);
      onSaved();
    } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={id ? 'Edit collection' : 'New collection'} maxWidth={460}>
      <TextField label="Name" value={title} onChangeText={(t) => setTitle(t.slice(0, 80))} counter={80} />
      <TextField label="Description" optional value={description} onChangeText={(t) => setDescription(t.slice(0, 300))} counter={300} multiline />
      <Button title={id ? 'Save' : 'Create'} onPress={save} disabled={!title.trim()} loading={busy} />
    </Sheet>
  );
}

export function PenCollection({ route, navigation }: any) {
  const id = route.params?.id;
  const toast = useToast();
  const { data, setData, error, loading, reload } = useLoad(() => PenApi.collection(id), [id]);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const removeItem = async (pid: string) => {
    try { await PenApi.collect(id, pid, false); setData((d) => (d ? { ...d, items: d.items.filter((i) => i.id !== pid) } : d)); toast.show('Removed from the collection'); } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  const update = (next: PenItem) => setData((d) => (d ? { ...d, items: d.items.map((i) => (i.id === next.id ? next : i)) } : d));
  return (
    <PenFrame title={data?.title || 'Collection'} subtitle={data?.description || 'Private to you.'} back="PenSaved" maxWidth={760}
      headerRight={data ? <Text style={penStyles.link} onPress={() => setEditing(true)} accessibilityRole="button">Edit</Text> : undefined}>
      {loading && !data ? <Loading /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : data ? (
        <View>
          {!data.items.length ? <EmptyState icon="folder-open-outline" tint="green" title="This collection is empty" text="Use the More options menu under any publication to add it here." /> : (
            <View style={{ gap: 16 }}>
              {data.items.map((i) => (
                <PenCard key={i.id} item={i} context="saved" onChange={update} onRemoved={() => setData((d) => (d ? { ...d, items: d.items.filter((x) => x.id !== i.id) } : d))}
                  extra={<Text style={[penStyles.meta, { marginTop: 4 }]}><Text style={penStyles.link} onPress={() => removeItem(i.id)} accessibilityRole="button">Remove from this collection</Text></Text>} />
              ))}
            </View>
          )}
          <Text style={[penStyles.link, { color: colors.dangerStrong, marginTop: space.xl }]} onPress={() => setConfirm(true)} accessibilityRole="button">Delete this collection</Text>
          <CollectionSheet visible={editing} id={id} initial={{ title: data.title, description: data.description }} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload(); }} />
          <ConfirmDialog visible={confirm} title="Delete this collection?" message="The pieces in it stay where they are; only the collection goes." confirmLabel="Delete" destructive icon="trash-outline"
            onCancel={() => setConfirm(false)} onConfirm={async () => { try { await PenApi.deleteCollection(id); navigation.navigate('PenSaved'); } catch (e) { toast.show(errorMessage(e), 'error'); } }} />
        </View>
      ) : null}
    </PenFrame>
  );
}

// ---------------- People ----------------

type PeopleTab = 'connections' | 'followers' | 'following' | 'circle' | 'muted';

/** Your Pen connections, requests, followers, following, close circle and muted writers. */
export function PenPeople({ route, navigation }: any) {
  const [tab, setTab] = useState<PeopleTab>(route.params?.tab || 'connections');
  return (
    <PenFrame title="People on Pen" subtitle="None of these open chat or make a match." back="PenHome" maxWidth={760}>
      <UnderlineTabs value={tab} onChange={(t) => { setTab(t); navigation.setParams({ tab: t }); }} options={[
        { key: 'connections', label: 'Connections' }, { key: 'followers', label: 'Followers' }, { key: 'following', label: 'Following' },
        { key: 'circle', label: 'Close circle' }, { key: 'muted', label: 'Muted' },
      ]} style={{ marginBottom: space.lg }} />
      {tab === 'connections' ? <Connections /> : tab === 'circle' ? <Circle /> : <PeopleList which={tab} />}
    </PenFrame>
  );
}

function Connections() {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => PenApi.connections());
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, fn: () => Promise<any>, done: string) => {
    setBusy(key);
    try { await fn(); toast.show(done); reload(); } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(null); }
  };
  if (loading && !data) return <SkeletonList rows={3} />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;
  return (
    <View>
      {data.received.length ? (
        <>
          <PenHeading title="Requests for you" style={{ marginTop: 0 }} />
          {data.received.map((p, n) => (
            <PersonRow key={p.handle} name={p.displayName} handle={p.handle} sub={`asked ${timeAgo(p.since)}`} last={n === data.received.length - 1}
              right={<>
                <Button title="Accept" size="sm" full={false} loading={busy === `a${p.id}`} onPress={() => run(`a${p.id}`, () => PenApi.answerConnection(p.id!, true), `You and ${p.displayName} are connected on Pen`)} />
                <Button title="Decline" variant="ghost" size="sm" full={false} loading={busy === `d${p.id}`} onPress={() => run(`d${p.id}`, () => PenApi.answerConnection(p.id!, false), 'Request declined. They are not told.')} />
              </>} />
          ))}
        </>
      ) : null}
      <PenHeading title="Connected" style={data.received.length ? undefined : { marginTop: 0 }} />
      {!data.connected.length ? <Text style={[penStyles.body, { paddingVertical: space.md }]}>A Pen connection is mutual: you both agree. Connected members can share work with each other (“Mutual connections”). It never opens chat.</Text>
        : data.connected.map((p, n) => (
          <PersonRow key={p.handle} name={p.displayName} handle={p.handle} sub={`since ${formatDate(p.since)}`} last={n === data.connected.length - 1}
            right={<Button title="End" variant="ghost" size="sm" full={false} loading={busy === `e${p.handle}`} onPress={() => run(`e${p.handle}`, () => PenApi.disconnect(p.handle), 'Pen connection ended')} />} />
        ))}
      {data.sent.length ? (
        <>
          <PenHeading title="Requests you sent" />
          {data.sent.map((p, n) => (
            <PersonRow key={p.handle} name={p.displayName} handle={p.handle} sub={`sent ${timeAgo(p.since)}`} last={n === data.sent.length - 1}
              right={<Button title="Withdraw" variant="ghost" size="sm" full={false} loading={busy === `w${p.handle}`} onPress={() => run(`w${p.handle}`, () => PenApi.disconnect(p.handle), 'Request withdrawn')} />} />
          ))}
        </>
      ) : null}
    </View>
  );
}

function PeopleList({ which }: { which: 'followers' | 'following' | 'muted' }) {
  const toast = useToast();
  const { data, setData, error, loading, reload } = useLoad(() => PenApi.people(which), [which]);
  const undo = async (p: PenPerson) => {
    try {
      await (which === 'muted' ? PenApi.mute(p.handle, false) : PenApi.follow(p.handle, false));
      setData((d) => (d ? { items: d.items.filter((x) => x.handle !== p.handle) } : d));
      toast.show(which === 'muted' ? `${p.displayName} is unmuted` : `You no longer follow ${p.displayName}`);
    } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  if (loading && !data) return <SkeletonList rows={3} />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.items.length) {
    const text = { followers: 'People who follow you see your work in their Following feed. Following is one way; you are told when someone follows you.', following: 'Follow writers from their Pen page or a publication’s ⋯ menu.', muted: 'Muted writers leave your feeds. They are not told.' }[which];
    return <EmptyState icon="people-outline" tint="slate" title={{ followers: 'No followers yet', following: 'You do not follow anyone yet', muted: 'No one muted' }[which]} text={text} />;
  }
  return (
    <View>
      {data.items.map((p, n) => (
        <PersonRow key={p.handle} name={p.displayName} handle={p.handle} sub={`since ${formatDate(p.since)}`} last={n === data.items.length - 1}
          right={which === 'followers' ? undefined : <Button title={which === 'muted' ? 'Unmute' : 'Unfollow'} variant="ghost" size="sm" full={false} onPress={() => undo(p)} />} />
      ))}
    </View>
  );
}

function Circle() {
  const toast = useToast();
  const { data, setData, error, loading, reload } = useLoad(() => PenApi.circle());
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ handle: string; displayName: string }[]>([]);
  useEffect(() => {
    const term = q.trim().replace(/^@+/, '');
    if (term.length < 2) { setFound([]); return; }
    const t = setTimeout(() => PenApi.handles(term).then((r) => setFound(r.items)).catch(() => setFound([])), 250);
    return () => clearTimeout(t);
  }, [q]);
  const set = async (handle: string, name: string, on: boolean) => {
    try {
      await PenApi.setCircle(handle, on);
      setQ('');
      if (on) reload(); else setData((d) => (d ? { items: d.items.filter((x) => x.handle !== handle) } : d));
      toast.show(on ? `${name} is in your close circle. They are not told.` : `${name} is no longer in your close circle`);
    } catch (e) { toast.show(errorMessage(e), 'error'); }
  };
  if (loading && !data) return <SkeletonList rows={3} />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  return (
    <View>
      <Text style={[penStyles.body, { marginBottom: space.md }]}>Work you share with “Close circle” reaches only these members. The list is private and nobody is told when you add or remove them.</Text>
      <TextField label="Add by handle or pen name" value={q} onChangeText={setQ} autoCapitalize="none" placeholder="@handle" containerStyle={{ marginBottom: space.sm }} />
      {found.filter((f) => !data?.items.some((x) => x.handle === f.handle)).map((f) => (
        <Pressable key={f.handle} onPress={() => set(f.handle, f.displayName, true)} accessibilityRole="button" style={({ hovered }: any) => [styles.found, hovered && { backgroundColor: colors.bgTint }]}>
          <Text style={styles.foundName}>{f.displayName}</Text><Text style={penStyles.meta}>  @{f.handle}  ·  add</Text>
        </Pressable>
      ))}
      <View style={{ marginTop: space.md }}>
        {(data?.items || []).map((p, n, all) => (
          <PersonRow key={p.handle} name={p.displayName} handle={p.handle} sub={`added ${formatDate(p.since)}`} last={n === all.length - 1}
            right={<Button title="Remove" variant="ghost" size="sm" full={false} onPress={() => set(p.handle, p.displayName, false)} />} />
        ))}
      </View>
    </View>
  );
}

// ---------------- Invitations ----------------

export function PenInvitations({ navigation }: any) {
  const toast = useToast();
  const pen = usePen();
  const { data, setData, error, loading, reload } = useLoad(() => PenApi.invitations());
  const answer = (id: string, accept: boolean) => pen.ready(async () => {
    try {
      await PenApi.answerInvitation(id, accept);
      setData((d) => (d ? { items: d.items.filter((i) => i.id !== id) } : d));
      toast.show(accept ? 'You are a co-author. You can edit the text from Your publications.' : 'Invitation declined');
      pen.reloadMe();
    } catch (e) { if (!pen.handle(e)) toast.show(errorMessage(e), 'error'); }
  }, 'co-author');
  return (
    <PenFrame title="Invitations to co-author" back="PenHome" maxWidth={760}>
      {loading && !data ? <SkeletonList rows={2} /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data?.items.length ? (
        <EmptyState icon="people-outline" tint="slate" title="No invitations" text="When a writer invites you to co-author a publication, it appears here." />
      ) : (
        <PenSheet>
          {data.items.map((i) => (
            <View key={i.id} style={styles.mineRow}>
              <Text style={penStyles.meta}>{i.author?.displayName} (@{i.author?.handle}) invited you {timeAgo(i.invitedAt)} as {i.invitedRole === 'coauthor' ? 'a co-author' : 'a contributor'}</Text>
              <Text style={styles.mineTitle}>{i.title || i.summary || 'Untitled'}</Text>
              <Text style={penStyles.body} numberOfLines={4}>{i.summary}</Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: space.md }}>
                <Button title="Accept" size="sm" full={false} onPress={() => answer(i.id, true)} />
                <Button title="Decline" variant="ghost" size="sm" full={false} onPress={() => answer(i.id, false)} />
              </View>
            </View>
          ))}
        </PenSheet>
      )}
    </PenFrame>
  );
}

// ---------------- Settings ----------------

/** How you appear on Pen, your defaults, the opt-in link with dating, featured work, and leaving Pen. */
export function PenSettings({ navigation }: any) {
  return (
    <PenFrame title="Pen settings" subtitle="Pen is separate from your dating profile." back="PenHome" maxWidth={760}>
      <SettingsBody navigation={navigation} />
    </PenFrame>
  );
}

function SettingsBody({ navigation }: any) {
  const pen = usePen();
  const cfg = usePenConfig();
  const toast = useToast();
  const { user } = useAuth();
  const p = pen.profile;
  const [handle, setHandle] = useState('');
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [leave, setLeave] = useState(false);
  const [leaveOk, setLeaveOk] = useState(false);
  const [consent, setConsent] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ handle: string; protected: boolean } | null>(null);
  const [askMessage, setAskMessage] = useState('');
  const [askError, setAskError] = useState<string | null>(null);
  const [requestsVersion, setRequestsVersion] = useState(0);
  useEffect(() => { if (p) { setHandle(p.handle); setName(p.displayName); setBio(p.bio); } }, [p?.handle, p?.displayName, p?.bio]);
  const { check, checking } = useHandleCheck(handle, name, !!p);

  if (!pen.me) return <Loading />;
  if (!p) {
    return <EmptyState icon="create-outline" tint="green" title="You have not set up Pen" text="Reading Pen needs nothing. To write, follow or respond, choose a pen name and handle." action="Choose a pen name" onAction={() => pen.ready(() => {}, 'use Pen')} />;
  }

  const save = async (key: string, body: any, done: string) => {
    setBusy(key); setErrors({});
    try { await PenApi.saveMe(body); await pen.reloadMe(); toast.show(done); } catch (e: any) {
      if (e?.field) setErrors({ [e.field]: errorMessage(e) });
      toast.show(errorMessage(e), 'error');
    } finally { setBusy(null); }
  };
  const setAudience = (v: string) => {
    if (['public', 'public_indexed'].includes(v) && !p.publicConsent) return setConsent(v);
    save('aud', { defaultAudience: v }, 'Default audience saved');
  };

  return (
    <View>
      <PenHeading title="How you appear" style={{ marginTop: 0 }} />
      <View style={{ marginTop: space.md }}>
        <TextField label="Pen name" value={name} onChangeText={(t) => setName(t.slice(0, 60))} counter={60} error={errors.displayName} />
        <HandleField value={handle} onChange={(h) => { setHandle(h); if (errors.handle) setErrors({}); }} check={check} checking={checking} error={errors.handle}
          note={cleanHandle(handle) !== p.handle ? `Old links to /pen/@${p.handle} stop working${p.confirmed ? ', and the confirmation of your name ends' : ''}.` : undefined}
          onAsk={(h) => { setAskMessage(''); setAskError(null); setAsk({ handle: h, protected: check?.status === 'protected' }); }} />
        {p.confirmed ? <Text style={[penStyles.meta, { marginTop: -8, marginBottom: space.lg }]}>Sambandh confirmed that @{p.handle} is your name. Readers see this on your Pen page.</Text> : null}
        <TextField label="About you" optional value={bio} onChangeText={(t) => setBio(t.slice(0, 300))} counter={300} multiline helper="Shown on your Pen page. Nothing from your dating profile is." error={errors.bio} />
        <Button title="Save" full={false} loading={busy === 'profile'} disabled={!handle.trim() || !name.trim() || handleIsBad(check, handle)}
          onPress={() => save('profile', { handle: cleanHandle(handle), displayName: name.trim(), bio: bio.trim() }, 'Saved')} />
        <HandleRequests version={requestsVersion} />
      </View>

      <PenHeading title="Defaults for new work" />
      <View style={{ marginTop: space.md }}>
        {cfg ? (
          <>
            <SelectField label="Who can read it" value={p.defaultAudience} options={cfg.audiences.map((a) => ({ value: a.key, label: a.label, description: a.description }))} onChange={setAudience} />
            <SelectField label="Who can respond" value={p.defaultResponses} options={cfg.responses.map((a) => ({ value: a.key, label: a.label }))} onChange={(v) => save('resp', { defaultResponses: v }, 'Saved')} />
          </>
        ) : <Loading />}
        <Text style={penStyles.meta}>A personal journal always starts as “Only me”. You choose the audience of each piece when you write it.</Text>
      </View>

      <PenHeading title="Privacy" />
      <View>
        <ToggleRow title="Hide my counts" description="Others do not see how many followers, appreciations and responses you have. You still see your own." value={p.hideCounts}
          onChange={(v) => save('counts', { hideCounts: v }, v ? 'Your counts are hidden' : 'Your counts are shown')} />
        <ToggleRow title="Connect Pen with my dating profile" value={p.linkDating} onChange={(v) => save('link', { linkDating: v }, v ? 'Pen and your dating profile are connected' : 'Pen and your dating profile are no longer connected')}
          description="Off by default. When on, people who can already see your dating profile get View profile and Express interest privately on your Pen, and your dating profile shows a Pen section with up to three featured pieces. Nobody else learns that you use dating. Followers and appreciation never change who sees you in dating." last />
      </View>
      {p.linkDating ? <Featured /> : null}

      <PenHeading title="More" />
      <View style={{ marginTop: 6 }}>
        <Text style={styles.more} onPress={() => navigation.navigate('PenPeople', { tab: 'circle' })} accessibilityRole="link">Close circle</Text>
        <Text style={styles.more} onPress={() => navigation.navigate('NotificationSettings')} accessibilityRole="link">Pen notifications</Text>
        <Text style={styles.more} onPress={() => navigation.navigate('BlockedUsers')} accessibilityRole="link">Blocked people</Text>
        <Text style={styles.more} onPress={() => navigation.navigate('DownloadData')} accessibilityRole="link">Download your data (includes Pen)</Text>
      </View>

      <PenHeading title="Leave Pen" />
      <Text style={[penStyles.body, { marginTop: space.md }]}>Removes your Pen profile and everything you have on Pen: publications, drafts, responses, appreciations, follows, connections, saves and collections. Your dating account and profile stay as they are.</Text>
      <Button title="Leave Pen and remove everything" variant="dangerOutline" full={false} onPress={() => { setLeaveOk(false); setLeave(true); }} style={{ marginTop: space.md }} />

      <Sheet visible={leave} onClose={() => setLeave(false)} title="Leave Pen?" maxWidth={480}>
        <Text style={[penStyles.body, { marginBottom: space.md }]}>Everything you have on Pen is deleted now and cannot be brought back. {user?.firstName ? `${user.firstName}, your` : 'Your'} dating account stays.</Text>
        <CheckRow label="I understand that this cannot be undone" checked={leaveOk} onPress={() => setLeaveOk((v) => !v)} />
        <Button title="Leave Pen" variant="danger" disabled={!leaveOk} loading={busy === 'leave'} onPress={async () => {
          setBusy('leave');
          try { await PenApi.leave(); await pen.reloadMe(); setLeave(false); toast.show('You left Pen. Everything you had there is removed.'); navigation.navigate('PenHome'); } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(null); }
        }} />
      </Sheet>
      <Sheet visible={!!ask} onClose={() => setAsk(null)} title={`Ask for @${ask?.handle || ''}`} maxWidth={500}>
        <Text style={[penStyles.body, { marginBottom: space.md }]}>
          {ask?.protected
            ? 'This name is kept for the person or organisation it belongs to. The team gives it only to a member whose identity Sambandh has verified, after confirming that the name is theirs. Tell the team how they can check, for example an official website or a public profile that names you.'
            : 'Reserved handles are given out by the team. Tell them briefly why you would like this one. You keep your present handle until they decide.'}
        </Text>
        <TextField label="Message to the team" optional={!ask?.protected} value={askMessage} onChangeText={(t) => { setAskMessage(t.slice(0, 500)); setAskError(null); }}
          counter={500} multiline error={askError} />
        {ask?.protected && user?.verification?.identity?.status !== 'verified' ? (
          <Text style={[penStyles.meta, { marginTop: -8, marginBottom: space.md }]}>
            Your identity is not verified yet.{' '}
            <Text style={styles.inlineLink} onPress={() => { setAsk(null); navigation.navigate('Verification'); }} accessibilityRole="link">Verify your identity</Text>
            {' '}first or while you wait: the team cannot give you the name without it.
          </Text>
        ) : null}
        <Button title="Send to the team" loading={busy === 'ask'} disabled={!!ask?.protected && askMessage.trim().length < 10} onPress={async () => {
          if (!ask) return;
          setBusy('ask');
          try {
            await PenApi.requestHandle(ask.handle, askMessage.trim());
            setAsk(null);
            setHandle(p.handle);
            setRequestsVersion((v) => v + 1);
            toast.show('Sent. The team’s answer appears here, under Handles you asked for.');
          } catch (e) { setAskError(errorMessage(e)); } finally { setBusy(null); }
        }} />
      </Sheet>
      <Sheet visible={!!consent} onClose={() => setConsent(null)} title="Public by default?" maxWidth={480}>
        <Text style={[penStyles.body, { marginBottom: space.md }]}>Public work can be read by anyone with the link, signed in or not, including people who do not use Sambandh. Your pen name and handle are shown; nothing from your dating profile is.</Text>
        <Button title="I understand, make it my default" loading={busy === 'aud'} onPress={async () => { const v = consent; setConsent(null); await save('aud', { defaultAudience: v, publicConsent: true }, 'Default audience saved'); }} />
      </Sheet>
    </View>
  );
}

const REQUEST_STATUS: Record<PenHandleRequest['status'], string> = { pending: 'Waiting for the team', approved: 'Given to you', declined: 'Not given', withdrawn: 'Withdrawn' };

/** Handles the member asked the team for, with the answer; a waiting request can be withdrawn. */
function HandleRequests({ version }: { version: number }) {
  const toast = useToast();
  const { data, setData, reload } = useLoad(() => PenApi.handleRequests(), [version], { onFocus: false });
  const [busy, setBusy] = useState<string | null>(null);
  const items = (data?.items || []).filter((r) => r.status !== 'withdrawn');
  if (!items.length) return null;
  return (
    <View style={{ marginTop: space.xl }}>
      <Text style={styles.subhead}>Handles you asked for</Text>
      {items.map((r) => (
        <View key={r.id} style={styles.requestRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.foundName}>@{r.handle}</Text>
            <Text style={penStyles.meta}>
              {REQUEST_STATUS[r.status]}  ·  asked {timeAgo(r.createdAt)}{r.decidedAt ? `  ·  answered ${timeAgo(r.decidedAt)}` : ''}
            </Text>
            {r.decisionNote ? <Text style={[penStyles.meta, { marginTop: 2 }]}>{r.decisionNote}</Text> : null}
          </View>
          {r.status === 'pending' ? (
            <Button title="Withdraw" variant="ghost" size="sm" full={false} loading={busy === r.id} onPress={async () => {
              setBusy(r.id);
              try { await PenApi.withdrawHandleRequest(r.id); setData((d) => (d ? { items: d.items.filter((x) => x.id !== r.id) } : d)); toast.show('Request withdrawn'); }
              catch (e) { toast.show(errorMessage(e), 'error'); reload(); } finally { setBusy(null); }
            }} />
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** Up to three published pieces shown in the Pen section of your dating profile. */
function Featured() {
  const toast = useToast();
  const { data: mine } = useLoad(() => PenApi.mine('published'));
  const { data: current, setData } = useLoad(() => PenApi.featured());
  const [busy, setBusy] = useState(false);
  const ids = (current?.items || []).map((i) => i.id);
  const toggle = async (id: string) => {
    const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
    if (next.length > 3) return toast.show('Choose up to three.', 'info');
    setBusy(true);
    try {
      await PenApi.setFeatured(next);
      const all = mine?.items || [];
      setData({ items: next.map((x) => all.find((i) => i.id === x)).filter(Boolean) as PenItem[] });
    } catch (e) { toast.show(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  return (
    <View style={{ marginTop: space.md }}>
      <Text style={styles.subhead}>Featured on your dating profile</Text>
      <Text style={[penStyles.meta, { marginBottom: space.sm }]}>Up to three. Each reader sees only the pieces they are allowed to read.</Text>
      {!mine ? <Loading /> : !mine.items.length ? <Text style={penStyles.body}>Publish something first.</Text> : mine.items.slice(0, 50).map((i) => (
        <CheckRow key={i.id} label={i.title || i.summary.slice(0, 80) || 'Untitled'} description={`${i.kindLabel}  ·  ${i.audienceLabel}`} checked={ids.includes(i.id)} disabled={busy} onPress={() => toggle(i.id)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  mineRow: { paddingVertical: 18, borderBottomWidth: 1, borderBottomColor: colors.border, gap: 4 },
  mineTitle: { fontFamily: serif, fontSize: 19, lineHeight: 26, fontWeight: '700', color: colors.navy },
  removed: { fontFamily: fonts.medium, fontSize: 13, color: colors.danger, marginBottom: 4 },
  colRow: { paddingVertical: 12, paddingHorizontal: 4 },
  colTitle: { fontFamily: serif, fontSize: 17, fontWeight: '700', color: colors.navy },
  found: { flexDirection: 'row', alignItems: 'center', minHeight: 40, paddingHorizontal: 8, borderRadius: 8 },
  foundName: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  more: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primaryText, paddingVertical: 7 },
  subhead: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text, marginBottom: 2 },
  requestRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  inlineLink: { fontFamily: fonts.semibold, color: colors.primaryText },
});
