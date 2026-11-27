'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  FileSearch,
  GitCompare,
  GraduationCap,
  Handshake,
  ShieldAlert,
} from 'lucide-react';
import type { AgentEligibilitySnapshot } from '@aod/types';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@aod/ui';
import { businessApi, useBusinessStore } from '@/lib/store';

export default function BusinessCommandCenterPage() {
  const user = useBusinessStore((s) => s.user);

  const { data: onboarding } = useQuery({
    queryKey: ['b2b-overview-onboarding'],
    queryFn: async () => (await businessApi.get<{ profile: AgentEligibilitySnapshot }>('/agent-onboarding/me')).data,
  });

  const { data: enquiries = [] } = useQuery({
    queryKey: ['b2b-overview-enquiries'],
    queryFn: async () =>
      (await businessApi.get<Array<{ id: string; verificationStatus: string }>>('/b2b-intake/property-enquiries/mine')).data,
  });

  const { data: requirements = [] } = useQuery({
    queryKey: ['b2b-overview-requirements'],
    queryFn: async () => (await businessApi.get<Array<{ id: string; verificationStatus: string }>>('/b2b-intake/requirements/mine')).data,
  });

  const { data: matches = [] } = useQuery({
    queryKey: ['b2b-overview-matches'],
    queryFn: async () => (await businessApi.get<Array<{ id: string; status: string }>>('/matching/mine')).data,
  });

  const { data: deals = [] } = useQuery({
    queryKey: ['b2b-overview-deals'],
    queryFn: async () => (await businessApi.get<Array<{ id: string; dealCode: string; stage: string; propertyTitle: string }>>('/deals/mine')).data,
  });

  const profile = onboarding?.profile;
  const activeDealsCount = deals.filter((d) => !['DEAL_CLOSED', 'DEAL_FAILED'].includes(d.stage)).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#101010]">
            Welcome back, {user?.fullName || 'Collaborating Agent'}
          </h1>
          <p className="mt-1 text-sm text-[#525252]">
            Phase 1 Agent-to-Agent Workspace: complete qualification, submit verified mandates &amp; requirements, collaborate in Deal Rooms, and settle negotiated commissions.
          </p>
        </div>

        {profile && (
          <div className="flex flex-wrap gap-2">
            <Badge tone="dark">
              <Award className="h-3 w-3 mr-1 inline" aria-hidden="true" /> {profile.rankingTier} ({profile.rankingScore}/100)
            </Badge>
            <Badge tone={profile.independentWorkEligible ? 'success' : 'warning'}>
              {profile.independentWorkEligible ? 'Independent Access Unlocked' : 'Mentorship Supervision Mode'}
            </Badge>
          </div>
        )}
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: 'Property Enquiries',
            value: enquiries.length,
            hint: `${enquiries.filter((e) => e.verificationStatus === 'VERIFIED').length} verified for matching`,
            icon: <ClipboardCheck className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />,
          },
          {
            label: 'Buyer Requirements',
            value: requirements.length,
            hint: `${requirements.filter((r) => r.verificationStatus === 'VERIFIED').length} open in matching pool`,
            icon: <FileSearch className="h-4 w-4 text-[#16A34A]" aria-hidden="true" />,
          },
          {
            label: 'Agent Matches',
            value: matches.length,
            hint: `${matches.filter((m) => m.status === 'SUGGESTED').length} awaiting response`,
            icon: <GitCompare className="h-4 w-4 text-[#D97706]" aria-hidden="true" />,
          },
          {
            label: 'Deal Rooms',
            value: activeDealsCount,
            hint: `${deals.filter((d) => d.stage === 'DEAL_CLOSED').length} closed & settled`,
            icon: <Handshake className="h-4 w-4 text-[#991B1B]" aria-hidden="true" />,
          },
        ].map((kpi) => (
          <Card key={kpi.label}>
            <CardContent className="p-5 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-[#525252]">
                <span>{kpi.label}</span>
                {kpi.icon}
              </div>
              <p className="text-2xl font-extrabold text-[#101010] tabular-nums">{kpi.value}</p>
              <p className="text-[11px] text-[#525252]">{kpi.hint}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Eligibility & Action Shortcuts */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {[
          {
            href: '/onboarding',
            title: '1. Training & RERA Compliance',
            desc: `Training: ${profile?.trainingStatus || 'PENDING'} • RERA Legal Status: ${profile?.legalEligibilityStatus || 'PENDING'}`,
            icon: <GraduationCap className="h-4 w-4 text-[#991B1B]" />,
          },
          {
            href: '/enquiries',
            title: '2. Submit Property Enquiry',
            desc: 'Log seller commission mandate & asset-specific checklist documents.',
            icon: <ClipboardCheck className="h-4 w-4 text-[#991B1B]" />,
          },
          {
            href: '/requirements',
            title: '3. Submit Buyer Requirement',
            desc: 'Record buyer budget, target localities, genuinity check & mandate.',
            icon: <FileSearch className="h-4 w-4 text-[#991B1B]" />,
          },
          {
            href: '/matches',
            title: '4. Inspect Agent Matches',
            desc: 'Review tolerance variance scores & request collaboration with PII masked.',
            icon: <GitCompare className="h-4 w-4 text-[#991B1B]" />,
          },
          {
            href: '/deals',
            title: '5. Negotiate & Close Deals',
            desc: 'Agree per-deal commission split %, advance payment proofs, registration & payout.',
            icon: <Handshake className="h-4 w-4 text-[#991B1B]" />,
          },
          {
            href: '/disputes',
            title: '6. Agent Conduct Complaints',
            desc: 'Report anti-circumvention or collaboration disputes to Super Admin.',
            icon: <ShieldAlert className="h-4 w-4 text-[#991B1B]" />,
          },
        ].map((item) => (
          <Link key={item.href} href={item.href} className="block group">
            <Card className="h-full hover:border-[#991B1B]/50 transition-colors">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-extrabold flex items-center gap-2 group-hover:text-[#991B1B]">
                  {item.icon}
                  {item.title}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-[#525252]">{item.desc}</CardContent>
            </Card>
          </Link>
        ))}
      </div>

      {/* Active Deals Snapshot */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent Deal Collaborations</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5 text-xs">
          {deals.length === 0 ? (
            <p className="text-[#525252]">No active collaborations yet. Head to Agent Matches to connect with another verified agent.</p>
          ) : (
            deals.slice(0, 6).map((d) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E5E5] p-3">
                <div>
                  <p className="font-bold text-[#101010]">{d.dealCode} — {d.propertyTitle}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={d.stage === 'DEAL_CLOSED' ? 'success' : d.stage === 'DEAL_FAILED' ? 'red' : 'info'}>
                    <CheckCircle2 className="h-3 w-3 mr-1 inline" /> {d.stage}
                  </Badge>
                  <Link href={`/deals/${d.id}`} className="font-bold text-[#991B1B] underline">
                    Open Room
                  </Link>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
