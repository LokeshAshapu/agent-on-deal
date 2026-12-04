'use client';

import * as React from 'react';
import { Award, CheckCircle2, FileCheck2, Lock, ShieldCheck, UploadCloud, Users } from 'lucide-react';
import type { AgentEligibilitySnapshot } from '@aod/types';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '../atoms/primitives';
import { ScoreMeterBar } from '../atoms/b2b-primitives';
import type { UploadClientAdapter } from './media-uploader';

function badgeToneForStatus(status: string): 'success' | 'warning' | 'red' | 'neutral' | 'info' {
  if (['COMPLETED', 'VERIFIED', 'LEGAL_ELIGIBLE', 'MILESTONE_COMPLETED', 'EXEMPT_NON_RERA_JURISDICTION'].includes(status)) {
    return 'success';
  }
  if (['IN_PROGRESS', 'PENDING', 'ACTIVE', 'UNDER_REVIEW', 'PENDING_ASSIGNMENT', 'PENDING_REQUIREMENTS'].includes(status)) {
    return 'warning';
  }
  if (['REJECTED', 'RESTRICTED'].includes(status)) {
    return 'red';
  }
  return 'neutral';
}

function cardSurfaceForStatus(status: string): string {
  const tone = badgeToneForStatus(status);
  if (tone === 'success') return 'border-[#BBF7D0] bg-[#F0FDF4]';
  if (tone === 'warning') return 'border-[#FDE68A] bg-[#FFFBEB]';
  if (tone === 'red') return 'border-[#FECACA] bg-[#FEF2F2]';
  return 'border-[#E5E5E5] bg-[#F7F7F8]';
}

