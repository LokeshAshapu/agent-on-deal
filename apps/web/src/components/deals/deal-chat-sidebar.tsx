'use client';

import * as React from 'react';
import { EyeOff, MessageSquare, Send, ShieldCheck } from 'lucide-react';
import { formatCurrencyAmount } from '@aod/design-system';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Textarea } from '@aod/ui';
import type { DealRoomPayload } from './types';

export function DealChatSidebar({
  deal,
  currentUserId,
  onSendMessage,
  sending,
}: {
  deal: DealRoomPayload;
  currentUserId?: string;
  onSendMessage: (content: string) => Promise<void> | void;
  sending: boolean;
}) {
  const [draft, setDraft] = React.useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    await onSendMessage(draft.trim());
    setDraft('');
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-extrabold flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#991B1B]" aria-hidden="true" /> Counterparties &amp; Privacy Boundary
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <div className="rounded-lg border border-[#E5E5E5] bg-[#F7F7F8] p-3 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#101010]">Property Agent</span>
              <Badge tone="dark">{deal.propertyAgent.agentOnboardingProfile?.rankingTier || 'VERIFIED'}</Badge>
            </div>
            <p className="font-semibold text-[#101010]">{deal.propertyAgent.fullName}</p>
            <p className="text-[#525252]">
              Ask: {formatCurrencyAmount(deal.propertySummary.listingPrice, deal.currency)} • {deal.propertySummary.localityName}
            </p>
            {deal.propertySummary.sellerPartyPrivate ? (
              <p className="font-semibold text-[#14532D] pt-1">
                Seller: {deal.propertySummary.sellerPartyPrivate.sellerName} ({deal.propertySummary.sellerPartyPrivate.sellerPhone})
              </p>
            ) : (
              <p className="font-medium text-[#78350F] inline-flex items-center gap-1 pt-1">
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> Seller direct phone masked
              </p>
            )}
          </div>

          <div className="rounded-lg border border-[#E5E5E5] bg-[#F7F7F8] p-3 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#101010]">Requirement Agent</span>
              <Badge tone="dark">{deal.requirementAgent.agentOnboardingProfile?.rankingTier || 'VERIFIED'}</Badge>
            </div>
            <p className="font-semibold text-[#101010]">{deal.requirementAgent.fullName}</p>
            <p className="text-[#525252]">
              Budget: {formatCurrencyAmount(deal.requirementSummary.budgetMin, deal.currency)} –{' '}
              {formatCurrencyAmount(deal.requirementSummary.budgetMax, deal.currency)}
            </p>
            {deal.requirementSummary.buyerPartyPrivate ? (
              <p className="font-semibold text-[#14532D] pt-1">
                Client: {deal.requirementSummary.buyerPartyPrivate.buyerName} ({deal.requirementSummary.buyerPartyPrivate.buyerPhone})
              </p>
            ) : (
              <p className="font-medium text-[#78350F] inline-flex items-center gap-1 pt-1">
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> Buyer direct phone masked
              </p>
            )}
          </div>

          {deal.mentor && (
            <div className="rounded-lg border border-[#BAE6FD] bg-[#F0F9FF] p-2.5 text-[11px] font-semibold text-[#0C4A6E]">
              Supervised under Senior Mentor: {deal.mentor.fullName}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3 border-b border-[#E5E5E5]">
          <CardTitle className="text-sm font-extrabold flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-[#DC2626]" aria-hidden="true" /> Direct Deal Room Chat ({deal.messages.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4 space-y-3">
          <div className="max-h-[340px] space-y-2.5 overflow-y-auto pr-1">
            {deal.messages.length === 0 ? (
              <p className="text-xs text-[#525252]">
                Start collaborating directly: coordinate client site visits, counter-offers, and documentation readiness here.
              </p>
            ) : (
              deal.messages.map((msg) => {
                const mine = msg.sender.id === currentUserId;
                return (
                  <div
                    key={msg.id}
                    className={`rounded-xl px-3 py-2 text-xs ${
                      mine
                        ? 'ml-6 bg-[#101010] text-white'
                        : 'mr-6 border border-[#E5E5E5] bg-[#F7F7F8] text-[#101010]'
                    }`}
                  >
                    <p className={`text-[10px] font-bold mb-0.5 ${mine ? 'text-white/75' : 'text-[#525252]'}`}>
                      {mine ? 'You' : msg.sender.fullName} • {new Date(msg.createdAt).toLocaleTimeString()}
                    </p>
                    <p className="leading-relaxed whitespace-pre-wrap">{msg.body}</p>
                  </div>
                );
              })
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-2 border-t border-[#E5E5E5] pt-3">
            <Textarea
              rows={2}
              aria-label="Send message to collaborating agent"
              placeholder="Write coordination update, visit slot, or counter-offer..."
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <Button type="submit" variant="primary" size="sm" loading={sending} className="w-full inline-flex items-center gap-2">
              <Send className="h-3.5 w-3.5" aria-hidden="true" /> Send Deal Message
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
