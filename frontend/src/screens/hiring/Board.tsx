import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fonts, radius, space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { useLoad } from '../../hooks/useAsync';
import { Button, EmptyState, ErrorState, SelectField, Skeleton, TextField, useToast } from '../../ui';
import { Hiring } from '../../careers/api';
import { useCareers } from '../../careers/CareersContext';
import { formatDate } from '../../careers/format';
import type { Board, StaffApplicationItem, StaffMe, StaffRoleItem } from '../../careers/types';
import { ConsoleLayout, FilterChips, StatusPill, careersStyles } from '../../careers/ui';
import { Flag, MoveSheet, plural, stageTimeText } from '../../careers/ui/pipeline-kit';

/** The API returns up to 40 applications in each column (services/hiring/pipeline.js board). */
const COLUMN_LIMIT = 40;

type Loaded<T> = { data: T | null; error: string | null; loading: boolean; reload: () => void };

/**
 * ConsoleBoard (/careers/console/pipeline/:roleId): one column per stage of a role with its active
 * applications. Move an application from its card's menu; open it for everything else.
 */
export function ConsoleBoard({ route, navigation }: any) {
  const roleId = String(route.params?.roleId || '');
  const { staff, can } = useCareers();
  const allowed = can('applications.view');
  const board = useLoad<Board | null>(() => (staff && allowed && roleId ? Hiring.board(roleId) : Promise.resolve(null)), [roleId, staff?.actor.id, allowed]);
  const roles = useLoad(() => (staff && can('roles.view') ? Hiring.roles({ status: 'open,paused,closed', sort: 'title', pageSize: 100 }) : Promise.resolve(null)), [staff?.actor.id], { onFocus: false });
  const meta = useLoad(() => (staff ? Hiring.meta() : Promise.resolve(null)), [staff?.actor.id], { onFocus: false });

  // While another role loads (or failed to load), the previous role's board is not shown.
  const fresh = board.data && (board.data.role.id === roleId || (!board.loading && !board.error)) ? board.data : null;
  const total = fresh ? fresh.stages.reduce((n, s) => n + s.count, 0) : 0;

  const actions = roleId && allowed ? (
    <>
      <Button title="List view" icon="list-outline" variant="ghost" size="sm" full={false} onPress={() => navigation.navigate('ConsoleApplications', { role: roleId })} />
      {can('roles.view') ? <Button title="Role details" icon="briefcase-outline" variant="ghost" size="sm" full={false} onPress={() => navigation.navigate('ConsoleRole', { id: roleId })} /> : null}
    </>
  ) : undefined;

  return (
    <ConsoleLayout section="applications" title={fresh ? fresh.role.title : 'Pipeline'}
      subtitle={fresh ? `${fresh.role.ref} · ${plural(total, 'active application')}` : 'The active applications of one role, stage by stage.'}
      actions={actions} back={{ screen: 'ConsoleApplications', label: 'Applications' }}>
      {(s) => (
        <BoardBody staff={s} roleId={roleId} navigation={navigation} board={board} data={fresh} roles={roles.data?.items || []} stageKinds={meta.data?.stageKinds} />
      )}
    </ConsoleLayout>
  );
}

