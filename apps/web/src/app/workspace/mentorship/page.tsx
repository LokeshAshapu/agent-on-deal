'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, CheckCircle2, Users } from 'lucide-react';
import type { AgentEligibilitySnapshot } from '@aod/types';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, ScoreMeterBar, Textarea } from '@aod/ui';
import { businessApi } from '@/lib/business-store';

interface MentorshipWorkspacePayload {
  profile: AgentEligibilitySnapshot & { eligibilityNotes?: string | null };
  asMentee: Array<{
    id: string;
    status: string;
    notes?: string | null;
    startedAt: string;
    mentor: {
      id: string;
      fullName: string;
      agentOnboardingProfile?: { rankingTier: string; rankingScore: number; reraRegistrationNumber?: string | null } | null;
    };
  }>;
  asMentor: Array<{
    id: string;
    status: string;
    mentee: {
      id: string;
      fullName: string;
      agentOnboardingProfile?: AgentEligibilitySnapshot | null;
    };
  }>;
  menteeAssistedDeals: Array<{
    id: string;
    summary: string;
    mentorSignedOff: boolean;
    adminVerified: boolean;
    createdAt: string;
    mentor: { fullName: string };
  }>;
  pendingMentorReviews: Array<{
    id: string;
    summary: string;
    createdAt: string;
    mentee: { fullName: string };
  }>;
}

