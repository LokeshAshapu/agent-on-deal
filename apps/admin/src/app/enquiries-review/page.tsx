'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ClipboardCheck } from 'lucide-react';
import { formatCurrencyAmount } from '@aod/design-system';
import { Badge, Button, Card, CardContent, EmptyState } from '@aod/ui';
import { adminApi } from '@/lib/store';

interface AdminPropertyEnquiryRow {
  id: string;
  sellerName: string;
  sellerPhone: string;
  checklistTemplateCode: string;
  allRequiredChecklistPassed: boolean;
  requiresMentorSupervision: boolean;
  mentorApproved: boolean;
  commissionMandateAccepted: boolean;
  disclaimerAccepted: boolean;
  verificationStatus: string;
  matchingAvailability: string;
  missingDocsAdviceSummary?: string | null;
  listing: {
    referenceCode: string;
    title: string;
    purpose: string;
    price: string | number;
    currency: string;
    property: { propertyType: string; city: { name: string }; locality: { name: string } };
  };
  submittingAgent: {
    fullName: string;
    email: string;
    agentOnboardingProfile?: { track: string; rankingTier: string } | null;
  };
}

export default function AdminEnquiriesReviewPage() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = React.useState<{ ok?: string; err?: string }>({});

  const { data } = useQuery({
    queryKey: ['admin-b2b-property-enquiries'],
    queryFn: async () => (await adminApi.get<AdminPropertyEnquiryRow[]>('/b2b-intake/admin/property-enquiries')).data,
  });

  const verifyMut = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'VERIFIED' | 'REJECTED' }) =>
      adminApi.patch(`/b2b-intake/admin/property-enquiries/${id}/verify`, {
        status,
        verificationNotes:
          status === 'VERIFIED'
            ? 'Verified seller mandate, checklist, and agent eligibility for matching.'
            : 'Requires missing documents or checklist completion.',
      }),
    onSuccess: () => {
      setNotice({ ok: 'Property enquiry verification updated cleanly.' });
      void queryClient.invalidateQueries({ queryKey: ['admin-b2b-property-enquiries'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Verification update failed' }),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#101010]">Property Enquiry &amp; Checklist Verification Queue</h1>
        <p className="text-xs text-[#525252]">
          Verify property-type document checklists, seller mandates, and mentor co-signoffs before opening properties for Agent Matching.
        </p>
      </div>

      {notice.ok && <div className="rounded-lg bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">{notice.ok}</div>}
      {notice.err && <div className="rounded-lg bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">{notice.err}</div>}

      <div className="space-y-3">
        {(data || []).length === 0 ? (
          <EmptyState title="No property enquiries in queue" description="Submitted agent property enquiries appear here." />
        ) : (
          data?.map((row) => (
            <Card key={row.id}>
              <CardContent className="p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between text-xs">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="dark">{row.listing.referenceCode}</Badge>
                    <Badge tone="info">{row.listing.purpose}</Badge>
                    <Badge tone={row.verificationStatus === 'VERIFIED' ? 'success' : 'warning'}>{row.verificationStatus}</Badge>
                    <Badge tone={row.allRequiredChecklistPassed ? 'success' : 'warning'}>
                      Checklist: {row.allRequiredChecklistPassed ? 'PASS' : 'INCOMPLETE'}
                    </Badge>
                    <Badge tone={row.commissionMandateAccepted ? 'success' : 'red'}>
                      Mandate Consent: {row.commissionMandateAccepted ? 'YES' : 'NO'}
                    </Badge>
                  </div>
                  <p className="text-sm font-extrabold text-[#101010]">{row.listing.title}</p>
                  <p className="text-[#525252]">
                    {row.listing.property.locality.name}, {row.listing.property.city.name} •{' '}
                    {formatCurrencyAmount(Number(row.listing.price), row.listing.currency)} • Agent: {row.submittingAgent.fullName} ({row.submittingAgent.agentOnboardingProfile?.track || 'AGENT'})
                  </p>
                  <p className="text-[#525252]">Seller Party (Internal Only): {row.sellerName} • {row.sellerPhone}</p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="primary"
                    loading={verifyMut.isPending}
                    onClick={() => verifyMut.mutate({ id: row.id, status: 'VERIFIED' })}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Verify &amp; Open Matching
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    loading={verifyMut.isPending}
                    onClick={() => verifyMut.mutate({ id: row.id, status: 'REJECTED' })}
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" /> Request Docs / Reject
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
