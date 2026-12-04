'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  BadgeCheck,
  Building2,
  FileSearch,
  Grid3X3,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { formatCurrencyAmount } from '@aod/design-system';
import { Badge, Card, CardContent, EmptyState, Skeleton, buttonVariants } from '@aod/ui';
import { formatEnumLabel, statusBadgeTone } from '@/components/core/status-helpers';
import { businessApi, useBusinessStore } from '@/lib/business-store';

export default function PartnerAgentProfilePage() {
  const { userId: partnerUserId } = useParams<{ userId: string }>();
  const { user, accessToken } = useBusinessStore();
  const [activeTab, setActiveTab] = React.useState<'INVENTORY' | 'REQUIREMENTS'>('INVENTORY');

  const profileQuery = useQuery({
    queryKey: ['core-partner-profile', partnerUserId],
    enabled: Boolean(user && accessToken && partnerUserId),
    queryFn: async () => (await businessApi.core.agents.getPartnerProfile(partnerUserId)).data,
  });

  if (profileQuery.isLoading) {
    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <Skeleton className="h-52 w-full rounded-2xl" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Skeleton className="h-64 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  if (profileQuery.error || !profileQuery.data) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Link href="/workspace/directory" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#DC2626] hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Partner Directory
        </Link>
        <EmptyState
          icon={<ShieldCheck className="h-8 w-8 text-[#991B1B]" />}
          title="Partner Profile Unavailable"
          description={
            profileQuery.error instanceof Error
              ? profileQuery.error.message
              : 'Connect with this agent and wait for acceptance to view their full profile.'
          }
        />
      </div>
    );
  }

  const { agent, inventories, requirements, conversationId } = profileQuery.data;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link
        href="/workspace/directory"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#DC2626] hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Partner Directory
      </Link>

      {/* Instagram-style Profile Header */}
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
                  <Badge tone="success">Connected</Badge>
                  <Link
                    href={conversationId ? `/workspace/messages?conversationId=${conversationId}` : '/workspace/messages'}
                    className={buttonVariants({ size: 'sm', variant: 'primary' })}
                  >
                    <MessageSquare className="mr-1.5 h-3.5 w-3.5" /> Message
                  </Link>
                </div>
              </div>

              {/* Instagram-style Stats Row */}
              <div className="flex flex-wrap items-center gap-6 border-y border-[#F1F1F1] py-3 text-sm">
                <div>
                  <span className="font-extrabold text-[#101010] tabular-nums">{inventories.length}</span>{' '}
                  <span className="text-[#525252]">sell mandates</span>
                </div>
                <div>
                  <span className="font-extrabold text-[#101010] tabular-nums">{requirements.length}</span>{' '}
                  <span className="text-[#525252]">buyer briefs</span>
                </div>
                <div>
                  <span className="font-extrabold text-[#101010] tabular-nums">{agent.experienceYears}+</span>{' '}
                  <span className="text-[#525252]">yrs experience</span>
                </div>
              </div>

              {/* Bio & Badges */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#262626] flex flex-wrap items-center gap-2">
                  <span>{agent.agencyName || 'Independent Agent'}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-[#525252]">
                    <MapPin className="h-3.5 w-3.5 text-[#DC2626]" />
                    {agent.primaryCityName || 'Multi-City'}
                  </span>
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

              {/* Unlocked Contact Strip */}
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
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Instagram-style Tabbed Feed */}
      <div className="space-y-4">
        <div className="flex items-center justify-center gap-8 border-b border-[#E5E5E5]">
          <button
            type="button"
            onClick={() => setActiveTab('INVENTORY')}
            className={`inline-flex items-center gap-2 border-b-2 px-2 py-3 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer ${
              activeTab === 'INVENTORY'
                ? 'border-[#101010] text-[#101010]'
                : 'border-transparent text-[#737373] hover:text-[#101010]'
            }`}
          >
            <Grid3X3 className="h-3.5 w-3.5" />
            Sell Inventory ({inventories.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('REQUIREMENTS')}
            className={`inline-flex items-center gap-2 border-b-2 px-2 py-3 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer ${
              activeTab === 'REQUIREMENTS'
                ? 'border-[#101010] text-[#101010]'
                : 'border-transparent text-[#737373] hover:text-[#101010]'
            }`}
          >
            <FileSearch className="h-3.5 w-3.5" />
            Buyer Requirements ({requirements.length})
          </button>
        </div>

        {activeTab === 'INVENTORY' ? (
          inventories.length === 0 ? (
            <EmptyState
              icon={<Building2 className="h-7 w-7 text-[#737373]" />}
              title="No Open Sell Mandates"
              description="This partner agent has not published any open sell inventory yet."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {inventories.map((item) => (
                <Card key={item.id} className="overflow-hidden border-[#E5E5E5] hover:border-[#101010] transition-colors">
                  <div className="relative aspect-[4/3] w-full bg-[#F5F5F5]">
                    {item.media[0]?.url ? (
                      <img
                        src={item.media[0].url}
                        alt={item.media[0].caption || item.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center text-[#737373]">
                        <Building2 className="h-8 w-8" />
                        <span className="mt-1 text-[11px] font-medium">Mandate Listing</span>
                      </div>
                    )}
                    <span className="absolute bottom-2.5 left-2.5 rounded-lg bg-[#111111]/85 px-2.5 py-1 text-xs font-bold text-white backdrop-blur-xs">
                      {formatCurrencyAmount(item.askingPrice, item.currency)}
                    </span>
                  </div>
                  <CardContent className="p-4 space-y-2">
                    <h2 className="line-clamp-1 text-sm font-bold text-[#101010]">{item.title}</h2>
                    <p className="text-[11px] text-[#525252]">
                      {item.approxAreaLabel} · {formatEnumLabel(item.propertyType)}
                      {item.bedrooms != null ? ` · ${item.bedrooms} BHK` : ''}
                    </p>
                    <p className="line-clamp-2 text-xs text-[#616161]">{item.summary}</p>
                    <div className="pt-1">
                      <Link
                        href={
                          item.collaborationId
                            ? `/workspace/collaborations/${item.collaborationId}`
                            : '/workspace/matches?tab=collaborations'
                        }
                        className={buttonVariants({
                          size: 'sm',
                          variant: item.collaborationId ? 'primary' : 'outline',
                          className: 'w-full',
                        })}
                      >
                        {item.collaborationId ? 'Open Collaboration & Full Details' : 'Match & Request Full Details'}
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )
        ) : requirements.length === 0 ? (
          <EmptyState
            icon={<FileSearch className="h-7 w-7 text-[#737373]" />}
            title="No Open Buyer Requirements"
            description="This partner agent has not posted any open buyer briefs yet."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {requirements.map((req) => (
              <Card key={req.id} className="border-[#E5E5E5]">
                <CardContent className="p-5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-sm font-bold text-[#101010]">{req.title}</h2>
                    <Badge tone="neutral">{formatEnumLabel(req.propertyType)}</Badge>
                  </div>
                  <p className="text-xs font-semibold text-[#DC2626]">
                    {formatCurrencyAmount(req.budgetMin, req.currency)} – {formatCurrencyAmount(req.budgetMax, req.currency)}
                  </p>
                  <p className="text-xs text-[#525252]">
                    {req.city?.name || 'City'}
                    {req.preferredLocalityNames.length > 0 ? ` · ${req.preferredLocalityNames.join(', ')}` : ''}
                  </p>
                  <p className="text-xs text-[#616161]">{req.summary}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