function BoardBody({ staff, roleId, navigation, board, data, roles, stageKinds }: {
  staff: StaffMe; roleId: string; navigation: any; board: Loaded<Board | null>; data: Board | null; roles: StaffRoleItem[]; stageKinds?: Record<string, string>;
}) {
  const { wide } = useLayout();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [overdue, setOverdue] = useState('');
  const [recruiter, setRecruiter] = useState('');
  const [moving, setMoving] = useState<StaffApplicationItem | null>(null);
  const perms = { manage: staff.permissions.includes('applications.manage'), decide: staff.permissions.includes('applications.decide') };
  const canRoles = staff.permissions.includes('roles.view');

  const roleOptions = useMemo(() => {
    const list = roles.map((r) => ({ value: r.id, label: `${r.title} · ${r.ref}`, description: `${r.statusName} · ${plural(r.activeApplications, 'active application')}` }));
    if (data && !list.some((o) => o.value === data.role.id)) list.unshift({ value: data.role.id, label: `${data.role.title} · ${data.role.ref}`, description: '' });
    return list;
  }, [roles, data]);
  const picker = canRoles && roleOptions.length ? (
    <SelectField label="Role" value={roleId} options={roleOptions} onChange={(v) => { if (v !== roleId) navigation.setParams({ roleId: v }); }} placeholder="Choose a role" title="Choose a role" />
  ) : null;

  if (!staff.permissions.includes('applications.view')) {
    return (
      <EmptyState icon="lock-closed-outline" title="Your hiring role does not include the pipeline"
        text="Interviewers reach the applications of their own interviews from Interviews." action="Go to interviews" onAction={() => navigation.navigate('ConsoleInterviews')} />
    );
  }
  if (!roleId) {
    return (
      <View style={{ maxWidth: 560 }}>
        {picker}
        <EmptyState icon="git-branch-outline" title="Choose a role" text="The pipeline board shows the active applications of one role, stage by stage."
          action="See all applications" onAction={() => navigation.navigate('ConsoleApplications')} />
      </View>
    );
  }
  if (!data && board.error && !board.loading) {
    return (
      <View style={{ maxWidth: 560 }}>
        <ErrorState message={board.error} onRetry={board.reload} />
        {picker}
      </View>
    );
  }
  if (!data) {
    return (
      <View style={{ flexDirection: 'row', gap: space.md }} accessibilityLabel="Loading the pipeline">
        {[0, 1, 2].map((i) => <Skeleton key={i} height={260} width={wide ? 300 : 272} radius={12} />)}
      </View>
    );
  }

  const needle = q.trim().toLowerCase();
  const names = [...new Set(data.stages.flatMap((s) => s.items.map((i) => i.recruiter || '')))];
  const recruiterOptions = [
    { value: '', label: 'Anyone' },
    ...names.filter(Boolean).sort((a, b) => a.localeCompare(b)).map((r) => ({ value: r, label: r })),
    ...(names.includes('') ? [{ value: '-', label: 'Not assigned' }] : []),
  ];
  const keep = (i: StaffApplicationItem) =>
    (!needle || i.name.toLowerCase().includes(needle) || i.ref.toLowerCase().includes(needle))
    && (!overdue || i.overdue)
    && (!recruiter || (recruiter === '-' ? !i.recruiter : i.recruiter === recruiter));
  const filtering = !!(needle || overdue || recruiter);
  const total = data.stages.reduce((n, s) => n + s.count, 0);
  const shown = data.stages.reduce((n, s) => n + s.items.filter(keep).length, 0);
  const colWidth = wide ? 300 : 272;

  return (
    <View>
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? space.md : 0, alignItems: wide ? 'flex-end' : 'stretch' }}>
        {picker ? <View style={wide ? { width: 320 } : undefined}>{picker}</View> : null}
        <View style={wide ? { flex: 1, minWidth: 220 } : undefined}>
          <TextField label="Find on this board" value={q} onChangeText={setQ} placeholder="Name or reference" icon="search" autoCapitalize="none" returnKeyType="search" />
        </View>
        {recruiterOptions.length > 2 ? (
          <View style={wide ? { width: 240 } : undefined}>
            <SelectField label="Recruiter" value={recruiter} onChange={setRecruiter} placeholder="Anyone" options={recruiterOptions} />
          </View>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap', marginBottom: space.lg }}>
        <FilterChips label="Overdue" options={[{ key: '1', label: 'Past the stage target only' }]} value={overdue} onChange={setOverdue} />
        {filtering ? (
          <>
            <Text style={careersStyles.meta} accessibilityLiveRegion="polite">Showing {shown} of the {plural(total, 'application')} on the board</Text>
            <Button title="Clear" variant="text" size="sm" full={false} onPress={() => { setQ(''); setOverdue(''); setRecruiter(''); }} />
          </>
        ) : null}
      </View>
      {!perms.decide ? <Text style={[careersStyles.caption, { marginBottom: space.md }]}>Your hiring role can open these applications but not move them between stages.</Text> : null}

      {!data.stages.length ? (
        <EmptyState icon="git-branch-outline" title="This role has no stages" text="Stages are set in the role's hiring process." />
      ) : (
        <>
          {total === 0 ? (
            <EmptyState icon="people-outline" title="No active applications" style={{ marginBottom: space.lg }}
              text="Applications appear here when candidates apply. Closed applications (hired, not selected, offer declined, withdrawn) are in the list view." />
          ) : null}
          <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ gap: space.md, paddingBottom: space.md }}>
            {data.stages.map((col) => {
              const items = col.items.filter(keep);
              const about = [stageKinds?.[col.kind] && stageKinds[col.kind] !== col.name ? stageKinds[col.kind] : '', col.targetDays ? `Target ${plural(col.targetDays, 'day')}` : '', col.needsScorecard ? 'Scorecard stage' : ''].filter(Boolean).join(' · ');
              return (
                <View key={col.id} style={[styles.column, { width: colWidth }]}>
                  <View style={styles.colHead}>
                    <Text style={styles.colTitle} accessibilityRole="header" numberOfLines={2}>{col.name}</Text>
                    <View style={styles.count} accessibilityLabel={plural(col.count, 'application')}><Text style={styles.countText}>{col.count}</Text></View>
                  </View>
                  {about ? <Text style={[careersStyles.caption, { marginTop: 2 }]}>{about}</Text> : null}
                  <View style={{ gap: space.sm, marginTop: space.sm }}>
                    {items.map((item) => (
                      <BoardCard key={item.id} item={item} canMove={perms.decide}
                        onOpen={() => navigation.navigate('ConsoleApplication', { id: item.id })}
                        onMove={() => setMoving(item)} />
                    ))}
                    {!items.length ? <Text style={[careersStyles.caption, styles.emptyCol]}>{col.items.length ? 'Nothing here matches the filters.' : 'No applications in this stage.'}</Text> : null}
                  </View>
                  {col.count > col.items.length ? (
                    <Button title={`See all ${col.count} in the list`} variant="text" size="sm" style={{ marginTop: space.sm }}
                      accessibilityLabel={`The board shows up to ${COLUMN_LIMIT} applications in each stage. See all ${col.count} in ${col.name} in the list`}
                      onPress={() => navigation.navigate('ConsoleApplications', { role: data.role.id, stage: col.id, status: 'active' })} />
                  ) : null}
                </View>
              );
            })}
          </ScrollView>
        </>
      )}

      {moving ? (
        <MoveSheet visible title={`Move ${moving.name}`} onClose={() => setMoving(null)} restricted={moving.restricted}
          appId={moving.id} currentStageId={moving.stage?.id} stages={data.stages} stageKinds={stageKinds} perms={perms}
          onMoved={(app) => { setMoving(null); toast.show(`Moved to ${app.stage?.name || 'the new stage'}`); board.reload(); }}
          onReload={() => { setMoving(null); board.reload(); }} />
      ) : null}
    </View>
  );
}

