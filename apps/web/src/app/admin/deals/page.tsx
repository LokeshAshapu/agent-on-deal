'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Handshake, Landmark, RefreshCw, ShieldAlert, UserCheck } from 'lucide-react';
import { formatCurrencyAmount } from '@aod/design-system';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select, Textarea } from '@aod/ui';
import { adminApi } from '@/lib/admin-store';

interface AdminDealRow {
  id: string;
  dealCode: string;
  stage: string;
  agreedPrice: number | null;
  currency: string;
  propertyEnquiry: {
    id: string;
    listing: { title: string; referenceCode: string; price: string | number; property: { city: { name: string } } };
  };
  buyerRequirement: {
    id: string;
    referenceCode: string;
    budgetMin: string | number;
    budgetMax: string | number;
    city: { name: string };
  };
  propertyAgent: { id: string; fullName: string; email: string };
  requirementAgent: { id: string; fullName: string; email: string };
  commissionSplit?: {
    status: string;
    propertyAgentSharePct: number;
    requirementAgentSharePct: number;
    platformFeePct: number;
  } | null;
  advancePayments: Array<{
    id: string;
    amount: number;
    currency: string;
    paymentMode: string;
    transactionReference: string;
    proofFileName: string;
    verificationStatus: string;
    verificationNotes?: string | null;
  }>;
  registration?: {
    status: string;
    proposedDate: string;
    actualRegistrationDate?: string | null;
    registrarOffice?: string | null;
    completionProofFileName?: string | null;
    propertyAgentPresent: boolean;
    requirementAgentPresent: boolean;
    delayReasonsJson: Array<{ reason: string; recordedAt: string }>;
  } | null;
  settlement?: {
    id: string;
    sellerCommissionAmount: number;
    sellerBankTransferRef?: string | null;
    sellerPaymentStatus: string;
    buyerCommissionAmount: number;
    buyerBankTransferRef?: string | null;
    buyerPaymentStatus: string;
    computedPropertyAgentPayout: number | null;
    computedRequirementAgentPayout: number | null;
    computedPlatformFee: number | null;
    settlementStatus: string;
    settlementNotes?: string | null;
  } | null;
  failures: Array<{
    id: string;
    failureCategory: string;
    reasonDetails: string;
    replacementRequestedFor: string;
    replacementReason?: string | null;
  }>;
}

interface AdminAgentsList {
  agents: Array<{
    id: string;
    fullName: string;
    email: string;
    agentOnboardingProfile?: { trainingStatus: string; rankingTier: string } | null;
  }>;
}

