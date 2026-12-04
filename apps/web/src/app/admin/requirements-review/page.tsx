'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Lock } from 'lucide-react';
import { formatCurrencyAmount } from '@aod/design-system';
import { Badge, Button, Card, CardContent, EmptyState, SegmentedTabs, Skeleton } from '@aod/ui';
import { adminApi } from '@/lib/admin-store';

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
  verificationStatus: string;
  city: { name: string };
  submittingAgent: {
    fullName: string;
  };
}

export default function AdminRequirementsReviewPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = React.useState<'CLEAN_CORE' | 'LEGACY'>('CLEAN_CORE');
  const [notice, setNotice] = React.useState<{ ok?: string; err?: string }>({});

  const coreReqsQuery = useQuery({
    queryKey: ['admin-clean-core-requirements'],
    queryFn: async () => (await adminApi.core.admin.listRequirements()).data,
  });

  const legacyQuery = useQuery({
    queryKey: ['admin-b2b-requirements'],
    enabled: tab === 'LEGACY',
    queryFn: async () => (await adminApi.get<AdminRequirementRow[]>('/b2b-intake/admin/requirements')).data,
  });

  const legacyVerifyMut = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'VERIFIED' | 'REJECTED' }) =>
      adminApi.patch(`/b2b-intake/admin/requirements/${id}/verify`, {
        status,
        verificationNotes:
          status === 'VERIFIED'
            ? 'Buyer genuinity & commission mandate verified for B2B matching.'
            : 'Insufficient buyer genuinity evidence or mandate details.',
      }),
    onSuccess: () => {
      setNotice({ ok: 'Legacy buyer requirement verification updated.' });
      void queryClient.invalidateQueries({ queryKey: ['admin-b2b-requirements'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Verification failed' }),
  });

  const coreRows = coreReqsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-[#525252]">
            Administration / Requirements Monitoring
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#101010]">Buyer Requirements Oversight</h1>
          <p className="mt-1 text-xs text-[#525252]">
            Audit Clean Core agent buyer demand briefs and verify legacy requirement mandates.
          </p>
        </div>
        <SegmentedTabs
          value={tab}
          onChange={(v) => setTab(v as 'CLEAN_CORE' | 'LEGACY')}
          items={[
            { id: 'CLEAN_CORE', label: `Clean Core Requirements (${coreRows.length})` },
            { id: 'LEGACY', label: 'Legacy B2B Queue' },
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
        coreReqsQuery.isLoading ? (
          <Skeleton className="h-44 w-full" />
        ) : coreRows.length === 0 ? (
          <EmptyState
            title="No Clean Core Buyer Requirements Yet"
            description="Buyer requirements created by approved agents appear here for oversight."
          />
        ) : (
          <div className="space-y-3">
            {coreRows.map((row) => (
              <Card key={row.id}>
                <CardContent className="space-y-2 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={row.status === 'OPEN_FOR_MATCHING' ? 'success' : 'neutral'}>
                        {row.status}
                      </Badge>
                      <Badge tone="info">{row.purpose}</Badge>
                      <Badge tone="neutral">{row.propertyType}</Badge>
                    </div>
                    <span className="font-bold text-[#101010]">
                      {formatCurrencyAmount(row.budgetMin, row.currency)} –{' '}
                      {formatCurrencyAmount(row.budgetMax, row.currency)}
                    </span>
                  </div>
                  <p className="text-sm font-extrabold text-[#101010]">{row.title}</p>
                  <p className="text-[#525252]">
                    {row.city?.name || 'City'} · {(row.preferredLocalities ?? []).map((pl) => pl.locality.name).join(', ')}{' '}
                    · Agent: {row.agent?.fullName || row.agentUserId}
                  </p>
                  {row.confidentialDetail ? (
                    <p className="inline-flex items-center gap-1 text-[#991B1B]">
                      <Lock className="h-3 w-3" /> End-Buyer Confidential (Admin Oversight Only):{' '}
                      {row.confidentialDetail.buyerClientName || 'Redacted'} ·{' '}
                      {row.confidentialDetail.buyerFundingNote || 'No funding note'}
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-3">
          {(legacyQuery.data || []).length === 0 ? (
            <EmptyState title="No legacy buyer requirements in queue" description="Legacy requirements appear here." />
          ) : (
            legacyQuery.data?.map((row) => (
              <Card key={row.id}>
                <CardContent className="p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between text-xs">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="dark">{row.referenceCode}</Badge>
                      <Badge tone="info">{row.purpose}</Badge>
                      <Badge tone={row.verificationStatus === 'VERIFIED' ? 'success' : 'warning'}>
                        {row.verificationStatus}
                      </Badge>
                    </div>
                    <p className="text-sm font-extrabold text-[#101010]">
                      {row.preferredPropertyTypes.join(', ')} in {row.city.name} (
                      {formatCurrencyAmount(Number(row.budgetMin), row.currency)} –{' '}
                      {formatCurrencyAmount(Number(row.budgetMax), row.currency)})
                    </p>
                    <p className="text-[#525252]">Agent: {row.submittingAgent.fullName}</p>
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
                      Reject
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
