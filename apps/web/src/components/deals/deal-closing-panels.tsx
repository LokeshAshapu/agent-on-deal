'use client';

import * as React from 'react';
import { AlertTriangle, Banknote, CalendarClock, FileCheck2, Landmark } from 'lucide-react';
import { formatCurrencyAmount } from '@aod/design-system';
import {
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
  Textarea,
} from '@aod/ui';
import { businessApi } from '@/lib/business-store';
import type { DealRoomPayload } from './types';

export function DealClosingPanels({
  deal,
  onSubmitAdvancePayment,
  onScheduleReg,
  onDelayReg,
  onCompleteReg,
  onSubmitCommissionProof,
  onFailDeal,
  busy,
}: {
  deal: DealRoomPayload;
  onSubmitAdvancePayment: (payload: {
    amount: number;
    paymentMode: string;
    transactionReference: string;
    paymentDate: string;
    proofObjectKey: string;
    proofFileName: string;
    proposedRegistrationDate?: string;
  }) => Promise<void> | void;
  onScheduleReg: (payload: { proposedDate: string; registrarOffice?: string }) => Promise<void> | void;
  onDelayReg: (payload: { reason: string; newProposedDate?: string }) => Promise<void> | void;
  onCompleteReg: (payload: {
    actualRegistrationDate: string;
    registrarOffice?: string;
    completionProofObjectKey: string;
    completionProofFileName: string;
    propertyAgentPresent: boolean;
    requirementAgentPresent: boolean;
  }) => Promise<void> | void;
  onSubmitCommissionProof: (payload: {
    party: 'SELLER_SIDE' | 'BUYER_SIDE';
    commissionAmount: number;
    bankTransferRef: string;
    proofObjectKey: string;
  }) => Promise<void> | void;
  onFailDeal: (payload: {
    failureCategory: string;
    reasonDetails: string;
    reopenProperty: boolean;
    reopenRequirement: boolean;
    replacementRequestedFor: string;
    replacementReason?: string;
  }) => Promise<void> | void;
  busy: boolean;
}) {
  // Advance payment state
  const [advAmount, setAdvAmount] = React.useState('');
  const [advMode, setAdvMode] = React.useState('RTGS');
  const [advRef, setAdvRef] = React.useState('');
  const [advDate, setAdvDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [advRegDate, setAdvRegDate] = React.useState('');
  const [advProof, setAdvProof] = React.useState<{ objectKey: string; fileName: string } | null>(null);

  // Registration state
  const [regProposedDate, setRegProposedDate] = React.useState(
    deal.registration?.proposedDate ? deal.registration.proposedDate.slice(0, 10) : '',
  );
  const [regOffice, setRegOffice] = React.useState(deal.registration?.registrarOffice || '');
  const [delayReason, setDelayReason] = React.useState('');
  const [delayNewDate, setDelayNewDate] = React.useState('');
  const [regActualDate, setRegActualDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [regProof, setRegProof] = React.useState<{ objectKey: string; fileName: string } | null>(null);
  const [propPresent, setPropPresent] = React.useState(true);
  const [reqPresent, setReqPresent] = React.useState(true);

  // Commission proof state
  const [commParty, setCommParty] = React.useState<'SELLER_SIDE' | 'BUYER_SIDE'>('SELLER_SIDE');
  const [commAmount, setCommAmount] = React.useState('');
  const [commRef, setCommRef] = React.useState('');
  const [commProof, setCommProof] = React.useState<{ objectKey: string; fileName: string } | null>(null);

  // Failure / reopen state
  const [failCat, setFailCat] = React.useState('BUYER_BACKED_OUT');
  const [failDetails, setFailDetails] = React.useState('');
  const [reopenProperty, setReopenProperty] = React.useState(true);
  const [reopenRequirement, setReopenRequirement] = React.useState(true);
  const [replacementFor, setReplacementFor] = React.useState('NONE');
  const [replacementReason, setReplacementReason] = React.useState('');

  const splitMutuallyAgreed = deal.commissionSplit?.status === 'MUTUALLY_AGREED';

  return (
    <div className="space-y-6">
      {/* Advance Payment Proof */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base font-extrabold flex items-center gap-2">
            <Banknote className="h-5 w-5 text-[#DC2626]" aria-hidden="true" /> Advance Payment &amp; Token Verification
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          {deal.advancePayments.length > 0 && (
            <div className="space-y-2">
              {deal.advancePayments.map((p) => (
                <div key={p.id} className="rounded-lg border border-[#E5E5E5] bg-[#F7F7F8] p-3 flex flex-wrap justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#101010]">
                      {formatCurrencyAmount(p.amount, p.currency)} via {p.paymentMode} • Ref {p.transactionReference}
                    </p>
                    <p className="text-[#525252]">
                      Proof: {p.proofFileName} • Date: {new Date(p.paymentDate).toLocaleDateString()}
                    </p>
                    {p.verificationNotes && <p className="text-[#525252]">Admin Note: {p.verificationNotes}</p>}
                  </div>
                  <Badge tone={p.verificationStatus === 'VERIFIED' ? 'success' : p.verificationStatus === 'REJECTED' ? 'red' : 'warning'}>
                    {p.verificationStatus}
                  </Badge>
                </div>
              ))}
            </div>
          )}

          <form
            className="space-y-3 border-t border-[#E5E5E5] pt-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!advProof) return;
              await onSubmitAdvancePayment({
                amount: Number(advAmount),
                paymentMode: advMode,
                transactionReference: advRef.trim(),
                paymentDate: advDate,
                proofObjectKey: advProof.objectKey,
                proofFileName: advProof.fileName,
                ...(advRegDate ? { proposedRegistrationDate: advRegDate } : {}),
              });
              setAdvAmount('');
              setAdvRef('');
              setAdvProof(null);
            }}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="adv-amt">Advance Amount ({deal.currency})</Label>
                <Input id="adv-amt" type="number" min={1} value={advAmount} onChange={(e) => setAdvAmount(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label htmlFor="adv-mode">Payment Mode</Label>
                <Select id="adv-mode" value={advMode} onChange={(e) => setAdvMode(e.target.value)}>
                  <option value="RTGS">RTGS</option>
                  <option value="NEFT">NEFT</option>
                  <option value="IMPS">IMPS</option>
                  <option value="ESCROW">ESCROW</option>
                  <option value="DD">Demand Draft</option>
                  <option value="CHEQUE">Cheque</option>
                  <option value="UPI">UPI</option>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="adv-ref">UTR / Reference</Label>
                <Input id="adv-ref" value={advRef} onChange={(e) => setAdvRef(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label htmlFor="adv-date">Payment Date</Label>
                <Input id="adv-date" type="date" value={advDate} onChange={(e) => setAdvDate(e.target.value)} required />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="adv-reg">Proposed Registration Date (Optional)</Label>
                <Input id="adv-reg" type="date" value={advRegDate} onChange={(e) => setAdvRegDate(e.target.value)} />
              </div>
              <div>
                <PrivateFileUploader
                  presignEndpoint={`/workspace/deals/${deal.id}/proofs/presign`}
                  client={businessApi}
                  label="Upload Advance Payment Receipt (Private)"
                  currentFileName={advProof?.fileName}
                  onUploaded={(res) => setAdvProof({ objectKey: res.objectKey, fileName: res.fileName })}
                />
              </div>
            </div>

            <Button type="submit" variant="primary" size="sm" loading={busy} disabled={!advProof}>
              Submit Advance Payment for Admin Verification
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Registration Scheduling, Delay Tracking & Completion */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base font-extrabold flex items-center gap-2">
              <CalendarClock className="h-5 w-5 text-[#DC2626]" aria-hidden="true" /> Property Registration Tracking
            </CardTitle>
            {deal.registration && (
              <Badge tone={deal.registration.status === 'REGISTERED' ? 'success' : deal.registration.status === 'DELAYED' ? 'warning' : 'info'}>
                {deal.registration.status}
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          {deal.registration?.delayReasonsJson && deal.registration.delayReasonsJson.length > 0 && (
            <div className="rounded-lg border border-[#FDE68A] bg-[#FEF3C7]/40 p-3 space-y-1 text-[#78350F]">
              <p className="font-bold">Recorded Registration Delays ({deal.registration.delayReasonsJson.length})</p>
              {deal.registration.delayReasonsJson.map((d, i) => (
                <p key={i}>
                  • {d.reason} ({new Date(d.recordedAt).toLocaleDateString()})
                </p>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <form
              className="rounded-xl border border-[#E5E5E5] bg-[#F7F7F8] p-3.5 space-y-2.5"
              onSubmit={async (e) => {
                e.preventDefault();
                await onScheduleReg({ proposedDate: regProposedDate, registrarOffice: regOffice.trim() || undefined });
              }}
            >
              <p className="font-bold text-[#101010]">1. Schedule / Update Registration Date</p>
              <Input type="date" value={regProposedDate} onChange={(e) => setRegProposedDate(e.target.value)} required />
              <Input
                placeholder="Sub-Registrar Office (optional)"
                value={regOffice}
                onChange={(e) => setRegOffice(e.target.value)}
              />
              <Button type="submit" size="sm" variant="outline" loading={busy}>
                Save Schedule
              </Button>
            </form>

            <form
              className="rounded-xl border border-[#E5E5E5] bg-[#F7F7F8] p-3.5 space-y-2.5"
              onSubmit={async (e) => {
                e.preventDefault();
                await onDelayReg({ reason: delayReason.trim(), ...(delayNewDate ? { newProposedDate: delayNewDate } : {}) });
                setDelayReason('');
              }}
            >
              <p className="font-bold text-[#101010]">2. Log Registration Delay Reason</p>
              <Input
                placeholder="Reason (e.g. pending Khata / bank disbursement)"
                value={delayReason}
                onChange={(e) => setDelayReason(e.target.value)}
                required
              />
              <Input type="date" value={delayNewDate} onChange={(e) => setDelayNewDate(e.target.value)} />
              <Button type="submit" size="sm" variant="outline" loading={busy} disabled={!deal.registration}>
                Log Delay Reason
              </Button>
            </form>
          </div>

          <form
            className="rounded-xl border border-[#E5E5E5] bg-white p-3.5 space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!regProof) return;
              await onCompleteReg({
                actualRegistrationDate: regActualDate,
                registrarOffice: regOffice.trim() || undefined,
                completionProofObjectKey: regProof.objectKey,
                completionProofFileName: regProof.fileName,
                propertyAgentPresent: propPresent,
                requirementAgentPresent: reqPresent,
              });
            }}
          >
            <p className="font-bold text-[#101010] flex items-center gap-1.5">
              <FileCheck2 className="h-4 w-4 text-[#14532D]" aria-hidden="true" /> 3. Complete Registration &amp; Upload Deed Receipt
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="reg-actual">Actual Registration Date</Label>
                <Input id="reg-actual" type="date" value={regActualDate} onChange={(e) => setRegActualDate(e.target.value)} required />
              </div>
              <PrivateFileUploader
                presignEndpoint={`/workspace/deals/${deal.id}/proofs/presign`}
                client={businessApi}
                label="Upload Registration Receipt / Deed Index"
                currentFileName={regProof?.fileName || deal.registration?.completionProofFileName}
                onUploaded={(res) => setRegProof({ objectKey: res.objectKey, fileName: res.fileName })}
              />
            </div>
            <div className="flex flex-wrap gap-4 font-semibold text-[#101010]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={propPresent} onChange={(e) => setPropPresent(e.target.checked)} className="h-4 w-4 accent-[#991B1B]" />
                Property Agent Attended
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={reqPresent} onChange={(e) => setReqPresent(e.target.checked)} className="h-4 w-4 accent-[#991B1B]" />
                Requirement Agent Attended
              </label>
            </div>
            <Button type="submit" size="sm" variant="primary" loading={busy} disabled={!regProof}>
              Mark Property Registered
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Commission Collection Proofs & Settlement Status */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base font-extrabold flex items-center gap-2">
              <Landmark className="h-5 w-5 text-[#DC2626]" aria-hidden="true" /> Commission Bank Transfer &amp; Verified Settlement
            </CardTitle>
            {deal.settlement && (
              <Badge tone={deal.settlement.settlementStatus === 'SETTLED' ? 'success' : 'warning'}>
                {deal.settlement.settlementStatus.replace(/_/g, ' ')}
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          {!splitMutuallyAgreed && (
            <div className="rounded-lg border border-[#FDE68A] bg-[#FEF3C7] p-3 font-semibold text-[#78350F]">
              Commission settlement proof uploads unlock once both collaborating agents mutually lock the deal-specific commission split.
            </div>
          )}

          {deal.settlement && (
            <div className="rounded-xl border border-[#E5E5E5] bg-[#F7F7F8] p-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <p className="font-bold text-[#101010]">Seller-Side Commission Proof</p>
                <p className="text-[#525252]">
                  {formatCurrencyAmount(deal.settlement.sellerCommissionAmount, deal.currency)} • Ref:{' '}
                  {deal.settlement.sellerBankTransferRef || '-'}
                </p>
                <Badge tone={deal.settlement.sellerPaymentStatus === 'VERIFIED' ? 'success' : 'warning'}>
                  {deal.settlement.sellerPaymentStatus}
                </Badge>
              </div>
              <div>
                <p className="font-bold text-[#101010]">Buyer-Side Commission Proof</p>
                <p className="text-[#525252]">
                  {formatCurrencyAmount(deal.settlement.buyerCommissionAmount, deal.currency)} • Ref:{' '}
                  {deal.settlement.buyerBankTransferRef || '-'}
                </p>
                <Badge tone={deal.settlement.buyerPaymentStatus === 'VERIFIED' ? 'success' : 'warning'}>
                  {deal.settlement.buyerPaymentStatus}
                </Badge>
              </div>
              {deal.settlement.settlementStatus === 'SETTLED' && (
                <div className="sm:col-span-2 rounded-lg border border-[#BBF7D0] bg-[#DCFCE7] p-3 text-[#14532D] font-bold">
                  Settled per Agreed Deal Split: Property Agent Payout{' '}
                  {formatCurrencyAmount(deal.settlement.computedPropertyAgentPayout || 0, deal.currency)} • Requirement Agent Payout{' '}
                  {formatCurrencyAmount(deal.settlement.computedRequirementAgentPayout || 0, deal.currency)}
                </div>
              )}
            </div>
          )}

          <form
            className="space-y-3 border-t border-[#E5E5E5] pt-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!commProof) return;
              await onSubmitCommissionProof({
                party: commParty,
                commissionAmount: Number(commAmount),
                bankTransferRef: commRef.trim(),
                proofObjectKey: commProof.objectKey,
              });
              setCommAmount('');
              setCommRef('');
              setCommProof(null);
            }}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="comm-party">Payer Party</Label>
                <Select
                  id="comm-party"
                  value={commParty}
                  onChange={(e) => setCommParty(e.target.value as 'SELLER_SIDE' | 'BUYER_SIDE')}
                  disabled={!splitMutuallyAgreed}
                >
                  <option value="SELLER_SIDE">Seller / Owner Brokerage Transfer</option>
                  <option value="BUYER_SIDE">Buyer / Tenant Brokerage Transfer</option>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="comm-amt">Transfer Amount ({deal.currency})</Label>
                <Input
                  id="comm-amt"
                  type="number"
                  min={0}
                  value={commAmount}
                  onChange={(e) => setCommAmount(e.target.value)}
                  disabled={!splitMutuallyAgreed}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="comm-ref">Bank UTR / Wire Reference</Label>
                <Input
                  id="comm-ref"
                  value={commRef}
                  onChange={(e) => setCommRef(e.target.value)}
                  disabled={!splitMutuallyAgreed}
                  required
                />
              </div>
            </div>
            <PrivateFileUploader
              presignEndpoint={`/workspace/deals/${deal.id}/proofs/presign`}
              client={businessApi}
              label="Upload Bank Transfer Proof (NEFT/RTGS Receipt)"
              currentFileName={commProof?.fileName}
              onUploaded={(res) => setCommProof({ objectKey: res.objectKey, fileName: res.fileName })}
            />
            <Button type="submit" size="sm" variant="primary" loading={busy} disabled={!splitMutuallyAgreed || !commProof}>
              Submit Commission Payment Proof for Admin Verification
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Deal Failure, Reopening & Replacement Request */}
      {deal.stage !== 'DEAL_CLOSED' && (
        <Card className="border-[#FECACA]">
          <CardHeader>
            <CardTitle className="text-base font-extrabold text-[#991B1B] flex items-center gap-2">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" /> Mark Deal Failed / Reopen Inventory / Request Agent Replacement
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-3 text-xs"
              onSubmit={async (e) => {
                e.preventDefault();
                await onFailDeal({
                  failureCategory: failCat,
                  reasonDetails: failDetails.trim(),
                  reopenProperty,
                  reopenRequirement,
                  replacementRequestedFor: replacementFor,
                  ...(replacementReason.trim() ? { replacementReason: replacementReason.trim() } : {}),
                });
                setFailDetails('');
              }}
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="fail-cat">Failure Category</Label>
                  <Select id="fail-cat" value={failCat} onChange={(e) => setFailCat(e.target.value)}>
                    <option value="BUYER_BACKED_OUT">Buyer / Tenant Backed Out</option>
                    <option value="SELLER_BACKED_OUT">Seller / Owner Backed Out</option>
                    <option value="PRICE_DISAGREEMENT">Price / Commercial Disagreement</option>
                    <option value="DOCUMENTATION_ISSUE">Documentation Defect</option>
                    <option value="FINANCING_FAILED">Loan / Financing Failed</option>
                    <option value="AGENT_UNRESPONSIVE">Collaborating Agent Unresponsive</option>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="rep-for">Request Super Admin Agent Replacement</Label>
                  <Select id="rep-for" value={replacementFor} onChange={(e) => setReplacementFor(e.target.value)}>
                    <option value="NONE">No replacement needed</option>
                    <option value="PROPERTY_AGENT">Replace Property Agent</option>
                    <option value="REQUIREMENT_AGENT">Replace Requirement Agent</option>
                  </Select>
                </div>
              </div>
              <Textarea
                rows={2}
                placeholder="Explain why deal fell through and any handover context..."
                value={failDetails}
                onChange={(e) => setFailDetails(e.target.value)}
                required
              />
              {replacementFor !== 'NONE' && (
                <Input
                  placeholder="Justification for requesting Admin agent replacement"
                  value={replacementReason}
                  onChange={(e) => setReplacementReason(e.target.value)}
                />
              )}
              <div className="flex flex-wrap gap-4 font-semibold text-[#101010]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reopenProperty}
                    onChange={(e) => setReopenProperty(e.target.checked)}
                    className="h-4 w-4 accent-[#991B1B]"
                  />
                  Reopen Property Enquiry for Rematching
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reopenRequirement}
                    onChange={(e) => setReopenRequirement(e.target.checked)}
                    className="h-4 w-4 accent-[#991B1B]"
                  />
                  Reopen Buyer Requirement for Rematching
                </label>
              </div>
              <Button type="submit" size="sm" variant="outline" loading={busy}>
                Mark Deal Failed &amp; Trigger Rematching
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
