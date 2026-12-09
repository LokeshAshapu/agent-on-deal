'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  BadgeCheck,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { Badge, Button, Card, CardContent, Skeleton, buttonVariants } from '@aod/ui';
import { formatEnumLabel, statusBadgeTone } from '@/components/core/status-helpers';
import { businessApi, useBusinessStore } from '@/lib/business-store';

export default function PartnerAgentProfilePage() {
  const { userId: partnerUserId } = useParams<{ userId: string }>();
  const router = useRouter();
  const { user, accessToken } = useBusinessStore();
  const [errMsg, setErrMsg] = React.useState<string | null>(null);

  const profileQuery = useQuery({
    queryKey: ['core-partner-profile', partnerUserId],
    enabled: Boolean(user && accessToken && partnerUserId),
    queryFn: async () => (await businessApi.core.agents.getPartnerProfile(partnerUserId)).data,
  });

  const messageMutation = useMutation({
    mutationFn: async () =>
      (await businessApi.core.messaging.startDirectConversation(partnerUserId)).data,
    onSuccess: (res) => {
      router.push(`/workspace/messages?conversationId=${res.conversationId}`);
    },
    onError: (err) => {
      setErrMsg(err instanceof Error ? err.message : 'Unable to start conversation');
    },
  });

  if (profileQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (profileQuery.error || !profileQuery.data) {
    return (
      <Card>
        <CardContent className="p-6 space-y-4">
          <div className="flex items-center gap-2 text-[#991B1B] font-bold">
            <ShieldCheck className="h-5 w-5" />
            Unable to View Partner Profile
          </div>
          <p className="text-xs text-[#525252]">
            {profileQuery.error instanceof Error
              ? profileQuery.error.message
              : 'Partner profile is unavailable.'}
          </p>
          <Link href="/workspace/directory" className={buttonVariants({ size: 'sm', variant: 'outline' })}>
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back to Partner Directory
          </Link>
        </CardContent>
      </Card>
    );
  }

  const { agent, conversationId } = profileQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/workspace/directory" className={buttonVariants({ size: 'sm', variant: 'outline' })}>
          <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back to Directory
        </Link>
      </div>

      {errMsg ? (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEE2E2] p-3 text-xs text-[#991B1B]" role="alert">
          {errMsg}
        </div>
      ) : null}

      <Card className="border-[#E5E5E5] bg-white">
        <CardContent className="p-6 sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
            <div className="flex shrink-0 justify-center sm:justify-start">
              {agent.avatarUrl ? (
                <img
                  src={agent.avatarUrl}
                  alt={agent.fullName}
                  className="h-24 w-24 sm:h-28 sm:w-28 rounded-full object-cover ring-4 ring-[#FEE2E2] border border-[#E5E5E5]"
                />
              ) : (
                <div className="flex h-24 w-24 sm:h-28 sm:w-28 items-center justify-center rounded-full bg-[#111111] text-2xl font-extrabold text-white ring-4 ring-[#FEE2E2]">
                  {agent.fullName.slice(0, 2).toUpperCase()}
                </div>
              )}
            </div>

            <div className="flex-1 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl font-extrabold tracking-tight text-[#101010]">{agent.fullName}</h1>
                  <Badge tone={statusBadgeTone(agent.verificationStatus)}>
                    <BadgeCheck className="mr-1 h-3.5 w-3.5" />
                    {formatEnumLabel(agent.verificationStatus)}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {conversationId ? (
                    <Link
                      href={`/workspace/messages?conversationId=${conversationId}`}
                      className={buttonVariants({ size: 'sm', variant: 'primary' })}
                    >
                      <MessageSquare className="mr-1.5 h-3.5 w-3.5" /> Message
                    </Link>
                  ) : (
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={messageMutation.isPending}
                      onClick={() => messageMutation.mutate()}
                    >
                      <MessageSquare className="mr-1.5 h-3.5 w-3.5" /> Message
                    </Button>
                  )}
                </div>
              </div>

              <div className="space-y-2 border-t border-[#F1F1F1] pt-3">
                <p className="text-xs font-semibold text-[#262626] flex flex-wrap items-center gap-2">
                  <span>{agent.agencyName || 'Independent Agent'}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-[#525252]">
                    <MapPin className="h-3.5 w-3.5 text-[#DC2626]" />
                    {agent.primaryCityName || 'Multi-City'}
                  </span>
                  <span>·</span>
                  <span className="text-[#525252]">{agent.experienceYears}+ yrs experience</span>
                </p>
                {agent.bio ? <p className="text-xs leading-relaxed text-[#525252]">{agent.bio}</p> : null}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {agent.hasVerifiedRera ? <Badge tone="success">RERA Verified</Badge> : null}
                  {agent.hasLicense ? <Badge tone="neutral">Licensed Advisor</Badge> : null}
                  {agent.specialisations.map((sp) => (
                    <Badge key={sp} tone="neutral">
                      {sp}
                    </Badge>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[#BBF7D0] bg-[#ECFDF5] px-4 py-2.5 text-xs text-[#14532D]">
                <span className="font-bold">Direct Contact:</span>
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5" /> {agent.email}
                </span>
                {agent.phone ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5" /> {agent.phone}
                  </span>
                ) : null}
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] p-3.5 text-xs text-[#525252]">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                <p>
                  Individual inventories and buyer requirements are kept private and are not shared between agents.
                  The platform&apos;s internal matching engine automatically pairs compatible mandates and notifies both
                  agents in Messages.
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
