import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { colors, space } from '../../theme';
import { useLoad } from '../../hooks/useAsync';
import { Button, EmptyState, ErrorState, Segmented, SkeletonList, useToast } from '../../ui';
import { Hiring } from '../../careers/api';
import { useCareers } from '../../careers/CareersContext';
import type { MyInterview } from '../../careers/types';
import { ConsoleLayout, DataRow, Section, careersStyles } from '../../careers/ui';
import { ConflictQuestion, Flag, INTERVIEW_KINDS, INTERVIEW_STATUS, interviewWhen, plural } from '../../careers/ui/pipeline-kit';

const kindName = (k: string) => INTERVIEW_KINDS.find((x) => x.key === k)?.name || 'Interview';
const startsIn = (i: MyInterview) => Date.parse(i.startsAt) || 0;
const unanswered = (i: MyInterview) => i.conflict === 'unanswered' || i.conflict === 'pending';

/**
 * ConsoleInterviews (/careers/console/interviews): the interviews and assessments where the signed-in
 * person is on the panel, the conflict-of-interest questions they still have to answer, and the
 * scorecards they owe.
 */
export function ConsoleInterviews({ navigation }: any) {
  const { staff, can } = useCareers();
  const mine = useLoad(() => (staff ? Hiring.myInterviews() : Promise.resolve(null)), [staff?.actor.id]);
  const toast = useToast();
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const open = (i: MyInterview, section: string) => navigation.navigate('ConsoleApplication', { id: i.applicationId, tab: section });

  return (
    <ConsoleLayout section="interviews" title="Your interviews" subtitle="Interviews and assessments where you are on the panel."
      actions={can('applications.view') ? <Button title="All applications" icon="people-outline" variant="ghost" size="sm" full={false} onPress={() => navigation.navigate('ConsoleApplications')} /> : undefined}>
      {() => {
        if (!mine.data) return mine.error && !mine.loading ? <ErrorState message={mine.error} onRetry={mine.reload} /> : <SkeletonList rows={4} />;
        const items = mine.data.items || [];
        if (!items.length) {
          return (
            <EmptyState icon="calendar-outline" title="No interviews yet"
              text="When a recruiter adds you to an interview panel, it appears here. You answer a conflict-of-interest question before you see the candidate." />
          );
        }
        const now = Date.now();
        const conflicts = items.filter(unanswered);
        const due = items.filter((i) => i.conflict === 'none' && i.scorecard !== 'submitted' && i.status !== 'no_show' && (i.status === 'completed' || startsIn(i) <= now));
        const upcoming = items.filter((i) => i.status === 'scheduled' && startsIn(i) > now).sort((a, b) => startsIn(a) - startsIn(b));
        const past = items.filter((i) => !(i.status === 'scheduled' && startsIn(i) > now)).sort((a, b) => startsIn(b) - startsIn(a));
        const shown = tab === 'upcoming' ? upcoming : past;
        return (
          <View>
            {mine.error ? <Text style={[careersStyles.caption, { color: colors.danger, marginBottom: space.md }]}>{mine.error}</Text> : null}
            {conflicts.length ? (
              <Section title="Conflict of interest questions" subtitle={`${plural(conflicts.length, 'question')} to answer before you see the candidate.`}>
                {conflicts.map((i) => {
                  const when = interviewWhen(i.startsAt, i.timezone);
                  return (
                    <ConflictQuestion key={i.id} interviewId={i.id} title={`${i.title} · ${i.role}`} when={[i.ref, when.main].filter(Boolean).join(' · ')}
                      onAnswered={(a) => { toast.show(a === 'none' ? 'Thank you. You can now open the application.' : 'Conflict declared. The recruiter has been told.'); mine.reload(); }} />
                  );
                })}
              </Section>
            ) : null}

            {due.length ? (
              <Section title="Scorecards due" subtitle="Submit yours to see the other reviewers' scorecards.">
                <View style={{ borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: colors.border }}>
                  {due.map((i) => (
                    <DataRow key={i.id} title={i.title} subtitle={[i.candidate || i.ref, i.role, interviewWhen(i.startsAt, i.timezone).main].filter(Boolean).join(' · ')}
                      meta={<Flag label={i.scorecard === 'draft' ? 'Draft saved' : 'Not started'} tone={i.scorecard === 'draft' ? 'info' : 'warning'} />}
                      onPress={() => open(i, 'scorecards')} accessibilityLabel={`Write the scorecard for ${i.title}, ${i.candidate || i.ref}`} />
                  ))}
                </View>
              </Section>
            ) : null}

            <Segmented value={tab} onChange={setTab} style={{ marginBottom: space.lg, maxWidth: 420 }}
              options={[{ key: 'upcoming', label: 'Upcoming', count: upcoming.length }, { key: 'past', label: 'Past', count: past.length }]} />
            {!shown.length ? (
              <EmptyState icon="calendar-clear-outline" title={tab === 'upcoming' ? 'Nothing coming up' : 'No past interviews'}
                text={tab === 'upcoming' ? 'Interviews that are still to come appear here.' : 'Interviews that have taken place, or are closed, appear here.'} />
            ) : (
              <View style={{ borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: colors.border }} accessibilityRole="list">
                {shown.map((i) => <InterviewRow key={i.id} item={i} onOpen={() => open(i, unanswered(i) ? 'overview' : 'interviews')} />)}
              </View>
            )}
          </View>
        );
      }}
    </ConsoleLayout>
  );
}

function InterviewRow({ item: i, onOpen }: { item: MyInterview; onOpen: () => void }) {
  const when = interviewWhen(i.startsAt, i.timezone);
  const facts = [i.modeName, i.durationMin ? `${i.durationMin} minutes` : '', i.location].filter(Boolean).join(' · ');
  const meta = (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        <Flag label={INTERVIEW_STATUS[i.status] || i.status} tone={i.status === 'scheduled' ? 'info' : 'muted'} />
        {unanswered(i) ? <Flag label="Conflict question to answer" tone="warning" icon="alert-circle-outline" /> : null}
        {i.scorecard === 'submitted' ? <Flag label="Scorecard submitted" tone="success" icon="checkmark" /> : i.scorecard === 'draft' ? <Flag label="Scorecard draft" tone="info" /> : null}
      </View>
      <Text style={careersStyles.caption}>{when.main}</Text>
      {when.local ? <Text style={careersStyles.caption}>Your time: {when.local}</Text> : null}
      {facts ? <Text style={careersStyles.caption} numberOfLines={2}>{facts}</Text> : null}
    </View>
  );
  return (
    <DataRow title={`${i.title} (${kindName(i.kind).toLowerCase()})`}
      subtitle={[i.candidate || 'Candidate hidden until you answer the conflict question', i.role, i.ref].filter(Boolean).join(' · ')}
      meta={meta} onPress={onOpen} accessibilityLabel={`Open ${i.title}, ${i.candidate || i.ref}, ${when.main}`} />
  );
}
