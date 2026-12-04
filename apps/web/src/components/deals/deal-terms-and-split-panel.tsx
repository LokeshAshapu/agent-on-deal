'use client';

import * as React from 'react';
import { CheckCircle2, ClipboardList, Handshake, Lock, Scale } from 'lucide-react';
import { formatCurrencyAmount } from '@aod/design-system';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select, Textarea } from '@aod/ui';
import type { DealRoomPayload } from './types';

export function DealTermsAndSplitPanel({
  deal,
  currentUserId,
  onRecordActivity,
  onAcknowledgeActivity,
  onLockTerms,
  onProposeSplit,
  onRespondSplit,
  busy,
}: {
  deal: DealRoomPayload;
  currentUserId?: string;
  onRecordActivity: (payload: {
    entryType: 'NEGOTIATION' | 'CLIENT_COORDINATION' | 'TERMS_PROPOSAL' | 'GENERAL_NOTE';
    title: string;
    details: string;
  }) => Promise<void> | void;
  onAcknowledgeActivity: (activityId: string) => Promise<void> | void;
  onLockTerms: (payload: { agreedPrice: number; agreedTermsSummary: string }) => Promise<void> | void;
  onProposeSplit: (payload: {
    propertyAgentSharePct: number;
    requirementAgentSharePct: number;
    platformFeePct: number;
    totalExpectedCommission?: number | null;
    splitNotes?: string;
  }) => Promise<void> | void;
  onRespondSplit: (payload: {
    action: 'AGREE' | 'COUNTER';
    propertyAgentSharePct?: number;
    requirementAgentSharePct?: number;
    platformFeePct?: number;
    splitNotes?: string;
  }) => Promise<void> | void;
  busy: boolean;
}) {
  const [entryType, setEntryType] = React.useState<'NEGOTIATION' | 'CLIENT_COORDINATION' | 'TERMS_PROPOSAL' | 'GENERAL_NOTE'>(
    'NEGOTIATION',
  );
  const [actTitle, setActTitle] = React.useState('');
  const [actDetails, setActDetails] = React.useState('');

  const [agreedPrice, setAgreedPrice] = React.useState(deal.agreedPrice ? String(deal.agreedPrice) : '');
  const [agreedTermsSummary, setAgreedTermsSummary] = React.useState(deal.agreedTermsSummary || '');

  // Deliberately blank by default: collaborating agents explicitly negotiate & enter deal-specific split!
  const [propPct, setPropPct] = React.useState(
    deal.commissionSplit ? String(deal.commissionSplit.propertyAgentSharePct) : '',
  );
  const [reqPct, setReqPct] = React.useState(
    deal.commissionSplit ? String(deal.commissionSplit.requirementAgentSharePct) : '',
  );
  const [platPct, setPlatPct] = React.useState(
    deal.commissionSplit ? String(deal.commissionSplit.platformFeePct) : '0',
  );
  const [expectedComm, setExpectedComm] = React.useState(
    deal.commissionSplit?.totalExpectedCommission ? String(deal.commissionSplit.totalExpectedCommission) : '',
  );
  const [splitNotes, setSplitNotes] = React.useState(deal.commissionSplit?.splitNotes || '');

  React.useEffect(() => {
    if (deal.agreedPrice) setAgreedPrice(String(deal.agreedPrice));
    if (deal.agreedTermsSummary) setAgreedTermsSummary(deal.agreedTermsSummary);
    if (deal.commissionSplit) {
      setPropPct(String(deal.commissionSplit.propertyAgentSharePct));
      setReqPct(String(deal.commissionSplit.requirementAgentSharePct));
      setPlatPct(String(deal.commissionSplit.platformFeePct));
      setExpectedComm(
        deal.commissionSplit.totalExpectedCommission ? String(deal.commissionSplit.totalExpectedCommission) : '',
      );
      setSplitNotes(deal.commissionSplit.splitNotes || '');
    }
  }, [deal]);

  const split = deal.commissionSplit;
  const isLocked = split?.status === 'MUTUALLY_AGREED';
  const iProposedCurrent = Boolean(split && split.proposedByUserId === currentUserId);
  const canNegotiateSplit = deal.viewerRole === 'PROPERTY_AGENT' || deal.viewerRole === 'REQUIREMENT_AGENT';
  const adv = deal.advisoryGuidance;
  const hasAdvisory =
    adv && adv.suggestedPropertyAgentPct != null && adv.suggestedRequirementAgentPct != null;

  const pctSum = Number(propPct || 0) + Number(reqPct || 0) + Number(platPct || 0);

  return (
    <div className="space-y-6">
      {/* Deal-Specific Commission Split Negotiation & Lock */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base font-extrabold flex items-center gap-2">
              <Scale className="h-5 w-5 text-[#DC2626]" aria-hidden="true" /> Commission Split Agreement (Per-Deal Terms)
            </CardTitle>
            {split ? (
              <Badge tone={isLocked ? 'success' : 'warning'}>{split.status.replace(/_/g, ' ')}</Badge>
            ) : (
              <Badge tone="info">UNSET — NEGOTIATE IN DEAL ROOM</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          {hasAdvisory && !isLocked && (
            <div className="rounded-xl border border-[#FDE68A] bg-[#FEF3C7]/40 p-3 flex flex-wrap items-center justify-between gap-2 text-[#78350F]">
              <div>
                <p className="font-bold">
                  Optional Advisory Guidance: {adv.suggestedPropertyAgentPct}% Property Agent / {adv.suggestedRequirementAgentPct}%
                  Requirement Agent {adv.suggestedPlatformFeePct ? `/ ${adv.suggestedPlatformFeePct}% Platform` : ''}
                </p>
                <p>{adv.splitGuidanceNotes || 'Advisory reference only — never overrides your agreed deal terms.'}</p>
              </div>
              {canNegotiateSplit && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setPropPct(String(adv.suggestedPropertyAgentPct ?? ''));
                    setReqPct(String(adv.suggestedRequirementAgentPct ?? ''));
                    setPlatPct(String(adv.suggestedPlatformFeePct ?? 0));
                  }}
                >
                  Apply Advisory Draft
                </Button>
              )}
            </div>
          )}

          {isLocked && split ? (
            <div className="rounded-xl border border-[#BBF7D0] bg-[#DCFCE7]/60 p-4 space-y-2 text-[#14532D]">
              <div className="flex items-center gap-2 font-extrabold text-sm">
                <Lock className="h-4 w-4" aria-hidden="true" /> Immutable Agreed Split Locked
              </div>
              <p>
                Property Agent: <strong>{split.propertyAgentSharePct}%</strong> • Requirement Agent:{' '}
                <strong>{split.requirementAgentSharePct}%</strong> • Platform Share: <strong>{split.platformFeePct}%</strong>
                {split.totalExpectedCommission
                  ? ` • Est. Total Pool: ${formatCurrencyAmount(split.totalExpectedCommission, deal.currency)}`
                  : ''}
              </p>
              {split.splitNotes && <p className="text-[#14532D]">Notes: {split.splitNotes}</p>}
              <p className="text-[11px] font-semibold">
                Both collaborating agents explicitly signed this agreement. Protected against external override.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {split && (
                <div className="rounded-xl border border-[#E5E5E5] bg-[#F7F7F8] p-3.5 space-y-2">
                  <p className="font-bold text-[#101010]">
                    Current Proposal: {split.propertyAgentSharePct}% Property Agent / {split.requirementAgentSharePct}% Requirement Agent
                    {split.platformFeePct ? ` / ${split.platformFeePct}% Platform` : ''}
                  </p>
                  <p className="text-[#525252]">
                    Property Agent Agreed: {split.propertyAgentAgreed ? 'Yes' : 'Pending'} • Requirement Agent Agreed:{' '}
                    {split.requirementAgentAgreed ? 'Yes' : 'Pending'}
                  </p>
                  {split.splitNotes && <p className="text-[#525252]">Notes: {split.splitNotes}</p>}
                  {!iProposedCurrent && canNegotiateSplit && (
                    <div className="pt-2 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        loading={busy}
                        onClick={() => onRespondSplit({ action: 'AGREE' })}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Accept &amp; Lock Exact Split
                      </Button>
                    </div>
                  )}
                  {iProposedCurrent && (
                    <p className="text-[11px] font-semibold text-[#78350F]">
                      Waiting for counterparty agent explicit acceptance or counter-proposal.
                    </p>
                  )}
                </div>
              )}

              {canNegotiateSplit && (
                <form
                  className="space-y-3 border-t border-[#E5E5E5] pt-3"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const payload = {
                      propertyAgentSharePct: Number(propPct),
                      requirementAgentSharePct: Number(reqPct),
                      platformFeePct: Number(platPct || 0),
                      totalExpectedCommission: expectedComm.trim() ? Number(expectedComm) : null,
                      splitNotes: splitNotes.trim() || undefined,
                    };
                    if (split) {
                      await onRespondSplit({ action: 'COUNTER', ...payload });
                    } else {
                      await onProposeSplit(payload);
                    }
                  }}
                >
                  <p className="font-bold text-[#101010]">
                    {split ? 'Submit Counter-Proposal Percentages' : 'Propose Deal-Specific Commission Split'}
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <div className="space-y-1">
                      <Label htmlFor="split-prop">Property Agent %</Label>
                      <Input
                        id="split-prop"
                        type="number"
                        step="0.5"
                        min={0}
                        max={100}
                        placeholder="e.g. 60"
                        value={propPct}
                        onChange={(e) => setPropPct(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="split-req">Requirement Agent %</Label>
                      <Input
                        id="split-req"
                        type="number"
                        step="0.5"
                        min={0}
                        max={100}
                        placeholder="e.g. 40"
                        value={reqPct}
                        onChange={(e) => setReqPct(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="split-plat">Platform Share %</Label>
                      <Input
                        id="split-plat"
                        type="number"
                        step="0.5"
                        min={0}
                        max={100}
                        value={platPct}
                        onChange={(e) => setPlatPct(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="split-total-amt">Expected Commission Pool</Label>
                      <Input
                        id="split-total-amt"
                        type="number"
                        min={0}
                        placeholder="Optional INR"
                        value={expectedComm}
                        onChange={(e) => setExpectedComm(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="split-notes">Condition / Co-Brokerage Notes</Label>
                    <Textarea
                      id="split-notes"
                      rows={2}
                      placeholder="Specify seller/buyer collection timing or co-brokerage conditions..."
                      value={splitNotes}
                      onChange={(e) => setSplitNotes(e.target.value)}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`font-bold ${Math.abs(pctSum - 100) < 0.01 ? 'text-[#14532D]' : 'text-[#991B1B]'}`}>
                      Current Sum: {pctSum.toFixed(1)}% (Must equal 100%)
                    </span>
                    <Button type="submit" variant="outline" size="sm" loading={busy} disabled={Math.abs(pctSum - 100) >= 0.01}>
                      {split ? 'Send Counter-Proposal' : 'Propose Commission Split'}
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Agreed Sale/Lease Price & Terms */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base font-extrabold flex items-center gap-2">
            <Handshake className="h-5 w-5 text-[#DC2626]" aria-hidden="true" /> Agreed Property Price &amp; Transaction Terms
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-3 text-xs"
            onSubmit={async (e) => {
              e.preventDefault();
              await onLockTerms({
                agreedPrice: Number(agreedPrice),
                agreedTermsSummary: agreedTermsSummary.trim(),
              });
            }}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="agreed-price">Agreed Consideration ({deal.currency})</Label>
                <Input
                  id="agreed-price"
                  type="number"
                  min={1}
                  placeholder="Final negotiated price"
                  value={agreedPrice}
                  onChange={(e) => setAgreedPrice(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="agreed-summary">Transaction &amp; Possession Terms Summary</Label>
              <Textarea
                id="agreed-summary"
                rows={3}
                placeholder="Advance schedule, document handover dates, mortgage timelines, handover conditions..."
                value={agreedTermsSummary}
                onChange={(e) => setAgreedTermsSummary(e.target.value)}
                required
              />
            </div>
            {canNegotiateSplit && (
              <Button type="submit" variant="primary" size="sm" loading={busy}>
                Save Agreed Terms
              </Button>
            )}
          </form>
        </CardContent>
      </Card>

      {/* Negotiation & Party Coordination Log */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base font-extrabold flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-[#DC2626]" aria-hidden="true" /> Negotiation &amp; Client Coordination Log
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          <form
            className="grid grid-cols-1 gap-3 rounded-xl border border-[#E5E5E5] bg-[#F7F7F8] p-3.5"
            onSubmit={async (e) => {
              e.preventDefault();
              await onRecordActivity({ entryType, title: actTitle.trim(), details: actDetails.trim() });
              setActTitle('');
              setActDetails('');
            }}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="act-type">Activity Type</Label>
                <Select id="act-type" value={entryType} onChange={(e) => setEntryType(e.target.value as typeof entryType)}>
                  <option value="NEGOTIATION">Offer / Price Negotiation</option>
                  <option value="CLIENT_COORDINATION">Client Visit / Coordination</option>
                  <option value="TERMS_PROPOSAL">Documentation / Token Terms</option>
                  <option value="GENERAL_NOTE">General Deal Note</option>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="act-title">Headline</Label>
                <Input
                  id="act-title"
                  placeholder="e.g. Site visit completed with buyer"
                  value={actTitle}
                  onChange={(e) => setActTitle(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="act-details">Details</Label>
              <Textarea
                id="act-details"
                rows={2}
                placeholder="Record discussion summary, client feedback, or counter-terms..."
                value={actDetails}
                onChange={(e) => setActDetails(e.target.value)}
                required
              />
            </div>
            <div>
              <Button type="submit" variant="outline" size="sm" loading={busy}>
                Log Coordination Entry
              </Button>
            </div>
          </form>

          <div className="space-y-2.5">
            {deal.activities.map((a) => (
              <div key={a.id} className="rounded-xl border border-[#E5E5E5] bg-white p-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge tone="neutral">{a.entryType}</Badge>
                    <span className="font-extrabold text-[#101010]">{a.title}</span>
                  </div>
                  <span className="text-[11px] text-[#525252]">{new Date(a.createdAt).toLocaleString()}</span>
                </div>
                <p className="text-[#525252]">{a.details}</p>
                {a.acknowledgedByCounterparty ? (
                  <p className="text-[11px] font-bold text-[#14532D]">Acknowledged by counterparty</p>
                ) : (
                  a.actorUserId !== currentUserId && (
                    <Button type="button" size="sm" variant="outline" onClick={() => onAcknowledgeActivity(a.id)}>
                      Acknowledge Entry
                    </Button>
                  )
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
