'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpenCheck, CheckCircle2, Headphones, ShieldCheck, Video } from 'lucide-react';
import { AgentOnboardingTrack, type AgentEligibilitySnapshot } from '@aod/types';
import {
  AgentEligibilityMatrixCard,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  PrivateFileUploader,
  Select,
} from '@aod/ui';
import { businessApi } from '@/lib/business-store';

interface OnboardingOverviewPayload {
  profile: AgentEligibilitySnapshot & {
    id: string;
    reraStateCode?: string | null;
    reraCertificateObjectKey?: string | null;
    reraCertificateFileName?: string | null;
    reraReviewerNotes?: string | null;
    yearsExperienceDeclared: number;
    eligibilityNotes?: string | null;
  };
  platformRankPosition: number;
}

interface TrainingModuleItem {
  id: string;
  code: string;
  title: string;
  description: string;
  mediaType: 'AUDIO_PODCAST' | 'VIDEO_LESSON' | 'STUDY_GUIDE';
  mediaUrl: string;
  studyNotes: string;
  durationMinutes: number;
  passingScorePct: number;
  questions: Array<{
    id: string;
    prompt: string;
    options: string[];
  }>;
  progress: {
    mediaCompleted: boolean;
    lastScorePct?: number | null;
    passed: boolean;
    attemptCount: number;
  } | null;
}

