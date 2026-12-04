'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ClipboardCheck, Lock } from 'lucide-react';
import { formatCurrencyAmount } from '@aod/design-system';
import { Badge, Button, Card, CardContent, EmptyState, SegmentedTabs, Skeleton } from '@aod/ui';
import { adminApi } from '@/lib/admin-store';

interface AdminPropertyEnquiryRow {
  id: string;
  sellerName: string;
  sellerPhone: string;
  allRequiredChecklistPassed: boolean;
  commissionMandateAccepted: boolean;
  verificationStatus: string;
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
    agentOnboardingProfile?: { track: string } | null;
  };
}

export default function AdminEnquiriesReviewPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = React.useState<'CLEAN_CORE' | 'LEGACY'>('CLEAN_CORE');
  const [notice, setNotice] = React.useState<{ ok?: string; err?: string }>({});

  const coreInventoryQuery = useQuery({
    queryKey: ['admin-clean-core-inventory'],
    queryFn: async () => (await adminApi.core.admin.listInventory()).data,
  });

  const legacyQuery = useQuery({
    queryKey: ['admin-b2b-property-enquiries'],
    enabled: tab === 'LEGACY',
    queryFn: async () =>
      (await adminApi.get<AdminPropertyEnquiryRow[]>('/b2b-intake/admin/property-enquiries')).data,
  });

  const coreVerifyMut = useMutation({
    mutationFn: async ({
      id,
      decision,
      notes,
    }: {
      id: string;
      decision: 'VERIFY_AND_OPEN' | 'PAUSE' | 'REJECT' | 'ARCHIVE';
      notes: string;
    }) => adminApi.core.admin.verifyInventory(id, { decision, notes }),
    onSuccess: (_, vars) => {
      setNotice({ ok: `Clean Core inventory moderation "${vars.decision}" recorded.` });
      void queryClient.invalidateQueries({ queryKey: ['admin-clean-core-inventory'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-clean-core-overview'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Inventory moderation failed' }),
  });

  const legacyVerifyMut = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'VERIFIED' | 'REJECTED' }) =>
      adminApi.patch(`/b2b-intake/admin/property-enquiries/${id}/verify`, {
        status,
        verificationNotes:
          status === 'VERIFIED'
            ? 'Verified seller mandate, checklist, and agent eligibility for matching.'
            : 'Requires missing documents or checklist completion.',
      }),
    onSuccess: () => {
      setNotice({ ok: 'Legacy property enquiry verification updated.' });
      void queryClient.invalidateQueries({ queryKey: ['admin-b2b-property-enquiries'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Verification update failed' }),
  });

  const coreRows = coreInventoryQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-[#525252]">
            Administration / Inventory Moderation
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#101010]">
            Property Inventory &amp; Enquiry Moderation
          </h1>
          <p className="mt-1 text-xs text-[#525252]">
            Moderate Clean Core Sell Inventory mandates (authoritative) or review legacy B2B property enquiries.
          </p>
        </div>
        <SegmentedTabs
          value={tab}
          onChange={(v) => setTab(v as 'CLEAN_CORE' | 'LEGACY')}
          items={[
            { id: 'CLEAN_CORE', label: `Clean Core Inventory (${coreRows.length})` },
            { id: 'LEGACY', label: 'Legacy B2B Enquiries' },
          ]}
        />
      </div>

      {notice.ok ? (
        <div className="rounded-lg bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">{notice.ok}</div>
      ) : null}
      {notice.err ? (
        <div className="rounded-lg bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">{notice.err}</div>
      ) : null}

      {tab === 'CLEAN_CORE' ? (
        coreInventoryQuery.isLoading ? (
          <Skeleton className="h-44 w-full" />
        ) : coreRows.length === 0 ? (
          <EmptyState
            title="No Clean Core Inventory Submitted"
            description="Approved agents' Clean Core sell inventory mandates appear here for moderation."
          />
        ) : (
          <div className="space-y-3">
            {coreRows.map((row) => (
              <Card key={row.id}>
                <CardContent className="flex flex-col gap-3 p-4 text-xs lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={row.status === 'OPEN_FOR_MATCHING' ? 'success' : 'warning'}>
                        {row.status}
                      </Badge>
                      <Badge tone="info">{row.purpose}</Badge>
                      <Badge tone="neutral">{row.propertyType}</Badge>
                    </div>
                    <p className="text-sm font-extrabold text-[#101010]">{row.title}</p>
                    <p className="text-[#525252]">
                      {row.approxAreaLabel} · {formatCurrencyAmount(row.askingPrice, row.currency)} · Agent:{' '}
                      {row.agent?.fullName || 'Agent'} ({row.agent?.email || row.agentUserId})
                    </p>
                    {row.confidentialDetail ? (
                      <p className="inline-flex items-center gap-1 text-[#991B1B]">
                        <Lock className="h-3 w-3" /> Confidential Details (Admin Oversight Only):{' '}
                        {row.confidentialDetail.exactAddressLine} · Seller:{' '}
                        {row.confidentialDetail.sellerClientName || 'Private'}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {row.status === 'OPEN_FOR_MATCHING' ? (
                      <Badge tone="success">Verified &amp; Open</Badge>
                    ) : (
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={coreVerifyMut.isPending}
                        onClick={() =>
                          coreVerifyMut.mutate({
                            id: row.id,
                            decision: 'VERIFY_AND_OPEN',
                            notes: 'Verified Clean Core property mandate and confidential isolation boundaries.',
                          })
                        }
                      >
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Verify &amp; Open
                      </Button>
                    )}
                    {row.status !== 'PAUSED' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={coreVerifyMut.isPending}
                        onClick={() =>
                          coreVerifyMut.mutate({
                            id: row.id,
                            decision: 'PAUSE',
                            notes: 'Paused pending additional seller mandate clarification.',
                          })
                        }
                      >
                        Pause
                      </Button>
                    ) : null}
                    {row.status !== 'INACTIVE' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={coreVerifyMut.isPending}
                        onClick={() =>
                          coreVerifyMut.mutate({
                            id: row.id,
                            decision: 'REJECT',
                            notes: 'Rejected due to policy or incomplete mandate information.',
                          })
                        }
                      >
                        Reject
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-3">
          {(legacyQuery.data || []).length === 0 ? (
            <EmptyState title="No legacy property enquiries in queue" description="Legacy enquiries appear here." />
          ) : (
            legacyQuery.data?.map((row) => (
              <Card key={row.id}>
                <CardContent className="p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between text-xs">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="dark">{row.listing.referenceCode}</Badge>
                      <Badge tone="info">{row.listing.purpose}</Badge>
                      <Badge tone={row.verificationStatus === 'VERIFIED' ? 'success' : 'warning'}>
                        {row.verificationStatus}
                      </Badge>
                    </div>
                    <p className="text-sm font-extrabold text-[#101010]">{row.listing.title}</p>
                    <p className="text-[#525252]">
                      {row.listing.property.locality.name}, {row.listing.property.city.name} •{' '}
                      {formatCurrencyAmount(Number(row.listing.price), row.listing.currency)} • Agent:{' '}
                      {row.submittingAgent.fullName}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => legacyVerifyMut.mutate({ id: row.id, status: 'VERIFIED' })}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Verify Legacy
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => legacyVerifyMut.mutate({ id: row.id, status: 'REJECTED' })}
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" /> Reject
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}
    </div>
  );
}
