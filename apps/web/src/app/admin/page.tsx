'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, Building2, FileSearch, Handshake, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, KpiMetricCard, Skeleton } from '@aod/ui';
import { adminApi } from '@/lib/admin-store';

export default function AdminOverviewPage() {
  const overviewQuery = useQuery({
    queryKey: ['admin-clean-core-overview'],
    queryFn: async () => (await adminApi.core.admin.getOverview()).data,
  });

  const data = overviewQuery.data;

  const totalAgents = React.useMemo(() => {
    if (!data) return 0;
    return Object.values(data.agentsByApproval).reduce((sum, n) => sum + n, 0);
  }, [data]);

  const totalInventory = React.useMemo(() => {
    if (!data) return 0;
    return Object.values(data.inventoryByStatus).reduce((sum, n) => sum + n, 0);
  }, [data]);

  const totalRequirements = React.useMemo(() => {
    if (!data) return 0;
    return Object.values(data.requirementsByStatus).reduce((sum, n) => sum + n, 0);
  }, [data]);

  const pendingAgentsCount = (data?.agentsByApproval.PENDING ?? 0) + (data?.agentsByApproval.UNDER_REVIEW ?? 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-[#525252]">
            Administration / Operations Overview
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#101010]">
            Agent-to-Agent Operations
          </h1>
          <p className="mt-1 text-xs text-[#525252]">
            Authoritative Clean Core governance across agent verification, sell inventory, buyer requirements, and
            confidential disclosure lock enforcement.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <Link href="/admin/security">
            <Button size="sm" variant="outline">
              Disclosure Audit
            </Button>
          </Link>
          <Link href="/admin/agents">
            <Button size="sm">Review Agent Applications</Button>
          </Link>
        </div>
      </div>

      {overviewQuery.isLoading ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : overviewQuery.error ? (
        <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs text-[#991B1B]" role="alert">
          {overviewQuery.error instanceof Error ? overviewQuery.error.message : 'Unable to load Clean Core overview'}
        </div>
      ) : data ? (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <KpiMetricCard
              label="Clean Core agents"
              value={totalAgents}
              hint={`${pendingAgentsCount} awaiting review · ${data.agentsByApproval.APPROVED ?? 0} approved`}
              highlightHint={pendingAgentsCount > 0}
              icon={<BadgeCheck className="h-4 w-4 text-[#DC2626]" />}
            />
            <KpiMetricCard
              label="Sell inventory"
              value={totalInventory}
              hint={`${data.inventoryByStatus.OPEN_FOR_MATCHING ?? 0} open for matching`}
              icon={<Building2 className="h-4 w-4 text-[#DC2626]" />}
            />
            <KpiMetricCard
              label="Buyer requirements"
              value={totalRequirements}
              hint={`${data.requirementsByStatus.OPEN_FOR_MATCHING ?? 0} open requirements`}
              icon={<FileSearch className="h-4 w-4 text-[#DC2626]" />}
            />
            <KpiMetricCard
              label="Active collaborations"
              value={data.collaborationsCount}
              hint="Mutual B2B threads"
              icon={<Handshake className="h-4 w-4 text-[#DC2626]" />}
            />
            <KpiMetricCard
              label="Disclosure audits"
              value={data.disclosureAuditEventsCount}
              hint="Immutable disclosure audit log"
              icon={<ShieldAlert className="h-4 w-4 text-[#DC2626]" />}
            />
          </div>

          {/* Reference OperationsOverview 7/5 Queue Table + Priority/Policy Card */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle>Review queues</CardTitle>
                <p className="text-xs text-[#525252]">Authoritative Clean Core queues requiring administrator verification</p>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E5E5E5] bg-[#F8F8F8] text-[10px] font-semibold uppercase tracking-wider text-[#525252]">
                      <tr>
                        <th className="py-2.5 px-5">Queue</th>
                        <th className="py-2.5 px-4">Active / Total</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F1F1]">
                      {[
                        {
                          name: 'Agent identity & RERA verification',
                          count: `${pendingAgentsCount} pending / ${totalAgents}`,
                          status: pendingAgentsCount > 0 ? 'Attention' : 'Clear',
                          href: '/admin/agents',
                          action: 'Review queue',
                        },
                        {
                          name: 'Clean Core sell inventory QC',
                          count: `${data.inventoryByStatus.OPEN_FOR_MATCHING ?? 0} open / ${totalInventory}`,
                          status: 'Authoritative',
                          href: '/admin/enquiries-review',
                          action: 'Inspect',
                        },
                        {
                          name: 'Buyer requirement monitoring',
                          count: `${data.requirementsByStatus.OPEN_FOR_MATCHING ?? 0} open / ${totalRequirements}`,
                          status: 'Active',
                          href: '/admin/requirements-review',
                          action: 'Monitor',
                        },
                        {
                          name: 'Disclosure & confidential policy audits',
                          count: `${data.disclosureAuditEventsCount} logged events`,
                          status: data.stage3Policy.isStage3Locked ? 'Vault Locked' : 'Unlocked',
                          href: '/admin/security',
                          action: 'Audit log',
                        },
                      ].map((q) => (
                        <tr key={q.name} className="hover:bg-[#FAFAFA] transition-colors">
                          <td className="py-3.5 px-5 font-bold text-[#101010]">{q.name}</td>
                          <td className="py-3.5 px-4 text-[#525252] tabular-nums">{q.count}</td>
                          <td className="py-3.5 px-4">
                            <Badge tone={q.status === 'Attention' || q.status === 'Vault Locked' ? 'red' : 'success'}>
                              {q.status}
                            </Badge>
                          </td>
                          <td className="py-3.5 px-5 text-right">
                            <Link href={q.href} className="font-semibold text-[#DC2626] hover:underline">
                              {q.action}
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  {data.stage3Policy.isStage3Locked ? (
                    <Lock className="h-4 w-4 text-[#DC2626]" />
                  ) : (
                    <ShieldCheck className="h-4 w-4 text-[#16A34A]" />
                  )}
                  Confidential Disclosure Policy
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div
                  className={`rounded-xl border p-4 space-y-2 ${
                    data.stage3Policy.isStage3Locked
                      ? 'border-[#FECACA] bg-[#FEF2F2]'
                      : 'border-[#BBF7D0] bg-[#ECFDF5]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone={data.stage3Policy.isStage3Locked ? 'red' : 'success'}>
                      {data.stage3Policy.isStage3Locked
                        ? 'Platform Policy · Strictly Locked'
                        : 'Platform Policy · Approved'}
                    </Badge>
                  </div>
                  <p
                    className={`text-sm font-bold ${
                      data.stage3Policy.isStage3Locked ? 'text-[#991B1B]' : 'text-[#14532D]'
                    }`}
                  >
                    {data.stage3Policy.isStage3Locked
                      ? 'Exact addresses, GPS pins & client identities stay isolated.'
                      : 'Confidential details unlock upon selling agent approval.'}
                  </p>
                  <p
                    className={`leading-relaxed ${
                      data.stage3Policy.isStage3Locked ? 'text-[#7F1D1D]' : 'text-[#166534]'
                    }`}
                  >
                    {(data.stage3Policy.notes || '')
                      .replace(/\bStage 3\b/gi, 'Confidential')
                      .trim() ||
                      (data.stage3Policy.isStage3Locked
                        ? 'Full disclosure remains unapproved by client specification. All unlock attempts return HTTP 403 and log immutable audit events.'
                        : 'Exact address, coordinates, and private documents are shared only after explicit selling agent approval and logged in the audit trail.')}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link href="/admin/security">
                    <Button size="sm">Inspect Disclosure Audit Log ({data.disclosureAuditEventsCount})</Button>
                  </Link>
                  <Link href="/admin/matching">
                    <Button size="sm" variant="outline">
                      Matching Config
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Agents by Clean Core Approval</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {Object.entries(data.agentsByApproval).map(([status, count]) => (
                  <div key={status} className="flex items-center justify-between border-b border-[#F1F1F1] pb-2">
                    <span className="font-medium text-[#101010]">{status.replace(/_/g, ' ')}</span>
                    <Badge tone={status === 'APPROVED' ? 'success' : status === 'REJECTED' ? 'red' : 'warning'}>
                      {count}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Inventory Moderation Status</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {Object.entries(data.inventoryByStatus).map(([status, count]) => (
                  <div key={status} className="flex items-center justify-between border-b border-[#F1F1F1] pb-2">
                    <span className="font-medium text-[#101010]">{status.replace(/_/g, ' ')}</span>
                    <Badge tone={status === 'OPEN_FOR_MATCHING' ? 'success' : 'neutral'}>{count}</Badge>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Requirements Pipeline Status</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {Object.entries(data.requirementsByStatus).map(([status, count]) => (
                  <div key={status} className="flex items-center justify-between border-b border-[#F1F1F1] pb-2">
                    <span className="font-medium text-[#101010]">{status.replace(/_/g, ' ')}</span>
                    <Badge tone={status === 'OPEN_FOR_MATCHING' ? 'success' : 'neutral'}>{count}</Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}
