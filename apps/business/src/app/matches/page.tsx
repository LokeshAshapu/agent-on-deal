'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  EyeOff,
  GitCompare,
  Handshake,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { formatCurrencyAmount } from '@aod/design-system';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  ScoreMeterBar,
  VarianceDiffList,
} from '@aod/ui';
import { businessApi, useBusinessStore } from '@/lib/store';

interface MatchPartyInfo {
  id: string;
  fullName: string;
  agentOnboardingProfile?: {
    rankingTier: string;
    rankingScore: number;
    track: string;
    reraVerificationStatus: string;
    legalEligible: boolean;
  } | null;
}

interface AgentMatchItem {
  id: string;
  status: string;
  compatibilityScore: number;
  priceVariancePct: number;
  toleranceAppliedPct: number;
  matchingReasons: string[];
  differences: string[];
  requestedByUserId?: string | null;
  rejectionReason?: string | null;
  viewerRole: 'PROPERTY_AGENT' | 'REQUIREMENT_AGENT';
  propertySummary: {
    enquiryId: string;
    referenceCode: string;
    title: string;
    purpose: string;
    propertyType: string;
    price: number;
    currency: string;
    cityName: string;
    localityName: string;
    builtUpAreaSqFt: number | null;
    bedrooms: number | null;
    verificationStatus: string;
    availability: string;
    sellerPartyPrivate: { sellerName: string; sellerPhone: string } | null;
  };
  requirementSummary: {
    requirementId: string;
    referenceCode: string;
    purpose: string;
    preferredPropertyTypes: string[];
    budgetMin: number;
    budgetMax: number;
    currency: string;
    cityName: string;
    requirementsSummary: string;
    urgencyLevel: string;
    verificationStatus: string;
    availability: string;
    buyerPartyPrivate: { buyerName: string; buyerPhone: string } | null;
  };
  propertyAgent: MatchPartyInfo;
  requirementAgent: MatchPartyInfo;
  deal?: { id: string; dealCode: string; stage: string } | null;
}

interface MatchingConfig {
  priceTolerancePct: number;
  areaTolerancePct: number;
  minCompatibilityScore: number;
  suggestedPropertyAgentPct: number | null;
  suggestedRequirementAgentPct: number | null;
  splitGuidanceNotes?: string | null;
}