export default function AdminDealsPage() {
  const queryClient = useQueryClient();
  const [stageFilter, setStageFilter] = React.useState('ALL');
  const [notesById, setNotesById] = React.useState<Record<string, string>>({});
  const [replacementSide, setReplacementSide] = React.useState<Record<string, 'PROPERTY_AGENT' | 'REQUIREMENT_AGENT'>>({});
  const [replacementAgent, setReplacementAgent] = React.useState<Record<string, string>>({});
  const [feedback, setFeedback] = React.useState<{ ok?: string; err?: string }>({});

  const { data: deals = [], isLoading } = useQuery({
    queryKey: ['admin-deals-overview'],
    queryFn: async () => (await adminApi.get<AdminDealRow[]>('/admin/deals/admin/overview')).data,
  });

  const { data: agentsData } = useQuery({
    queryKey: ['admin-agents-for-replacement'],
    queryFn: async () => (await adminApi.get<AdminAgentsList>('/agent-onboarding/admin/agents')).data,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin-deals-overview'] });

  const reviewAdvanceMutation = useMutation({
    mutationFn: async (vars: { paymentId: string; status: 'VERIFIED' | 'REJECTED'; verificationNotes: string }) =>
      (await adminApi.patch(`/admin/deals/admin/advance-payments/${vars.paymentId}/review`, {
        status: vars.status,
        verificationNotes: vars.verificationNotes,
      })).data,
    onSuccess: () => {
      setFeedback({ ok: 'Advance payment verification decision recorded.' });
      refresh();
    },
    onError: (e: Error) => setFeedback({ err: e.message }),
  });

  const verifySettlementMutation = useMutation({
    mutationFn: async (vars: {
      dealId: string;
      verifySellerPayment: boolean;
      verifyBuyerPayment: boolean;
      finalizeSettlement: boolean;
      settlementNotes: string;
    }) =>
      (
        await adminApi.patch(`/admin/deals/admin/${vars.dealId}/settlement/verify`, {
          verifySellerPayment: vars.verifySellerPayment,
          verifyBuyerPayment: vars.verifyBuyerPayment,
          finalizeSettlement: vars.finalizeSettlement,
          settlementNotes: vars.settlementNotes,
        })
      ).data,
    onSuccess: () => {
      setFeedback({ ok: 'Commission payment verification & payout settlement saved cleanly.' });
      refresh();
    },
    onError: (e: Error) => setFeedback({ err: e.message }),
  });

  const replaceAgentMutation = useMutation({
    mutationFn: async (vars: { dealId: string; side: 'PROPERTY_AGENT' | 'REQUIREMENT_AGENT'; newAgentUserId: string; reason: string }) =>
      (await adminApi.post(`/admin/deals/admin/${vars.dealId}/replace-agent`, {
        side: vars.side,
        newAgentUserId: vars.newAgentUserId,
        reason: vars.reason,
      })).data,
    onSuccess: () => {
      setFeedback({ ok: 'Replacement agent assigned and matching cycle refreshed.' });
      refresh();
    },
    onError: (e: Error) => setFeedback({ err: e.message }),
  });

  const qualifiedAgents = (agentsData?.agents || []).filter(
    (a) => a.agentOnboardingProfile?.trainingStatus === 'COMPLETED',
  );

  const filtered = deals.filter((d) => stageFilter === 'ALL' || d.stage === stageFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#101010] flex items-center gap-2">
            <Handshake className="h-6 w-6 text-[#DC2626]" aria-hidden="true" /> Deals Oversight, Payments &amp; Commission Settlement
          </h1>
          <p className="mt-1 text-sm text-[#525252]">
            Verify advance tokens, audit registration delays, authenticate bank commission proofs before releasing payouts per agreed deal splits, and handle failed/replaced collaborations.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={refresh} className="inline-flex items-center gap-1.5">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh Queue
        </Button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {['ALL', 'TERMS_AGREED', 'ADVANCE_PENDING', 'REGISTRATION_SCHEDULED', 'REGISTERED', 'COMMISSION_PENDING', 'DEAL_CLOSED', 'DEAL_FAILED'].map(
          (st) => (
            <Button
              key={st}
              size="sm"
              variant={stageFilter === st ? 'primary' : 'outline'}
              onClick={() => setStageFilter(st)}
            >
              {st.replace(/_/g, ' ')}
            </Button>
          ),
        )}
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
          <CardContent className="p-6 text-sm text-[#525252]">Loading active and historical Deal Rooms...</CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-xs text-[#525252]">No deals match this stage filter.</CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {filtered.map((deal) => (
            <Card key={deal.id}>
              <CardHeader className="border-b border-[#E5E5E5] bg-[#F7F7F8]/80 pb-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#101010]">{deal.dealCode}</span>
                      <Badge tone={deal.stage === 'DEAL_CLOSED' ? 'success' : deal.stage === 'DEAL_FAILED' ? 'red' : 'warning'}>
                        {deal.stage.replace(/_/g, ' ')}
                      </Badge>
                      {deal.commissionSplit && (
                        <Badge tone={deal.commissionSplit.status === 'MUTUALLY_AGREED' ? 'success' : 'info'}>
                          Split {deal.commissionSplit.propertyAgentSharePct}% / {deal.commissionSplit.requirementAgentSharePct}% (
                          {deal.commissionSplit.status})
                        </Badge>
                      )}
                    </div>
                    <CardTitle className="text-base">
                      {deal.propertyEnquiry.listing.title} ({deal.propertyEnquiry.listing.referenceCode} ↔{' '}
                      {deal.buyerRequirement.referenceCode})
                    </CardTitle>
                    <p className="text-xs text-[#525252]">
                      Property Agent: <strong>{deal.propertyAgent.fullName}</strong> • Requirement Agent:{' '}
                      <strong>{deal.requirementAgent.fullName}</strong> • City: {deal.propertyEnquiry.listing.property.city.name}
                    </p>
                  </div>

                  {deal.agreedPrice != null && (
                    <Badge tone="dark">Agreed Price: {formatCurrencyAmount(deal.agreedPrice, deal.currency)}</Badge>
                  )}
                </div>
              </CardHeader>

              <CardContent className="p-5 space-y-5 text-xs">
                {/* Advance Payment Verification Queue */}
                {deal.advancePayments.length > 0 && (
                  <div className="space-y-2">
                    <p className="font-extrabold text-[#101010]">Advance Payment Proofs ({deal.advancePayments.length})</p>
                    {deal.advancePayments.map((p) => (
                      <div key={p.id} className="rounded-xl border border-[#E5E5E5] bg-[#F7F7F8] p-3 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-bold text-[#101010]">
                            {formatCurrencyAmount(p.amount, p.currency)} via {p.paymentMode} • Ref {p.transactionReference} ({p.proofFileName})
                          </p>
                          <Badge tone={p.verificationStatus === 'VERIFIED' ? 'success' : p.verificationStatus === 'REJECTED' ? 'red' : 'warning'}>
                            {p.verificationStatus}
                          </Badge>
                        </div>
                        {p.verificationStatus === 'SUBMITTED' && (
                          <div className="flex flex-wrap items-center gap-2">
                            <Input
                              placeholder="Verification note"
                              value={notesById[p.id] || ''}
                              onChange={(e) => setNotesById((prev) => ({ ...prev, [p.id]: e.target.value }))}
                              className="h-8 text-xs max-w-[200px]"
                            />
                            <Button
                              size="sm"
                              variant="primary"
                              loading={reviewAdvanceMutation.isPending}
                              onClick={() =>
                                reviewAdvanceMutation.mutate({
                                  paymentId: p.id,
                                  status: 'VERIFIED',
                                  verificationNotes: notesById[p.id] || 'Advance bank proof verified by Super Admin.',
                                })
                              }
                            >
                              Verify Payment
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              loading={reviewAdvanceMutation.isPending}
                              onClick={() =>
                                reviewAdvanceMutation.mutate({
                                  paymentId: p.id,
                                  status: 'REJECTED',
                                  verificationNotes: notesById[p.id] || 'Proof unclear or reference mismatch.',
                                })
                              }
                            >
                              Reject
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Registration Milestone & Delay Audit */}
                {deal.registration && (
                  <div className="rounded-xl border border-[#E5E5E5] p-3.5 space-y-1.5">
                    <p className="font-extrabold text-[#101010]">
                      Registration Audit: {deal.registration.status} • Proposed{' '}
                      {new Date(deal.registration.proposedDate).toLocaleDateString()}
                      {deal.registration.actualRegistrationDate
                        ? ` • Completed ${new Date(deal.registration.actualRegistrationDate).toLocaleDateString()}`
                        : ''}
                    </p>
                    <p className="text-[#525252]">
                      Office: {deal.registration.registrarOffice || '-'} • Proof:{' '}
                      {deal.registration.completionProofFileName || 'Pending'} • Attendance: Prop Agent (
                      {deal.registration.propertyAgentPresent ? 'Yes' : 'No'}), Req Agent (
                      {deal.registration.requirementAgentPresent ? 'Yes' : 'No'})
                    </p>
                    {deal.registration.delayReasonsJson?.length > 0 && (
                      <p className="text-[#78350F] font-semibold">
                        Delays Logged: {deal.registration.delayReasonsJson.map((d) => d.reason).join(' | ')}
                      </p>
                    )}
                  </div>
                )}

                {/* Commission Settlement & Verification Gate */}
                {deal.settlement && (
                  <div className="rounded-xl border border-[#E5E5E5] bg-white p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-extrabold text-[#101010] flex items-center gap-1.5">
                        <Landmark className="h-4 w-4 text-[#DC2626]" aria-hidden="true" /> Commission Payment Verification &amp; Payout Execution
                      </p>
                      <Badge tone={deal.settlement.settlementStatus === 'SETTLED' ? 'success' : 'warning'}>
                        {deal.settlement.settlementStatus}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-lg bg-[#F7F7F8] p-2.5">
                        <p className="font-bold">Seller Side: {formatCurrencyAmount(deal.settlement.sellerCommissionAmount, deal.currency)}</p>
                        <p className="text-[#525252]">
                          UTR: {deal.settlement.sellerBankTransferRef || '-'} • Status: {deal.settlement.sellerPaymentStatus}
                        </p>
                      </div>
                      <div className="rounded-lg bg-[#F7F7F8] p-2.5">
                        <p className="font-bold">Buyer Side: {formatCurrencyAmount(deal.settlement.buyerCommissionAmount, deal.currency)}</p>
                        <p className="text-[#525252]">
                          UTR: {deal.settlement.buyerBankTransferRef || '-'} • Status: {deal.settlement.buyerPaymentStatus}
                        </p>
                      </div>
                    </div>

                    {deal.settlement.settlementStatus === 'SETTLED' ? (
                      <div className="rounded-lg bg-[#DCFCE7] p-3 font-bold text-[#14532D] inline-flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Settled Payouts: Property Agent{' '}
                        {formatCurrencyAmount(deal.settlement.computedPropertyAgentPayout || 0, deal.currency)} • Requirement Agent{' '}
                        {formatCurrencyAmount(deal.settlement.computedRequirementAgentPayout || 0, deal.currency)} • Platform Share{' '}
                        {formatCurrencyAmount(deal.settlement.computedPlatformFee || 0, deal.currency)}
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          placeholder="Settlement verification note / bank reconciliation ID"
                          value={notesById[deal.id] || ''}
                          onChange={(e) => setNotesById((prev) => ({ ...prev, [deal.id]: e.target.value }))}
                          className="h-8 text-xs max-w-[280px]"
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          loading={verifySettlementMutation.isPending}
                          onClick={() =>
                            verifySettlementMutation.mutate({
                              dealId: deal.id,
                              verifySellerPayment: deal.settlement!.sellerCommissionAmount > 0,
                              verifyBuyerPayment: deal.settlement!.buyerCommissionAmount > 0,
                              finalizeSettlement: false,
                              settlementNotes: notesById[deal.id] || 'Bank transfer proofs verified.',
                            })
                          }
                        >
                          Verify Bank Transfers Only
                        </Button>
                        <Button
                          size="sm"
                          variant="primary"
                          loading={verifySettlementMutation.isPending}
                          onClick={() =>
                            verifySettlementMutation.mutate({
                              dealId: deal.id,
                              verifySellerPayment: true,
                              verifyBuyerPayment: true,
                              finalizeSettlement: true,
                              settlementNotes:
                                notesById[deal.id] || 'All bank transfers verified and settled per agreed deal split.',
                            })
                          }
                        >
                          Verify Payments &amp; Settle Deal
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {/* Failures & Replacement Agent Assignment */}
                {(deal.stage === 'DEAL_FAILED' || deal.failures.length > 0) && (
                  <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2]/70 p-4 space-y-3">
                    <p className="font-extrabold text-[#991B1B] flex items-center gap-1.5">
                      <ShieldAlert className="h-4 w-4" aria-hidden="true" /> Failure History &amp; Replacement Agent Assignment
                    </p>
                    {deal.failures.map((f) => (
                      <p key={f.id} className="text-[#101010]">
                        • [{f.failureCategory}] {f.reasonDetails} (Requested Replacement: {f.replacementRequestedFor})
                      </p>
                    ))}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-4 items-end">
                      <div className="space-y-1">
                        <Label htmlFor={`rep-side-${deal.id}`}>Side to Replace</Label>
                        <Select
                          id={`rep-side-${deal.id}`}
                          value={replacementSide[deal.id] || 'PROPERTY_AGENT'}
                          onChange={(e) =>
                            setReplacementSide((p) => ({
                              ...p,
                              [deal.id]: e.target.value as 'PROPERTY_AGENT' | 'REQUIREMENT_AGENT',
                            }))
                          }
                        >
                          <option value="PROPERTY_AGENT">Property Agent</option>
                          <option value="REQUIREMENT_AGENT">Requirement Agent</option>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`rep-agent-${deal.id}`}>Qualified Replacement Agent</Label>
                        <Select
                          id={`rep-agent-${deal.id}`}
                          value={replacementAgent[deal.id] || ''}
                          onChange={(e) => setReplacementAgent((p) => ({ ...p, [deal.id]: e.target.value }))}
                        >
                          <option value="">Select agent...</option>
                          {qualifiedAgents.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.fullName} ({a.agentOnboardingProfile?.rankingTier || 'VERIFIED'})
                            </option>
                          ))}
                        </Select>
                      </div>
                      <Textarea
                        rows={1}
                        placeholder="Replacement audit reason"
                        value={notesById[`rep-${deal.id}`] || ''}
                        onChange={(e) => setNotesById((p) => ({ ...p, [`rep-${deal.id}`]: e.target.value }))}
                      />
                      <Button
                        size="sm"
                        variant="primary"
                        loading={replaceAgentMutation.isPending}
                        disabled={!replacementAgent[deal.id]}
                        onClick={() =>
                          replaceAgentMutation.mutate({
                            dealId: deal.id,
                            side: replacementSide[deal.id] || 'PROPERTY_AGENT',
                            newAgentUserId: replacementAgent[deal.id]!,
                            reason: notesById[`rep-${deal.id}`] || 'Super Admin assigned replacement qualified agent.',
                          })
                        }
                      >
                        <UserCheck className="h-3.5 w-3.5" aria-hidden="true" /> Assign Replacement
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
