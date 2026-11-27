'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { formatCurrencyAmount } from '@aod/design-system';
import { Badge, Button, Card, CardContent, EmptyState } from '@aod/ui';
import { adminApi } from '@/lib/store';

interface AdminRequirementRow {
  id: string;
  referenceCode: string;
  buyerName: string;
  buyerPhone: string;
  purpose: string;
  preferredPropertyTypes: string[];
  budgetMin: string | number;
  budgetMax: string | number;
  currency: string;
  genuinityValidated: boolean;
  genuinityNotes?: string | null;
  commissionMandateAccepted: boolean;
  requiresMentorSupervision: boolean;
  mentorApproved: boolean;
  verificationStatus: string;
  availabilityStatus: string;
  city: { name: string };
  submittingAgent: {
    fullName: string;
    email: string;
    agentOnboardingProfile?: { track: string } | null;
  };
}

export default function AdminRequirementsReviewPage() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = React.useState<{ ok?: string; err?: string }>({});

  const { data } = useQuery({
    queryKey: ['admin-b2b-requirements'],
    queryFn: async () => (await adminApi.get<AdminRequirementRow[]>('/b2b-intake/admin/requirements')).data,
  });

  const verifyMut = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'VERIFIED' | 'REJECTED' }) =>
      adminApi.patch(`/b2b-intake/admin/requirements/${id}/verify`, {
        status,
        verificationNotes:
          status === 'VERIFIED'
            ? 'Buyer genuinity & commission mandate verified for B2B matching.'
            : 'Insufficient buyer genuinity evidence or mandate details.',
      }),
    onSuccess: () => {
      setNotice({ ok: 'Buyer requirement verification updated cleanly.' });
      void queryClient.invalidateQueries({ queryKey: ['admin-b2b-requirements'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Verification failed' }),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#101010]">Buyer Requirement Genuinity &amp; Mandate Verification</h1>
        <p className="text-xs text-[#525252]">
          Review agent-validated buyer/tenant mandates and approve verified requirements for configurable matching.
        </p>
      </div>

      {notice.ok && <div className="rounded-lg bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">{notice.ok}</div>}
      {notice.err && <div className="rounded-lg bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">{notice.err}</div>}

      <div className="space-y-3">
        {(data || []).length === 0 ? (
          <EmptyState title="No buyer requirements in queue" description="Agent-submitted buyer requirements appear here." />
        ) : (
          data?.map((row) => (
            <Card key={row.id}>
              <CardContent className="p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between text-xs">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="dark">{row.referenceCode}</Badge>
                    <Badge tone="info">{row.purpose}</Badge>
                    <Badge tone={row.verificationStatus === 'VERIFIED' ? 'success' : 'warning'}>{row.verificationStatus}</Badge>
                    <Badge tone={row.genuinityValidated ? 'success' : 'red'}>
                      Genuinity: {row.genuinityValidated ? 'VALIDATED' : 'MISSING'}
                    </Badge>
                    <Badge tone={row.commissionMandateAccepted ? 'success' : 'red'}>
                      Mandate: {row.commissionMandateAccepted ? 'CONFIRMED' : 'NO'}
                    </Badge>
                  </div>
                  <p className="text-sm font-extrabold text-[#101010]">
                    {row.preferredPropertyTypes.join(', ')} in {row.city.name} ({formatCurrencyAmount(Number(row.budgetMin), row.currency)} – {formatCurrencyAmount(Number(row.budgetMax), row.currency)})
                  </p>
                  <p className="text-[#525252]">
                    Agent: {row.submittingAgent.fullName} ({row.submittingAgent.agentOnboardingProfile?.track || 'AGENT'}) • Buyer (Internal): {row.buyerName} • {row.buyerPhone}
                  </p>
                  {row.genuinityNotes && <p className="text-[#525252]">{row.genuinityNotes}</p>}
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <Button size="sm" variant="primary" onClick={() => verifyMut.mutate({ id: row.id, status: 'VERIFIED' })}>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Verify &amp; Open Matching
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => verifyMut.mutate({ id: row.id, status: 'REJECTED' })}>
                    Reject
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
