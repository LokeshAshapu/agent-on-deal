'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Handshake } from 'lucide-react';
import { Badge, StepProgressPill } from '@aod/ui';
import { businessApi, useBusinessStore } from '@/lib/business-store';
import { DealChatSidebar } from '@/components/deals/deal-chat-sidebar';
import { DealClosingPanels } from '@/components/deals/deal-closing-panels';
import { DealTermsAndSplitPanel } from '@/components/deals/deal-terms-and-split-panel';
import type { DealRoomPayload } from '@/components/deals/types';

const STAGE_STEPS = [
  { key: 'COLLABORATION_ACTIVE', label: 'Connected' },
  { key: 'NEGOTIATION', label: 'Negotiation' },
  { key: 'TERMS_AGREED', label: 'Split & Terms' },
  { key: 'ADVANCE_PENDING', label: 'Advance Proof' },
  { key: 'REGISTRATION_SCHEDULED', label: 'Reg Scheduled' },
  { key: 'REGISTERED', label: 'Registered' },
  { key: 'DEAL_CLOSED', label: 'Settled & Closed' },
];

export default function DealRoomDetailPage() {
  const params = useParams<{ id: string }>();
  const dealId = params.id;
  const user = useBusinessStore((s) => s.user);
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = React.useState<{ ok?: string; err?: string }>({});

  const { data: deal, isLoading, error } = useQuery({
    queryKey: ['b2b-deal-room', dealId],
    queryFn: async () => (await businessApi.get<DealRoomPayload>(`/workspace/deals/${dealId}`)).data,
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['b2b-deal-room', dealId] });
    queryClient.invalidateQueries({ queryKey: ['b2b-deals-mine'] });
  };

  const runAction = useMutation({
    mutationFn: async (vars: { url: string; body?: unknown; msg: string }) => {
      const res = await businessApi.post(vars.url, vars.body);
      return { res: res.data, msg: vars.msg };
    },
    onSuccess: (r) => {
      setFeedback({ ok: r.msg });
      refresh();
    },
    onError: (e: Error) => setFeedback({ err: e.message }),
  });

  if (isLoading) {
    return <div className="p-6 text-sm text-[#525252]">Loading authorized Deal Room...</div>;
  }

  if (error || !deal) {
    return (
      <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-6 text-sm text-[#991B1B]">
        Unable to open Deal Room: {(error as Error)?.message || 'Unauthorized or not found'}
      </div>
    );
  }

  const normalizedStage =
    deal.stage === 'ADVANCE_VERIFIED'
      ? 'ADVANCE_PENDING'
      : deal.stage === 'REGISTRATION_DELAYED'
        ? 'REGISTRATION_SCHEDULED'
        : ['COMMISSION_PENDING', 'COMMISSION_VERIFIED', 'SETTLEMENT_PENDING'].includes(deal.stage)
          ? 'REGISTERED'
          : deal.stage;
  const stageIdx = STAGE_STEPS.findIndex((s) => s.key === normalizedStage);
  const isFailed = deal.stage === 'DEAL_FAILED';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <Link href="/workspace/deals" className="inline-flex items-center gap-1.5 text-xs font-bold text-[#991B1B] hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to Deal Rooms
          </Link>
          <h1 className="text-2xl font-extrabold text-[#101010] flex items-center gap-2">
            <Handshake className="h-6 w-6 text-[#DC2626]" aria-hidden="true" /> {deal.dealCode} — {deal.propertySummary.title}
          </h1>
          <p className="text-xs text-[#525252]">
            {deal.propertySummary.referenceCode} ↔ Buyer Requirement {deal.requirementSummary.referenceCode} ({deal.propertySummary.cityName})
          </p>
        </div>

        <Badge tone={isFailed ? 'red' : deal.stage === 'DEAL_CLOSED' ? 'success' : 'dark'}>
          {deal.stage.replace(/_/g, ' ')}
        </Badge>
      </div>

      {/* 7-Step Accessible Progress Timeline */}
      <div className="flex flex-wrap gap-2 rounded-xl border border-[#E5E5E5] bg-white p-4">
        {STAGE_STEPS.map((st, idx) => {
          let state: 'completed' | 'active' | 'pending' | 'blocked' = 'pending';
          if (isFailed) state = idx === 0 ? 'blocked' : 'pending';
          else if (deal.stage === 'DEAL_CLOSED' || idx < stageIdx) state = 'completed';
          else if (idx === stageIdx) state = 'active';
          return <StepProgressPill key={st.key} stepNumber={idx + 1} label={st.label} state={state} />;
        })}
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

      {/* CSS Grid 2-Panel Layout */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        <div className="xl:col-span-8 space-y-6">
          <DealTermsAndSplitPanel
            deal={deal}
            currentUserId={user?.id}
            busy={runAction.isPending}
            onRecordActivity={(payload) =>
              runAction.mutateAsync({ url: `/workspace/deals/${deal.id}/activities`, body: payload, msg: 'Coordination entry recorded.' }).then(() => undefined)
            }
            onAcknowledgeActivity={(activityId) =>
              runAction
                .mutateAsync({ url: `/workspace/deals/${deal.id}/activities/${activityId}/acknowledge`, msg: 'Entry acknowledged.' })
                .then(() => undefined)
            }
            onLockTerms={(payload) =>
              runAction.mutateAsync({ url: `/workspace/deals/${deal.id}/terms`, body: payload, msg: 'Agreed transaction terms recorded.' }).then(() => undefined)
            }
            onProposeSplit={(payload) =>
              runAction
                .mutateAsync({ url: `/workspace/deals/${deal.id}/commission-split`, body: payload, msg: 'Custom commission split proposed.' })
                .then(() => undefined)
            }
            onRespondSplit={(payload) =>
              runAction
                .mutateAsync({ url: `/workspace/deals/${deal.id}/commission-split/respond`, body: payload, msg: 'Commission split response saved.' })
                .then(() => undefined)
            }
          />

          <DealClosingPanels
            deal={deal}
            busy={runAction.isPending}
            onSubmitAdvancePayment={(payload) =>
              runAction
                .mutateAsync({ url: `/workspace/deals/${deal.id}/advance-payments`, body: payload, msg: 'Advance payment proof submitted.' })
                .then(() => undefined)
            }
            onScheduleReg={(payload) =>
              runAction
                .mutateAsync({ url: `/workspace/deals/${deal.id}/registration/schedule`, body: payload, msg: 'Registration date scheduled.' })
                .then(() => undefined)
            }
            onDelayReg={(payload) =>
              runAction
                .mutateAsync({ url: `/workspace/deals/${deal.id}/registration/delay`, body: payload, msg: 'Registration delay logged.' })
                .then(() => undefined)
            }
            onCompleteReg={(payload) =>
              runAction
                .mutateAsync({ url: `/workspace/deals/${deal.id}/registration/complete`, body: payload, msg: 'Registration completion recorded.' })
                .then(() => undefined)
            }
            onSubmitCommissionProof={(payload) =>
              runAction
                .mutateAsync({ url: `/workspace/deals/${deal.id}/settlement/proof`, body: payload, msg: 'Commission payment proof uploaded for verification.' })
                .then(() => undefined)
            }
            onFailDeal={(payload) =>
              runAction
                .mutateAsync({ url: `/workspace/deals/${deal.id}/fail`, body: payload, msg: 'Deal marked failed & reopened items queued for rematch.' })
                .then(() => undefined)
            }
          />
        </div>

        <div className="xl:col-span-4 xl:sticky xl:top-6">
          <DealChatSidebar
            deal={deal}
            currentUserId={user?.id}
            sending={runAction.isPending}
            onSendMessage={(content) =>
              runAction
                .mutateAsync({ url: `/workspace/deals/${deal.id}/messages`, body: { content }, msg: 'Message sent.' })
                .then(() => undefined)
            }
          />
        </div>
      </div>
    </div>
  );
}