export default function AgentOnboardingPage() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = React.useState<{ ok?: string; err?: string }>({});
  const [answersByModule, setAnswersByModule] = React.useState<Record<string, Record<string, number>>>({});
  const [reraNum, setReraNum] = React.useState('');
  const [reraState, setReraState] = React.useState('KA');
  const [uploadedCert, setUploadedCert] = React.useState<{ objectKey: string; fileName: string } | null>(null);

  const { data: overview, isLoading } = useQuery({
    queryKey: ['biz-onboarding-me'],
    queryFn: async () => (await businessApi.get<OnboardingOverviewPayload>('/agent-onboarding/me')).data,
  });

  const { data: modules } = useQuery({
    queryKey: ['biz-training-modules'],
    queryFn: async () => (await businessApi.get<TrainingModuleItem[]>('/agent-onboarding/training/modules')).data,
  });

  const [trackForm, setTrackForm] = React.useState<{
    track: AgentOnboardingTrack;
    requiresReraRegistration: boolean;
    yearsExperienceDeclared: number;
  }>({
    track: AgentOnboardingTrack.NEW_NO_RERA,
    requiresReraRegistration: true,
    yearsExperienceDeclared: 0,
  });

  React.useEffect(() => {
    if (overview?.profile) {
      setTrackForm({
        track: overview.profile.track as AgentOnboardingTrack,
        requiresReraRegistration: overview.profile.requiresReraRegistration,
        yearsExperienceDeclared: overview.profile.yearsExperienceDeclared ?? 0,
      });
      if (overview.profile.reraRegistrationNumber) setReraNum(overview.profile.reraRegistrationNumber);
      if (overview.profile.reraStateCode) setReraState(overview.profile.reraStateCode);
    }
  }, [overview]);

  const updateTrackMut = useMutation({
    mutationFn: async () => businessApi.post('/agent-onboarding/track', trackForm),
    onSuccess: () => {
      setNotice({ ok: 'Onboarding track & compliance declaration saved.' });
      void queryClient.invalidateQueries({ queryKey: ['biz-onboarding-me'] });
      void queryClient.invalidateQueries({ queryKey: ['biz-training-modules'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Unable to save track' }),
  });

  const completeMediaMut = useMutation({
    mutationFn: async (moduleId: string) =>
      businessApi.post(`/agent-onboarding/training/modules/${moduleId}/complete-media`),
    onSuccess: () => {
      setNotice({ ok: 'Study material marked completed. You can now submit your module assessment.' });
      void queryClient.invalidateQueries({ queryKey: ['biz-training-modules'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Update failed' }),
  });

  const submitQuizMut = useMutation({
    mutationFn: async (mod: TrainingModuleItem) => {
      const selected = answersByModule[mod.id] || {};
      const answers = mod.questions.map((q) => ({
        questionId: q.id,
        selectedOptionIndex: selected[q.id] ?? 0,
      }));
      return businessApi.post<{ scorePct: number; passed: boolean; passingScorePct: number }>(
        `/agent-onboarding/training/modules/${mod.id}/attempts`,
        { answers },
      );
    },
    onSuccess: (res) => {
      const d = res.data;
      setNotice(
        d.passed
          ? { ok: `Assessment passed with ${d.scorePct}% (required ${d.passingScorePct}%). Ranking updated.` }
          : { err: `Scored ${d.scorePct}% (need ${d.passingScorePct}% to pass). Review study notes and retry.` },
      );
      void queryClient.invalidateQueries({ queryKey: ['biz-onboarding-me'] });
      void queryClient.invalidateQueries({ queryKey: ['biz-training-modules'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Assessment failed' }),
  });

  const submitReraMut = useMutation({
    mutationFn: async () => {
      if (!uploadedCert) throw new Error('Upload your RERA certificate PDF/image first.');
      return businessApi.post('/agent-onboarding/rera', {
        reraRegistrationNumber: reraNum.trim(),
        reraStateCode: reraState.trim() || 'KA',
        reraCertificateObjectKey: uploadedCert.objectKey,
        reraCertificateFileName: uploadedCert.fileName,
      });
    },
    onSuccess: () => {
      setNotice({ ok: 'RERA registration & certificate submitted for Super Admin legal verification.' });
      void queryClient.invalidateQueries({ queryKey: ['biz-onboarding-me'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'RERA submission failed' }),
  });

  const profile = overview?.profile;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#101010]">
            Agent Onboarding &amp; RERA Verification
          </h1>
          <p className="text-xs text-[#525252]">
            Track statutory RERA verification, mentorship milestone progress, legal standing, and independent authorization separately.
          </p>
        </div>
        {overview && (
          <Badge tone="dark">Platform Rank #{overview.platformRankPosition}</Badge>
        )}
      </div>

      {notice.ok && (
        <div role="status" aria-live="polite" className="rounded-lg bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">
          {notice.ok}
        </div>
      )}
      {notice.err && (
        <div role="status" aria-live="polite" className="rounded-lg bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">
          {notice.err}
        </div>
      )}

      {!isLoading && profile && (
        <AgentEligibilityMatrixCard profile={profile} eligibilityNotes={profile.eligibilityNotes} />
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Track Configuration */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">1. Onboarding Track &amp; Legal Declaration</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div>
              <Label htmlFor="onb-track">Select Onboarding Track</Label>
              <Select
                id="onb-track"
                value={trackForm.track}
                onChange={(e) => setTrackForm((f) => ({ ...f, track: e.target.value as AgentOnboardingTrack }))}
              >
                <option value={AgentOnboardingTrack.NEW_NO_RERA}>New Agent — No Experience &amp; No RERA</option>
                <option value={AgentOnboardingTrack.EXPERIENCED_NO_RERA}>Experienced Agent — Without RERA</option>
                <option value={AgentOnboardingTrack.EXPERIENCED_RERA}>Experienced Agent — With RERA</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="onb-exp">Years of Experience</Label>
              <Input
                id="onb-exp"
                type="number"
                min={0}
                max={60}
                value={trackForm.yearsExperienceDeclared}
                onChange={(e) =>
                  setTrackForm((f) => ({ ...f, yearsExperienceDeclared: Number(e.target.value) || 0 }))
                }
              />
            </div>
            <label className="flex items-start gap-2 rounded-lg border border-[#E5E5E5] bg-[#F7F7F8] p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={trackForm.requiresReraRegistration}
                onChange={(e) => setTrackForm((f) => ({ ...f, requiresReraRegistration: e.target.checked }))}
                className="mt-0.5 h-4 w-4 accent-[#991B1B]"
              />
              <span className="text-[#101010] font-medium">
                Jurisdiction requires statutory RERA registration (independent legal authorization stays restricted until RERA certificate is verified).
              </span>
            </label>
            <Button variant="dark" size="sm" loading={updateTrackMut.isPending} onClick={() => updateTrackMut.mutate()}>
              Save Track Settings
            </Button>
          </CardContent>
        </Card>

        {/* RERA Submission */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4 text-[#991B1B]" aria-hidden="true" />
              2. RERA Registration &amp; Certificate Submission
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="rera-num">RERA Registration Number</Label>
                <Input
                  id="rera-num"
                  value={reraNum}
                  onChange={(e) => setReraNum(e.target.value)}
                  placeholder="PRM/KA/RERA/1251/..."
                />
              </div>
              <div>
                <Label htmlFor="rera-state">State / Authority Code</Label>
                <Input
                  id="rera-state"
                  value={reraState}
                  onChange={(e) => setReraState(e.target.value.toUpperCase())}
                  placeholder="KA"
                />
              </div>
            </div>
            <PrivateFileUploader
              presignEndpoint="/agent-onboarding/rera/presign"
              client={businessApi}
              label="Upload Official RERA Certificate (PDF/Image)"
              currentFileName={uploadedCert?.fileName || profile?.reraCertificateFileName}
              onUploaded={(res) => setUploadedCert({ objectKey: res.objectKey, fileName: res.fileName })}
            />
            {profile?.reraReviewerNotes && (
              <p className="rounded-md bg-[#F7F7F8] p-2.5 text-[#525252]">
                <strong>Reviewer Note:</strong> {profile.reraReviewerNotes}
              </p>
            )}
            <Button
              variant="primary"
              size="sm"
              loading={submitReraMut.isPending}
              disabled={!reraNum.trim() || !uploadedCert}
              onClick={() => submitReraMut.mutate()}
            >
              Submit RERA for Verification
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
