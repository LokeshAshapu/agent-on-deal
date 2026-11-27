'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, CheckCircle2, FileDown, ShieldCheck, Users } from 'lucide-react';
import type { AgentEligibilitySnapshot } from '@aod/types';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select, Textarea } from '@aod/ui';
import { adminApi } from '@/lib/store';

interface AdminAgentRow {
  id: string;
  fullName: string;
  email: string;
  agentOnboardingProfile: (AgentEligibilitySnapshot & {
    reraCertificateObjectKey?: string | null;
    reraCertificateFileName?: string | null;
    eligibilityNotes?: string | null;
  }) | null;
  mentorshipAsMentee: Array<{ mentor: { id: string; fullName: string } }>;
  _count: { submittedPropEnquiries: number; submittedRequirements: number };
}

interface AdminAgentsPayload {
  agents: AdminAgentRow[];
  pendingAssistedDeals: Array<{
    id: string;
    summary: string;
    createdAt: string;
    mentee: { id: string; fullName: string; email: string };
    mentor: { id: string; fullName: string };
  }>;
  trainingModules: Array<{
    id: string;
    code: string;
    title: string;
    mediaType: string;
    durationMinutes: number;
    passingScorePct: number;
  }>;
}

export default function AdminAgentsCompliancePage() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = React.useState<{ ok?: string; err?: string }>({});
  const [assignMenteeId, setAssignMenteeId] = React.useState('');
  const [assignMentorId, setAssignMentorId] = React.useState('');
  const [modForm, setModForm] = React.useState({
    code: '',
    title: '',
    description: '',
    mediaType: 'AUDIO_PODCAST',
    mediaUrl: '/audio/new-module.mp3',
    studyNotes: '',
    durationMinutes: 15,
    passingScorePct: 70,
    qPrompt: '',
    qOpt1: '',
    qOpt2: '',
  });

  const { data } = useQuery({
    queryKey: ['admin-agents-onboarding'],
    queryFn: async () => (await adminApi.get<AdminAgentsPayload>('/agent-onboarding/admin/agents')).data,
  });

  const reraReviewMut = useMutation({
    mutationFn: async ({
      userId,
      status,
      requiresReraRegistration,
    }: {
      userId: string;
      status: 'VERIFIED' | 'REJECTED';
      requiresReraRegistration?: boolean;
    }) =>
      adminApi.patch(`/agent-onboarding/admin/agents/${userId}/rera`, {
        status,
        reviewNotes: status === 'VERIFIED' ? 'Verified RERA registration by Super Admin' : 'RERA certificate rejected',
        ...(requiresReraRegistration !== undefined ? { requiresReraRegistration } : {}),
      }),
    onSuccess: () => {
      setNotice({ ok: 'Agent RERA & legal eligibility state recomputed.' });
      void queryClient.invalidateQueries({ queryKey: ['admin-agents-onboarding'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'RERA review failed' }),
  });

  const toggleMentorMut = useMutation({
    mutationFn: async ({ userId, approve }: { userId: string; approve: boolean }) =>
      adminApi.patch(`/agent-onboarding/admin/agents/${userId}/senior-mentor`, {
        isApprovedSeniorMentor: approve,
        maxMenteeCapacity: 5,
      }),
    onSuccess: () => {
      setNotice({ ok: 'Senior Mentor status updated.' });
      void queryClient.invalidateQueries({ queryKey: ['admin-agents-onboarding'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Mentor toggle failed' }),
  });

  const assignMentorMut = useMutation({
    mutationFn: async () =>
      adminApi.post('/agent-onboarding/admin/mentorship/assign', {
        menteeUserId: assignMenteeId,
        mentorUserId: assignMentorId,
        notes: 'Assigned by Super Admin Compliance Team',
      }),
    onSuccess: () => {
      setNotice({ ok: 'Mentorship assignment created.' });
      void queryClient.invalidateQueries({ queryKey: ['admin-agents-onboarding'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Assignment failed' }),
  });

  const verifyAssistedMut = useMutation({
    mutationFn: async (recordId: string) =>
      adminApi.patch(`/agent-onboarding/admin/assisted-deals/${recordId}/verify`, { approved: true }),
    onSuccess: () => {
      setNotice({ ok: 'Assisted deal milestone verified (RERA legal rule preserved independently).' });
      void queryClient.invalidateQueries({ queryKey: ['admin-agents-onboarding'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Verification failed' }),
  });

  const createModuleMut = useMutation({
    mutationFn: async () =>
      adminApi.post('/agent-onboarding/admin/training/modules', {
        code: modForm.code,
        title: modForm.title,
        description: modForm.description,
        mediaType: modForm.mediaType,
        mediaUrl: modForm.mediaUrl,
        studyNotes: modForm.studyNotes,
        durationMinutes: modForm.durationMinutes,
        passingScorePct: modForm.passingScorePct,
        questions: [
          {
            id: 'q1',
            prompt: modForm.qPrompt,
            options: [modForm.qOpt1, modForm.qOpt2],
            correctOptionIndex: 0,
          },
        ],
      }),
    onSuccess: () => {
      setNotice({ ok: 'Training module & assessment published.' });
      void queryClient.invalidateQueries({ queryKey: ['admin-agents-onboarding'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Module creation failed' }),
  });

  const approvedMentors = (data?.agents || []).filter((a) => a.agentOnboardingProfile?.isApprovedSeniorMentor);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#101010]">
          Agent Onboarding, Training, RERA &amp; Mentorship Oversight
        </h1>
        <p className="text-xs text-[#525252]">
          Enforce statutory RERA checks separately from mentorship assisted-deal milestones, approve senior mentors, verify certificates, and manage curriculum.
        </p>
      </div>

      {notice.ok && <div className="rounded-lg bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">{notice.ok}</div>}
      {notice.err && <div className="rounded-lg bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">{notice.err}</div>}

      {/* Agent Qualification Matrix */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-[#991B1B]" aria-hidden="true" />
            Registered Agents &amp; 6-Dimension Eligibility Status
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          {(data?.agents || []).map((ag) => {
            const p = ag.agentOnboardingProfile;
            return (
              <div key={ag.id} className="rounded-xl border border-[#E5E5E5] p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-extrabold text-[#101010]">{ag.fullName}</p>
                    <p className="text-[#525252]">{ag.email}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone="dark">{p?.track || 'UNSET'}</Badge>
                    <Badge tone={p?.trainingStatus === 'COMPLETED' ? 'success' : 'warning'}>
                      Training: {p?.trainingStatus || 'NOT_STARTED'} ({p?.averageAssessmentScore ?? 0}%)
                    </Badge>
                    <Badge tone={p?.reraVerificationStatus === 'VERIFIED' ? 'success' : 'warning'}>
                      RERA: {p?.reraVerificationStatus || 'UNVERIFIED'}
                    </Badge>
                    <Badge tone="info">
                      Assisted: {p?.assistedDealsCount ?? 0}/{p?.assistedDealsMilestoneTarget ?? 5}
                    </Badge>
                    <Badge tone={p?.legalEligible ? 'success' : 'red'}>
                      Legal: {p?.legalEligible ? 'ELIGIBLE' : 'RESTRICTED'}
                    </Badge>
                    <Badge tone={p?.independentWorkEligible ? 'success' : 'warning'}>
                      Independent: {p?.independentWorkEligible ? 'YES' : 'NO'}
                    </Badge>
                    <Badge tone="neutral">
                      <Award className="h-3 w-3 inline mr-1" />
                      {p?.rankingTier || 'BRONZE'} ({p?.rankingScore ?? 0})
                    </Badge>
                  </div>
                </div>

                {p?.eligibilityNotes && <p className="text-[#525252]">{p.eligibilityNotes}</p>}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {p?.reraCertificateObjectKey && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const res = await adminApi.get<{ downloadUrl: string }>(
                          `/agent-onboarding/admin/agents/${ag.id}/rera-certificate`,
                        );
                        window.open(res.data.downloadUrl, '_blank', 'noopener,noreferrer');
                      }}
                    >
                      <FileDown className="h-3.5 w-3.5" aria-hidden="true" /> Inspect RERA Cert
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => reraReviewMut.mutate({ userId: ag.id, status: 'VERIFIED' })}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Verify RERA
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => reraReviewMut.mutate({ userId: ag.id, status: 'REJECTED' })}
                  >
                    Reject RERA
                  </Button>
                  <Button
                    size="sm"
                    variant="dark"
                    onClick={() =>
                      toggleMentorMut.mutate({ userId: ag.id, approve: !(p?.isApprovedSeniorMentor ?? false) })
                    }
                  >
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                    {p?.isApprovedSeniorMentor ? 'Revoke Senior Mentor' : 'Approve Senior Mentor'}
                  </Button>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Mentorship Assignment & Assisted Deal Approvals */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Assign Senior Mentor &amp; Verify Assisted Deals</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <Label>Mentee Agent</Label>
                <Select value={assignMenteeId} onChange={(e) => setAssignMenteeId(e.target.value)}>
                  <option value="">Select agent...</option>
                  {(data?.agents || []).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.fullName} ({a.agentOnboardingProfile?.track || 'NEW'})
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Approved Senior Mentor</Label>
                <Select value={assignMentorId} onChange={(e) => setAssignMentorId(e.target.value)}>
                  <option value="">Select approved mentor...</option>
                  {approvedMentors.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName} ({m.agentOnboardingProfile?.rankingTier})
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <Button
              size="sm"
              variant="primary"
              disabled={!assignMenteeId || !assignMentorId}
              loading={assignMentorMut.isPending}
              onClick={() => assignMentorMut.mutate()}
            >
              Assign Senior Mentor
            </Button>

            <div className="border-t border-[#E5E5E5] pt-3 space-y-2">
              <p className="font-bold text-[#101010]">Mentor-Signed Assisted Deals Pending Verification</p>
              {(data?.pendingAssistedDeals || []).length === 0 ? (
                <p className="text-[#525252]">No pending assisted deal sign-offs.</p>
              ) : (
                data?.pendingAssistedDeals.map((d) => (
                  <div key={d.id} className="flex items-center justify-between gap-2 rounded-lg border border-[#E5E5E5] p-2.5">
                    <div>
                      <p className="font-bold text-[#101010]">
                        {d.mentee.fullName} (Mentor: {d.mentor.fullName})
                      </p>
                      <p className="text-[#525252]">{d.summary}</p>
                    </div>
                    <Button size="sm" variant="primary" onClick={() => verifyAssistedMut.mutate(d.id)}>
                      Verify Milestone Credit
                    </Button>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        {/* Publish Curriculum Module */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Add Podcast / Training Assessment Module</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createModuleMut.mutate();
              }}
              className="space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label>Module Code</Label>
                  <Input required value={modForm.code} onChange={(e) => setModForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} placeholder="MOD-CITY-04" />
                </div>
                <div>
                  <Label>Media Type</Label>
                  <Select value={modForm.mediaType} onChange={(e) => setModForm((f) => ({ ...f, mediaType: e.target.value }))}>
                    <option value="AUDIO_PODCAST">AUDIO_PODCAST</option>
                    <option value="VIDEO_LESSON">VIDEO_LESSON</option>
                    <option value="STUDY_GUIDE">STUDY_GUIDE</option>
                  </Select>
                </div>
              </div>
              <div>
                <Label>Module Title</Label>
                <Input required value={modForm.title} onChange={(e) => setModForm((f) => ({ ...f, title: e.target.value }))} />
              </div>
              <div>
                <Label>Description</Label>
                <Input required value={modForm.description} onChange={(e) => setModForm((f) => ({ ...f, description: e.target.value }))} />
              </div>
              <div>
                <Label>Study Notes</Label>
                <Textarea rows={2} required value={modForm.studyNotes} onChange={(e) => setModForm((f) => ({ ...f, studyNotes: e.target.value }))} />
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="sm:col-span-3">
                  <Label>Assessment Question</Label>
                  <Input required value={modForm.qPrompt} onChange={(e) => setModForm((f) => ({ ...f, qPrompt: e.target.value }))} />
                </div>
                <div className="sm:col-span-2">
                  <Label>Correct Answer Option</Label>
                  <Input required value={modForm.qOpt1} onChange={(e) => setModForm((f) => ({ ...f, qOpt1: e.target.value }))} />
                </div>
                <div>
                  <Label>Distractor Option</Label>
                  <Input required value={modForm.qOpt2} onChange={(e) => setModForm((f) => ({ ...f, qOpt2: e.target.value }))} />
                </div>
              </div>
              <Button size="sm" variant="primary" loading={createModuleMut.isPending} type="submit">
                Publish Training Module
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