export default function AgentMatchesPage() {
  const router = useRouter();
  const user = useBusinessStore((s) => s.user);
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = React.useState<string>('ALL');
  const [rejectDrafts, setRejectDrafts] = React.useState<Record<string, string>>({});
  const [feedback, setFeedback] = React.useState<{ ok?: string; err?: string }>({});

  const { data: config } = useQuery({
    queryKey: ['b2b-matching-config'],
    queryFn: async () => (await businessApi.get<MatchingConfig>('/matching/config')).data,
  });

  const { data: matches = [], isLoading } = useQuery({
    queryKey: ['b2b-matches-mine'],
    queryFn: async () => (await businessApi.get<AgentMatchItem[]>('/matching/mine')).data,
  });

  const runSweepMutation = useMutation({
    mutationFn: async () => (await businessApi.post<{ createdCount: number; updatedCount: number; priceTolerancePct: number }>('/matching/run')).data,
    onSuccess: (res) => {
      setFeedback({
        ok: `Matching cycle complete (±${res.priceTolerancePct}% tolerance): ${res.createdCount} new matches, ${res.updatedCount} refreshed.`,
      });
      queryClient.invalidateQueries({ queryKey: ['b2b-matches-mine'] });
    },
    onError: (err: Error) => setFeedback({ err: err.message }),
  });

  const respondMutation = useMutation({
    mutationFn: async (vars: {
      matchId: string;
      action: 'REQUEST_COLLABORATION' | 'ACCEPT' | 'REJECT';
      rejectionReason?: string;
    }) =>
      (
        await businessApi.post<{
          match: { id: string; status: string };
          deal: { id: string; dealCode: string } | null;
        }>(`/matching/${vars.matchId}/respond`, {
          action: vars.action,
          ...(vars.rejectionReason ? { rejectionReason: vars.rejectionReason } : {}),
        })
      ).data,
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['b2b-matches-mine'] });
      queryClient.invalidateQueries({ queryKey: ['b2b-deals-mine'] });
      if (res.deal) {
        setFeedback({ ok: `Deal Room ${res.deal.dealCode} launched! Opening collaboration workspace...` });
        router.push(`/deals/${res.deal.id}`);
      } else {
        setFeedback({ ok: `Match updated to ${res.match.status}. Counterparty notified.` });
      }
    },
    onError: (err: Error) => setFeedback({ err: err.message }),
  });

  const filtered = matches.filter((m) => statusFilter === 'ALL' || m.status === statusFilter);

  const badgeToneForMatch = (status: string): 'info' | 'warning' | 'success' | 'red' | 'dark' => {
    if (status === 'ACCEPTED') return 'success';
    if (status === 'COLLABORATION_REQUESTED') return 'warning';
    if (status === 'REJECTED' || status === 'EXPIRED') return 'red';
    return 'info';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#101010] flex items-center gap-2">
            <GitCompare className="h-6 w-6 text-[#DC2626]" aria-hidden="true" /> Agent-to-Agent Match Explorer
          </h1>
          <p className="mt-1 text-sm text-[#525252]">
            System pairs verified property enquiries with compatible buyer requirements using admin-configured price tolerance (±
            {config?.priceTolerancePct ?? 15}%).
          </p>
        </div>

        <Button
          variant="primary"
          onClick={() => runSweepMutation.mutate()}
          loading={runSweepMutation.isPending}
          className="inline-flex items-center gap-2"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" /> Run Match Discovery
        </Button>
      </div>

      {/* Counterparty Privacy Guarantee */}
      <div className="rounded-xl border border-[#E5E5E5] bg-white p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 text-[#101010] font-semibold">
          <EyeOff className="h-4 w-4 text-[#991B1B] shrink-0" aria-hidden="true" />
          <span>
            Strict PII Masking Active: Seller and buyer direct phone/names remain private to their originating agent. Counterparties inspect compatibility parameters before opening a Deal Room.
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {['ALL', 'SUGGESTED', 'COLLABORATION_REQUESTED', 'ACCEPTED', 'REJECTED'].map((st) => (
            <Button
              key={st}
              size="sm"
              variant={statusFilter === st ? 'primary' : 'outline'}
              onClick={() => setStatusFilter(st)}
            >
              {st.replace(/_/g, ' ')}
            </Button>
          ))}
        </div>
      </div>

      {feedback.ok && (
        <div role="status" className="rounded-lg border border-[#BBF7D0] bg-[#DCFCE7] px-4 py-3 text-xs font-bold text-[#14532D]">
          {feedback.ok}
        </div>
      )}
      {feedback.err && (
        <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-bold text-[#991B1B]">
          {feedback.err}
        </div>
      )}

      {isLoading ? (
        <Card>
          <CardContent className="p-6 text-sm text-[#525252]">Loading your Agent-to-Agent compatibility matches...</CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center space-y-3">
            <p className="text-sm font-bold text-[#101010]">No matches found in this status filter yet.</p>
            <p className="text-xs text-[#525252]">
              Ensure you have Super Admin-verified Property Enquiries or Buyer Requirements open for matching, or trigger Run Match Discovery above.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {filtered.map((match) => {
            const isRequester = match.requestedByUserId === user?.id;
            const counterparty = match.viewerRole === 'PROPERTY_AGENT' ? match.requirementAgent : match.propertyAgent;
            const counterpartyRoleLabel =
              match.viewerRole === 'PROPERTY_AGENT' ? 'Requirement Agent' : 'Property Agent';

            return (
              <Card key={match.id} className="overflow-hidden">
                <CardHeader className="border-b border-[#E5E5E5] bg-[#F7F7F8]/80 pb-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={badgeToneForMatch(match.status)}>{match.status.replace(/_/g, ' ')}</Badge>
                        <Badge tone="dark">You are {match.viewerRole === 'PROPERTY_AGENT' ? 'Property Agent' : 'Requirement Agent'}</Badge>
                        <Badge tone="neutral">Tolerance Applied: ±{match.toleranceAppliedPct}%</Badge>
                      </div>
                      <CardTitle className="text-base font-extrabold text-[#101010]">
                        {match.propertySummary.title} ({match.propertySummary.referenceCode}) ↔ Buyer Req {match.requirementSummary.referenceCode}
                      </CardTitle>
                    </div>

                    <div className="min-w-[190px]">
                      <ScoreMeterBar label={`Compatibility (${match.compatibilityScore}%)`} score={match.compatibilityScore} />
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="p-5 space-y-4">
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 text-xs">
                    {/* Property Side */}
                    <div className="rounded-xl border border-[#E5E5E5] p-3.5 space-y-1.5 bg-white">
                      <p className="font-bold uppercase tracking-wider text-[10px] text-[#525252]">Property Mandate</p>
                      <p className="text-sm font-extrabold text-[#101010]">
                        {formatCurrencyAmount(match.propertySummary.price, match.propertySummary.currency)}
                      </p>
                      <p className="text-[#525252]">
                        {match.propertySummary.purpose} • {match.propertySummary.propertyType} • {match.propertySummary.localityName},{' '}
                        {match.propertySummary.cityName}
                      </p>
                      {match.propertySummary.builtUpAreaSqFt && (
                        <p className="text-[#525252]">{match.propertySummary.builtUpAreaSqFt} sq.ft • {match.propertySummary.bedrooms ?? '-'} BHK</p>
                      )}
                      {match.propertySummary.sellerPartyPrivate ? (
                        <p className="pt-1 font-semibold text-[#14532D]">
                          Your Seller: {match.propertySummary.sellerPartyPrivate.sellerName} ({match.propertySummary.sellerPartyPrivate.sellerPhone})
                        </p>
                      ) : (
                        <p className="pt-1 font-semibold text-[#78350F] flex items-center gap-1">
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> Seller direct contact masked from counterparty
                        </p>
                      )}
                    </div>

                    {/* Buyer Requirement Side */}
                    <div className="rounded-xl border border-[#E5E5E5] p-3.5 space-y-1.5 bg-white">
                      <p className="font-bold uppercase tracking-wider text-[10px] text-[#525252]">Buyer / Tenant Target</p>
                      <p className="text-sm font-extrabold text-[#101010]">
                        {formatCurrencyAmount(match.requirementSummary.budgetMin, match.requirementSummary.currency)} –{' '}
                        {formatCurrencyAmount(match.requirementSummary.budgetMax, match.requirementSummary.currency)}
                      </p>
                      <p className="text-[#525252]">
                        {match.requirementSummary.purpose} • Urgency: {match.requirementSummary.urgencyLevel} • {match.requirementSummary.cityName}
                      </p>
                      <p className="text-[#525252] line-clamp-2">{match.requirementSummary.requirementsSummary}</p>
                      {match.requirementSummary.buyerPartyPrivate ? (
                        <p className="pt-1 font-semibold text-[#14532D]">
                          Your Client: {match.requirementSummary.buyerPartyPrivate.buyerName} ({match.requirementSummary.buyerPartyPrivate.buyerPhone})
                        </p>
                      ) : (
                        <p className="pt-1 font-semibold text-[#78350F] flex items-center gap-1">
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> Buyer direct contact masked from counterparty
                        </p>
                      )}
                    </div>

                    {/* Counterparty Agent Profile */}
                    <div className="rounded-xl border border-[#E5E5E5] bg-[#F7F7F8] p-3.5 space-y-1.5">
                      <p className="font-bold uppercase tracking-wider text-[10px] text-[#525252]">Counterparty ({counterpartyRoleLabel})</p>
                      <p className="text-sm font-extrabold text-[#101010]">{counterparty.fullName}</p>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge tone="dark">{counterparty.agentOnboardingProfile?.rankingTier || 'BRONZE'} Tier</Badge>
                        <Badge tone={counterparty.agentOnboardingProfile?.legalEligible ? 'success' : 'warning'}>
                          RERA: {counterparty.agentOnboardingProfile?.reraVerificationStatus || 'PENDING'}
                        </Badge>
                      </div>
                      <p className="text-[#525252] pt-1">
                        Price Variance: <span className="font-bold text-[#101010]">{match.priceVariancePct}%</span>
                      </p>
                    </div>
                  </div>

                  <VarianceDiffList matchingReasons={match.matchingReasons} differences={match.differences} />

                  {/* Action Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E5E5] pt-4">
                    {match.status === 'ACCEPTED' && match.deal ? (
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#14532D]">
                          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                          Deal Room Active ({match.deal.dealCode} • {match.deal.stage})
                        </span>
                        <Link
                          href={`/deals/${match.deal.id}`}
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#991B1B] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#7F1D1D]"
                        >
                          <Handshake className="h-4 w-4" aria-hidden="true" /> Enter Deal Room
                        </Link>
                      </div>
                    ) : match.status === 'SUGGESTED' ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="primary"
                          size="sm"
                          loading={respondMutation.isPending}
                          onClick={() => respondMutation.mutate({ matchId: match.id, action: 'REQUEST_COLLABORATION' })}
                        >
                          <Handshake className="h-3.5 w-3.5" aria-hidden="true" /> Request Collaboration
                        </Button>
                        <div className="flex items-center gap-1.5">
                          <Input
                            placeholder="Optional rejection reason"
                            value={rejectDrafts[match.id] || ''}
                            onChange={(e) => setRejectDrafts((p) => ({ ...p, [match.id]: e.target.value }))}
                            className="h-8 text-xs max-w-[210px]"
                          />
                          <Button
                            variant="outline"
                            size="sm"
                            loading={respondMutation.isPending}
                            onClick={() =>
                              respondMutation.mutate({
                                matchId: match.id,
                                action: 'REJECT',
                                rejectionReason: rejectDrafts[match.id] || 'Requirement mismatch',
                              })
                            }
                          >
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Decline
                          </Button>
                        </div>
                      </div>
                    ) : match.status === 'COLLABORATION_REQUESTED' ? (
                      isRequester ? (
                        <p className="text-xs font-semibold text-[#78350F]">
                          Collaboration request sent. Waiting for counterparty agent acceptance to unlock Deal Room.
                        </p>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="primary"
                            size="sm"
                            loading={respondMutation.isPending}
                            onClick={() => respondMutation.mutate({ matchId: match.id, action: 'ACCEPT' })}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Accept Collaboration &amp; Open Deal Room
                          </Button>
                          <Input
                            placeholder="Rejection reason (if declining)"
                            value={rejectDrafts[match.id] || ''}
                            onChange={(e) => setRejectDrafts((p) => ({ ...p, [match.id]: e.target.value }))}
                            className="h-8 text-xs max-w-[210px]"
                          />
                          <Button
                            variant="outline"
                            size="sm"
                            loading={respondMutation.isPending}
                            onClick={() =>
                              respondMutation.mutate({
                                matchId: match.id,
                                action: 'REJECT',
                                rejectionReason: rejectDrafts[match.id] || 'Client timeline unavailable',
                              })
                            }
                          >
                            Decline
                          </Button>
                        </div>
                      )
                    ) : (
                      <p className="text-xs text-[#525252]">
                        Match {match.status.toLowerCase()} {match.rejectionReason ? `— Reason: ${match.rejectionReason}` : ''}
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
