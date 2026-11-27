'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, ClipboardCheck, FileSearch, GitCompare, Handshake, ShieldAlert, SlidersHorizontal } from 'lucide-react';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@aod/ui';
import { adminApi } from '@/lib/store';

interface B2BReportsSummary {
  agentsTotal: number;
  reraVerifiedCount: number;
  pendingEnquiriesCount: number;
  verifiedEnquiriesCount: number;
  pendingRequirementsCount: number;
  verifiedRequirementsCount: number;
  matchesTotal: number;
  dealsByStage: Array<{ stage: string; count: number }>;
  pendingAdvancePayments: number;
  pendingSettlements: number;
  openComplaints: number;
}

export default function AdminOverviewPage() {
  const { data: reports } = useQuery({
    queryKey: ['admin-b2b-reports'],
    queryFn: async () => (await adminApi.get<B2BReportsSummary>('/deals/admin/reports')).data,
  });

  const { data: pendingProps } = useQuery({
    queryKey: ['admin-pending-listings-count'],
    queryFn: async () => (await adminApi.get<Array<unknown>>('/properties/admin/pending')).data,
  });

  const totalDeals = (reports?.dealsByStage || []).reduce((acc, s) => acc + s.count, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#101010]">Phase 1: Agent-to-Agent Operations &amp; Reporting</h1>
        <p className="mt-1 text-sm text-[#525252]">
          Central supervision over agent onboarding, statutory RERA verification, B2B mandate verification, tolerance matching, Deal Rooms, settlements, and complaints.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: 'Agents Onboarded',
            value: reports?.agentsTotal ?? 0,
            hint: `${reports?.reraVerifiedCount ?? 0} RERA legally verified`,
            icon: <BadgeCheck className="h-4 w-4 text-[#14532D]" aria-hidden="true" />,
          },
          {
            label: 'Pending Intake QC',
            value: (reports?.pendingEnquiriesCount ?? 0) + (reports?.pendingRequirementsCount ?? 0),
            hint: `${reports?.pendingEnquiriesCount ?? 0} Enquiries • ${reports?.pendingRequirementsCount ?? 0} Buyer Reqs`,
            icon: <ClipboardCheck className="h-4 w-4 text-[#D97706]" aria-hidden="true" />,
          },
          {
            label: 'Matches & Deal Rooms',
            value: `${reports?.matchesTotal ?? 0} / ${totalDeals}`,
            hint: `${reports?.pendingAdvancePayments ?? 0} advance • ${reports?.pendingSettlements ?? 0} settlements pending`,
            icon: <Handshake className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />,
          },
          {
            label: 'Complaints & Listings QC',
            value: (reports?.openComplaints ?? 0) + (pendingProps?.length ?? 0),
            hint: `${reports?.openComplaints ?? 0} open agent disputes`,
            icon: <ShieldAlert className="h-4 w-4 text-[#991B1B]" aria-hidden="true" />,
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

      {/* Deal Stage Funnel Breakdown */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Collaborative Deal Pipeline by Stage ({totalDeals} Total Deals)</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {(reports?.dealsByStage || []).length === 0 ? (
            <p className="text-xs text-[#525252]">No Deal Rooms opened yet.</p>
          ) : (
            reports?.dealsByStage.map((item) => (
              <div key={item.stage} className="rounded-xl border border-[#E5E5E5] bg-[#F7F7F8] px-3.5 py-2 text-xs flex items-center gap-2">
                <span className="font-bold text-[#101010]">{item.stage.replace(/_/g, ' ')}</span>
                <Badge tone={item.stage === 'DEAL_CLOSED' ? 'success' : item.stage === 'DEAL_FAILED' ? 'red' : 'dark'}>
                  {item.count}
                </Badge>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Operational Verification Queues */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {[
          {
            href: '/agents',
            title: 'Agents, RERA & Mentorship',
            desc: 'Review RERA certificates, approve Senior Mentors, verify 5-deal mentorship milestones cleanly.',
            icon: <BadgeCheck className="h-4 w-4 text-[#991B1B]" />,
          },
          {
            href: '/enquiries-review',
            title: 'Property Enquiries QC',
            desc: `${reports?.pendingEnquiriesCount ?? 0} pending checklist & seller mandate verification before matching.`,
            icon: <ClipboardCheck className="h-4 w-4 text-[#991B1B]" />,
          },
          {
            href: '/requirements-review',
            title: 'Buyer Requirements QC',
            desc: `${reports?.pendingRequirementsCount ?? 0} pending buyer genuinity & mandate sign-off.`,
            icon: <FileSearch className="h-4 w-4 text-[#991B1B]" />,
          },
          {
            href: '/matching',
            title: 'Matching Config (10%–20%)',
            desc: 'Tune budget variance tolerance, advisory split notes, and run match discovery cycles.',
            icon: <SlidersHorizontal className="h-4 w-4 text-[#991B1B]" />,
          },
          {
            href: '/deals',
            title: 'Deals, Payments & Settlement',
            desc: 'Verify advance tokens, audit registration delays, authenticate bank proofs, settle agreed splits.',
            icon: <GitCompare className="h-4 w-4 text-[#991B1B]" />,
          },
          {
            href: '/support',
            title: 'Inter-Agent Complaints',
            desc: `${reports?.openComplaints ?? 0} active conduct reports requiring adjudication & ranking impact review.`,
            icon: <ShieldAlert className="h-4 w-4 text-[#991B1B]" />,
          },
        ].map((q) => (
          <Link key={q.href} href={q.href} className="block group">
            <Card className="h-full hover:border-[#991B1B]/50 transition-colors">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-extrabold flex items-center gap-2 group-hover:text-[#991B1B]">
                  {q.icon}
                  {q.title}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-[#525252]">{q.desc}</CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
