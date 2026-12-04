'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, EyeOff, Handshake, Scale } from 'lucide-react';
import { formatCurrencyAmount } from '@aod/design-system';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@aod/ui';
import { businessApi } from '@/lib/business-store';

interface DealListItem {
  id: string;
  dealCode: string;
  stage: string;
  agreedPrice: number | null;
  currency: string;
  viewerRole: string;
  propertyTitle: string;
  propertyCode: string;
  requirementCode: string;
  cityName: string;
  propertyAgent: { id: string; fullName: string };
  requirementAgent: { id: string; fullName: string };
  commissionSplitStatus: string;
  propertyAgentSharePct: number | null;
  requirementAgentSharePct: number | null;
  settlementStatus: string;
  sellerPartyPrivate: { sellerName: string } | null;
  buyerPartyPrivate: { buyerName: string } | null;
  updatedAt: string;
}

export default function AgentDealsListPage() {
  const { data: deals = [], isLoading } = useQuery({
    queryKey: ['b2b-deals-mine'],
    queryFn: async () => (await businessApi.get<DealListItem[]>('/workspace/deals/mine')).data,
  });

  const stageTone = (stage: string): 'success' | 'red' | 'warning' | 'info' => {
    if (stage === 'DEAL_CLOSED') return 'success';
    if (stage === 'DEAL_FAILED') return 'red';
    if (
      [
        'ADVANCE_PENDING',
        'ADVANCE_VERIFIED',
        'REGISTRATION_SCHEDULED',
        'REGISTRATION_DELAYED',
        'REGISTERED',
        'COMMISSION_PENDING',
        'COMMISSION_VERIFIED',
        'SETTLEMENT_PENDING',
      ].includes(stage)
    ) {
      return 'warning';
    }
    return 'info';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#101010] flex items-center gap-2">
            <Handshake className="h-6 w-6 text-[#DC2626]" aria-hidden="true" /> Collaborative Deal Rooms
          </h1>
          <p className="mt-1 text-sm text-[#525252]">
            Manage negotiations, deal-specific commission splits, advance payments, registration milestones, and settlements.
          </p>
        </div>
        <Link href="/workspace/matches" className="text-xs font-bold text-[#991B1B] underline">
          Explore Agent Matches →
        </Link>
      </div>

      {isLoading ? (
        <Card>
          <CardContent className="p-6 text-sm text-[#525252]">Loading your Deal Rooms...</CardContent>
        </Card>
      ) : deals.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center space-y-2">
            <p className="text-sm font-bold text-[#101010]">No active Deal Rooms yet.</p>
            <p className="text-xs text-[#525252]">Accept a compatible collaboration match to initialize a Deal Room.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {deals.map((d) => (
            <Card key={d.id} className="hover:border-[#991B1B]/40 transition-colors">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={stageTone(d.stage)}>{d.stage.replace(/_/g, ' ')}</Badge>
                    <Badge tone="dark">{d.viewerRole.replace(/_/g, ' ')}</Badge>
                  </div>
                  <span className="text-xs font-mono font-bold text-[#525252]">{d.dealCode}</span>
                </div>
                <CardTitle className="text-base pt-1">
                  {d.propertyTitle} ({d.propertyCode} ↔ {d.requirementCode})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <p className="text-[#525252]">
                  {d.cityName} • Property Agent: <strong className="text-[#101010]">{d.propertyAgent.fullName}</strong> • Requirement Agent:{' '}
                  <strong className="text-[#101010]">{d.requirementAgent.fullName}</strong>
                </p>

                <div className="flex flex-wrap gap-3 items-center">
                  <span className="inline-flex items-center gap-1 font-bold text-[#101010]">
                    <Scale className="h-3.5 w-3.5 text-[#991B1B]" aria-hidden="true" />
                    Split:{' '}
                    {d.propertyAgentSharePct != null
                      ? `${d.propertyAgentSharePct}% / ${d.requirementAgentSharePct}% (${d.commissionSplitStatus})`
                      : 'Negotiating inside room'}
                  </span>
                  {d.agreedPrice != null && (
                    <Badge tone="neutral">Agreed: {formatCurrencyAmount(d.agreedPrice, d.currency)}</Badge>
                  )}
                </div>

                <div className="flex items-center justify-between border-t border-[#E5E5E5] pt-3">
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#78350F]">
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> Counterparty client PII masked
                  </span>
                  <Link
                    href={`/workspace/deals/${d.id}`}
                    className="inline-flex items-center gap-1 rounded-md bg-[#101010] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#991B1B]"
                  >
                    Open Deal Room <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