export function AgentEligibilityMatrixCard({
  profile,
  eligibilityNotes,
  showTraining = false,
  showMentorship = false,
}: {
  profile: AgentEligibilitySnapshot;
  eligibilityNotes?: string | null;
  showTraining?: boolean;
  showMentorship?: boolean;
}) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-[#991B1B]" aria-hidden="true" />
            Qualification &amp; Legal Eligibility Tracker
          </CardTitle>
          <div className="flex items-center gap-2">
            <Badge tone="dark">Track: {profile.track}</Badge>
            <Badge tone={profile.independentWorkEligible ? 'success' : 'warning'}>
              {profile.independentWorkEligible ? 'Independent Work Authorized' : 'Supervised / Onboarding Restricted'}
            </Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          {showTraining && (
            <div className="rounded-xl border border-[#E5E5E5] bg-[#F7F7F8] p-3.5 space-y-1.5">
              <p className="font-bold text-[#525252] uppercase tracking-wider text-[10px]">1. Training &amp; Assessments</p>
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-[#101010]">
                  {profile.completedModulesCount} / {profile.requiredModulesCount} Modules
                </span>
                <Badge tone={badgeToneForStatus(profile.trainingStatus)}>{profile.trainingStatus}</Badge>
              </div>
              <p className="text-[#525252]">Avg Assessment Score: {profile.averageAssessmentScore}%</p>
            </div>
          )}

          <div className={`rounded-xl border p-3.5 space-y-1.5 ${cardSurfaceForStatus(profile.reraVerificationStatus)}`}>
            <p className="font-bold text-[#525252] uppercase tracking-wider text-[10px]">RERA Registration &amp; Cert</p>
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-[#101010] truncate">
                {profile.reraRegistrationNumber || (profile.requiresReraRegistration ? 'Not Submitted' : 'RERA Exempt')}
              </span>
              <Badge tone={badgeToneForStatus(profile.reraVerificationStatus)}>{profile.reraVerificationStatus}</Badge>
            </div>
            <p className="text-[#525252]">
              {profile.requiresReraRegistration ? 'Statutory RERA Required' : 'Non-RERA Jurisdiction Exempt'}
            </p>
          </div>

          {showMentorship && (
            <>
              <div className={`rounded-xl border p-3.5 space-y-1.5 ${cardSurfaceForStatus(profile.mentorshipStatus)}`}>
                <p className="font-bold text-[#525252] uppercase tracking-wider text-[10px]">Mentorship Assignment</p>
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-[#101010] inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-[#991B1B]" aria-hidden="true" />
                    {profile.isApprovedSeniorMentor ? 'Approved Senior Mentor' : 'Mentorship Track'}
                  </span>
                  <Badge tone={badgeToneForStatus(profile.mentorshipStatus)}>{profile.mentorshipStatus}</Badge>
                </div>
                <p className="text-[#525252]">Managed by Super Admin supervision assignments</p>
              </div>

              <div className={`rounded-xl border p-3.5 space-y-1.5 ${profile.mentorshipMilestoneCompleted ? 'border-[#BBF7D0] bg-[#F0FDF4]' : 'border-[#FDE68A] bg-[#FFFBEB]'}`}>
                <p className="font-bold text-[#525252] uppercase tracking-wider text-[10px]">
                  Assisted Deals (Milestone Only)
                </p>
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-[#101010] tabular-nums">
                    {profile.assistedDealsCount} / {profile.assistedDealsMilestoneTarget} Verified
                  </span>
                  <Badge tone={profile.mentorshipMilestoneCompleted ? 'success' : 'info'}>
                    {profile.mentorshipMilestoneCompleted ? 'MILESTONE MET' : 'IN PROGRESS'}
                  </Badge>
                </div>
                <p className="text-[#525252]">Does not replace statutory RERA registration</p>
              </div>
            </>
          )}

          <div className={`rounded-xl border p-3.5 space-y-1.5 ${cardSurfaceForStatus(profile.legalEligibilityStatus)}`}>
            <p className="font-bold text-[#525252] uppercase tracking-wider text-[10px]">Legal Eligibility</p>
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-[#101010]">{profile.legalEligible ? 'Verified' : 'Restricted'}</span>
              <Badge tone={badgeToneForStatus(profile.legalEligibilityStatus)}>{profile.legalEligibilityStatus}</Badge>
            </div>
            <p className="text-[#525252]">
              {profile.legalEligible
                ? 'Statutory legal requirements satisfied'
                : 'Requires verified RERA authorization'}
            </p>
          </div>

          <div className={`rounded-xl border p-3.5 space-y-1.5 ${profile.independentWorkEligible ? 'border-[#BBF7D0] bg-[#F0FDF4]' : 'border-[#FDE68A] bg-[#FFFBEB]'}`}>
            <p className="font-bold text-[#525252] uppercase tracking-wider text-[10px]">
              Independent Work &amp; Ranking
            </p>
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-[#101010] inline-flex items-center gap-1">
                {profile.independentWorkEligible ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A]" aria-hidden="true" />
                ) : (
                  <Lock className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
                )}
                {profile.independentWorkEligible ? 'Unlocked' : 'Locked'}
              </span>
              <Badge tone="dark" className="inline-flex items-center gap-1">
                <Award className="h-3 w-3" aria-hidden="true" /> {profile.rankingTier} ({profile.rankingScore})
              </Badge>
            </div>
            <ScoreMeterBar label="Platform Ranking Score" score={profile.rankingScore} />
          </div>
        </div>

        {eligibilityNotes && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-lg border border-[#E5E5E5] bg-white px-3.5 py-2.5 text-xs font-medium text-[#101010]"
          >
            {eligibilityNotes}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function MandateConsentBox({
  title,
  mandateText,
  mandateAccepted,
  onMandateAcceptedChange,
  disclaimerAccepted,
  onDisclaimerAcceptedChange,
  disabled,
}: {
  title: string;
  mandateText: string;
  mandateAccepted: boolean;
  onMandateAcceptedChange: (val: boolean) => void;
  disclaimerAccepted: boolean;
  onDisclaimerAcceptedChange: (val: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="rounded-xl border border-[#E5E5E5] bg-[#F7F7F8] p-4 space-y-3 text-xs">
      <p className="font-bold text-[#101010]">{title}</p>
      <div className="rounded-lg border border-[#E5E5E5] bg-white p-3 text-[#525252] leading-relaxed">
        {mandateText}
      </div>
      <label className="flex items-start gap-2.5 cursor-pointer text-[#101010] font-semibold">
        <input
          type="checkbox"
          disabled={disabled}
          checked={mandateAccepted}
          onChange={(e) => onMandateAcceptedChange(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-[#991B1B]"
        />
        <span>Commission mandate acknowledgment obtained from represented party and recorded by me.</span>
      </label>
      <label className="flex items-start gap-2.5 cursor-pointer text-[#101010] font-semibold">
        <input
          type="checkbox"
          disabled={disabled}
          checked={disclaimerAccepted}
          onChange={(e) => onDisclaimerAcceptedChange(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-[#991B1B]"
        />
        <span>Agent On Deal platform disclaimers, anti-circumvention, and RERA compliance terms acknowledged.</span>
      </label>
    </div>
  );
}

export function VarianceDiffList({
  matchingReasons,
  differences,
}: {
  matchingReasons: string[];
  differences: string[];
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
      <div className="rounded-lg border border-[#BBF7D0] bg-[#DCFCE7]/50 p-3 space-y-1.5">
        <p className="font-bold text-[#14532D]">Why It Matched</p>
        <ul className="space-y-1 text-[#14532D] list-disc pl-4">
          {matchingReasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </div>
      <div className="rounded-lg border border-[#FDE68A] bg-[#FEF3C7]/60 p-3 space-y-1.5">
        <p className="font-bold text-[#78350F]">Tolerance / Differences</p>
        {differences.length === 0 ? (
          <p className="text-[#78350F]">Exact parameter alignment with zero variance.</p>
        ) : (
          <ul className="space-y-1 text-[#78350F] list-disc pl-4">
            {differences.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

const PRIVATE_DOC_MIME = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export function PrivateFileUploader({
  presignEndpoint,
  client,
  label = 'Upload Proof / Certificate (PDF, PNG, JPG)',
  currentFileName,
  onUploaded,
}: {
  presignEndpoint: string;
  client: UploadClientAdapter;
  label?: string;
  currentFileName?: string | null;
  onUploaded: (result: { objectKey: string; fileName: string; mimeType: string; sizeBytes: number }) => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState<{ ok?: string; err?: string }>({});

  const onChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStatus({});
    if (!PRIVATE_DOC_MIME.includes(file.type)) {
      setStatus({ err: 'Allowed formats: PDF, PNG, JPG, WEBP' });
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setStatus({ err: 'Max file size is 25 MB' });
      return;
    }
    setBusy(true);
    try {
      const presignRes = await client.post<{
        configured: boolean;
        objectKey: string;
        uploadUrl: string | null;
        headers: Record<string, string>;
        message: string;
      }>(presignEndpoint, {
        fileName: file.name,
        contentType: file.type,
        sizeBytes: file.size,
      });
      const presign = presignRes.data;
      if (!presign.configured || !presign.uploadUrl) {
        setStatus({ err: presign.message });
        return;
      }
      const putRes = await fetch(presign.uploadUrl, {
        method: 'PUT',
        headers: presign.headers || { 'Content-Type': file.type },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error(`Upload failed (${putRes.status})`);
      }
      setStatus({ ok: `Uploaded "${file.name}"` });
      onUploaded({
        objectKey: presign.objectKey,
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
      });
    } catch (err) {
      setStatus({ err: err instanceof Error ? err.message : 'Upload failed' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 rounded-lg border border-dashed border-[#D4D4D8] bg-white p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-[#101010] inline-flex items-center gap-1.5">
          <UploadCloud className="h-4 w-4 text-[#991B1B]" aria-hidden="true" />
          {label}
        </span>
        {currentFileName && (
          <Badge tone="success" className="inline-flex items-center gap-1">
            <FileCheck2 className="h-3 w-3" aria-hidden="true" /> {currentFileName}
          </Badge>
        )}
      </div>
      <input
        type="file"
        disabled={busy}
        accept=".pdf,.png,.jpg,.jpeg,.webp"
        onChange={onChange}
        className="block w-full text-xs text-[#525252] file:mr-3 file:rounded-md file:border file:border-[#E5E5E5] file:bg-[#F7F7F8] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#101010] hover:file:bg-[#E5E5E5]"
      />
      {busy && <p className="text-[#525252]">Uploading to private encrypted storage...</p>}
      {status.ok && <p className="font-semibold text-[#14532D]">{status.ok}</p>}
      {status.err && <p className="font-semibold text-[#991B1B]">{status.err}</p>}
    </div>
  );
}