export default function AgentMentorshipPage() {
  const queryClient = useQueryClient();
  const [summary, setSummary] = React.useState('');
  const [notice, setNotice] = React.useState<{ ok?: string; err?: string }>({});

  const { data } = useQuery({
    queryKey: ['biz-mentorship'],
    queryFn: async () => (await businessApi.get<MentorshipWorkspacePayload>('/agent-onboarding/mentorship/me')).data,
  });

  const submitAssistedMut = useMutation({
    mutationFn: async () => businessApi.post('/agent-onboarding/mentorship/assisted-deals', { summary }),
    onSuccess: () => {
      setSummary('');
      setNotice({ ok: 'Assisted deal logged and sent to your Senior Mentor for sign-off.' });
      void queryClient.invalidateQueries({ queryKey: ['biz-mentorship'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Unable to log assisted deal' }),
  });

  const mentorSignOffMut = useMutation({
    mutationFn: async (recordId: string) =>
      businessApi.post(`/agent-onboarding/mentorship/assisted-deals/${recordId}/mentor-signoff`, { approved: true }),
    onSuccess: () => {
      setNotice({ ok: 'Mentee assisted deal signed off cleanly.' });
      void queryClient.invalidateQueries({ queryKey: ['biz-mentorship'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Sign-off failed' }),
  });

  const profile = data?.profile;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#101010]">Mentorship, Assisted Deals &amp; Ranking</h1>
        <p className="text-xs text-[#525252]">
          Assisted deals measure mentorship practice readiness (5-deal milestone). Statutory RERA verification remains strictly enforced where RERA applies.
        </p>
      </div>

      {notice.ok && <div className="rounded-lg bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">{notice.ok}</div>}
      {notice.err && <div className="rounded-lg bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">{notice.err}</div>}

      {profile && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Users className="h-4 w-4 text-[#991B1B]" aria-hidden="true" />
                Mentorship Milestone Progress (Practice Only)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <ScoreMeterBar
                label="Verified Assisted Deals"
                score={profile.assistedDealsCount}
                max={profile.assistedDealsMilestoneTarget}
                hint={
                  profile.mentorshipMilestoneCompleted
                    ? 'Mentorship milestone (5 assisted deals) completed. Check Legal Eligibility for statutory RERA status.'
                    : 'Assisted deals require both Senior Mentor sign-off and Super Admin verification.'
                }
              />
              <div className="flex flex-wrap gap-2">
                <Badge tone="info">Mentorship: {profile.mentorshipStatus}</Badge>
                <Badge tone={profile.legalEligible ? 'success' : 'warning'}>Legal: {profile.legalEligibilityStatus}</Badge>
                <Badge tone={profile.independentWorkEligible ? 'success' : 'red'}>
                  Independent: {profile.independentWorkEligible ? 'AUTHORIZED' : 'RESTRICTED'}
                </Badge>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Award className="h-4 w-4 text-[#991B1B]" aria-hidden="true" />
                Agent Ranking &amp; Standing
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <ScoreMeterBar
                label={`Tier: ${profile.rankingTier}`}
                score={profile.rankingScore}
                max={100}
                hint="Calculated from training assessments (40%), RERA verification (25%), assisted mentorship milestone (20%), and closed B2B deals (15%)."
              />
            </CardContent>
          </Card>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Assigned Senior Mentor &amp; Assisted Deal Log</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            {(data?.asMentee || []).filter((m) => m.status === 'ACTIVE').length === 0 ? (
              <EmptyState
                title="No active mentor assigned"
                description="Super Admin assigns approved Senior Mentors to onboarding Track 1 & 2 agents."
              />
            ) : (
              data?.asMentee
                .filter((m) => m.status === 'ACTIVE')
                .map((m) => (
                  <div key={m.id} className="rounded-lg border border-[#E5E5E5] bg-[#F7F7F8] p-3.5 space-y-1">
                    <p className="font-extrabold text-[#101010]">{m.mentor.fullName}</p>
                    <p className="text-[#525252]">
                      Rank: {m.mentor.agentOnboardingProfile?.rankingTier || 'GOLD'} ({m.mentor.agentOnboardingProfile?.rankingScore ?? 0}) • RERA:{' '}
                      {m.mentor.agentOnboardingProfile?.reraRegistrationNumber || 'Verified'}
                    </p>
                  </div>
                ))
            )}

            <div className="border-t border-[#E5E5E5] pt-3 space-y-2">
              <p className="font-bold text-[#101010]">Log Supervised Assisted Deal</p>
              <Textarea
                rows={2}
                placeholder="Describe property site check, mandate verification, or deal closing assistance completed under your mentor..."
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
              />
              <Button
                size="sm"
                variant="primary"
                disabled={summary.trim().length < 10}
                loading={submitAssistedMut.isPending}
                onClick={() => submitAssistedMut.mutate()}
              >
                Submit Assisted Deal for Mentor Sign-Off
              </Button>
            </div>

            <div className="space-y-2 pt-2">
              {(data?.menteeAssistedDeals || []).map((rec) => (
                <div key={rec.id} className="flex items-start justify-between gap-2 rounded-lg border border-[#E5E5E5] p-3">
                  <div>
                    <p className="font-semibold text-[#101010]">{rec.summary}</p>
                    <p className="text-[#525252]">Mentor: {rec.mentor.fullName}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <Badge tone={rec.mentorSignedOff ? 'success' : 'warning'}>
                      {rec.mentorSignedOff ? 'Mentor Signed' : 'Awaiting Mentor'}
                    </Badge>
                    <Badge tone={rec.adminVerified ? 'success' : 'neutral'}>
                      {rec.adminVerified ? 'Admin Verified' : 'Admin Pending'}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Senior Mentor Console (Supervised Mentees)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            {(data?.pendingMentorReviews || []).length > 0 && (
              <div className="space-y-2">
                <p className="font-bold text-[#991B1B]">Assisted Deals Awaiting Your Sign-Off</p>
                {data?.pendingMentorReviews.map((rev) => (
                  <div key={rev.id} className="flex items-center justify-between gap-3 rounded-lg border border-[#FDE68A] bg-[#FEF3C7]/40 p-3">
                    <div>
                      <p className="font-bold text-[#101010]">{rev.mentee.fullName}</p>
                      <p className="text-[#525252]">{rev.summary}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="primary"
                      loading={mentorSignOffMut.isPending}
                      onClick={() => mentorSignOffMut.mutate(rev.id)}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Sign Off
                    </Button>
                  </div>
                ))}
              </div>
            )}

            {(data?.asMentor || []).length === 0 ? (
              <EmptyState
                title="No mentees assigned"
                description="Once approved by Super Admin as a Senior Mentor, assigned mentees and sign-offs appear here."
              />
            ) : (
              <div className="space-y-2">
                {data?.asMentor.map((m) => (
                  <div key={m.id} className="rounded-lg border border-[#E5E5E5] p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#101010]">{m.mentee.fullName}</span>
                      <Badge tone="info">{m.mentee.agentOnboardingProfile?.track}</Badge>
                    </div>
                    <p className="text-[#525252]">
                      Assisted: {m.mentee.agentOnboardingProfile?.assistedDealsCount ?? 0}/5 • RERA:{' '}
                      {m.mentee.agentOnboardingProfile?.reraVerificationStatus ?? 'UNVERIFIED'}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