function BoardCard({ item, canMove, onOpen, onMove }: { item: StaffApplicationItem; canMove: boolean; onOpen: () => void; onMove: () => void }) {
  const time = stageTimeText(item.daysInStage, item.targetDays);
  const next = item.nextAction ? `Next: ${item.nextAction}${item.nextActionAt ? ` · by ${formatDate(item.nextActionAt)}` : ''}` : 'No next action set';
  return (
    <View style={[styles.card, item.overdue && styles.cardLate]}>
      <Pressable onPress={onOpen} accessibilityRole="link"
        accessibilityLabel={[`Open ${item.name}`, item.ref, time, item.overdue ? 'Past the stage target' : '', item.restricted ? 'Processing restricted' : '', next].filter(Boolean).join('. ')}
        style={({ hovered }: any) => [{ gap: 4, borderRadius: radius.sm }, hovered && { opacity: 0.85 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <Text style={styles.ref}>{item.ref}</Text>
          {item.overdue ? <Flag label="Overdue" tone="danger" icon="time-outline" /> : null}
          {item.restricted ? <Flag label="Restricted" tone="warning" icon="lock-closed-outline" /> : null}
        </View>
        <Text style={styles.name} numberOfLines={2}>{item.name}</Text>
        {time ? <Text style={[careersStyles.caption, item.overdue && { color: colors.danger }]}>{time}</Text> : null}
        <Text style={careersStyles.caption} numberOfLines={2}>{next}</Text>
        <Text style={careersStyles.caption} numberOfLines={1}>{item.recruiter ? `Recruiter: ${item.recruiter}` : 'No recruiter assigned'}</Text>
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, marginTop: space.sm }}>
        <StatusPill status={item.status} label={item.statusName} kind="application" />
        {canMove ? (
          <Pressable onPress={onMove} accessibilityRole="button" accessibilityLabel={`Move ${item.name} to another stage`} hitSlop={6}
            style={({ hovered }: any) => [styles.moveBtn, hovered && { backgroundColor: colors.primarySoft }]}>
            <Text style={styles.moveText}>Move</Text>
            <Ionicons name="chevron-down" size={14} color={colors.primaryText} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  column: { backgroundColor: '#F3EFE4', borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, padding: space.md, alignSelf: 'flex-start' },
  colHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  colTitle: { flex: 1, fontFamily: fonts.bold, fontSize: 15, color: colors.text },
  count: { minWidth: 28, height: 24, borderRadius: 12, paddingHorizontal: 8, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.text },
  emptyCol: { paddingVertical: space.md, textAlign: 'center' },
  card: { backgroundColor: colors.surface, borderRadius: radius.input, borderWidth: 1, borderColor: colors.border, padding: space.md },
  cardLate: { borderColor: '#F3C9C9' },
  ref: { fontFamily: fonts.semibold, fontSize: 12, color: colors.muted, letterSpacing: 0.3 },
  name: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21, color: colors.text },
  moveBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36, minWidth: 44, paddingHorizontal: 10, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.primaryLine, justifyContent: 'center' },
  moveText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primaryText },
});
