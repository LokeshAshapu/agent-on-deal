'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  BadgeCheck,
  Bell,
  Building2,
  FileSearch,
  GitCompare,
  Handshake,
  MessageSquare,
  ShieldAlert,
  Users,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  KpiMetricCard,
  ScoreMeterBar,
  Skeleton,
} from '@aod/ui';
import { formatCurrencyAmount } from '@aod/design-system';
import { CoreNotificationBanner } from '@/components/core/notification-banner';
import { formatEnumLabel, statusBadgeTone } from '@/components/core/status-helpers';
import { businessApi, useBusinessStore } from '@/lib/business-store';

export default function BusinessOverviewPage() {
  const { user, accessToken } = useBusinessStore();

  const dashboardQuery = useQuery({
    queryKey: ['core-agent-dashboard', user?.id],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.agents.getDashboard()).data,
  });

  const data = dashboardQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-[#DC2626]">
            Workspace / Command Center
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#101010]">Agent Command Center</h1>
          <p className="mt-1 text-xs text-[#525252]">
            Agent-to-Agent Workspace · Manage your Sell Inventory mandates and Buyer Requirements from one
            unified account
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <Link href="/workspace/profile">
            <Button variant="outline" size="sm">
              <BadgeCheck className="h-3.5 w-3.5" />
              Profile & Verification
            </Button>
          </Link>
          <Link href="/workspace/requirements">
            <Button variant="outline" size="sm">
              + Buyer Requirement
            </Button>
          </Link>
          <Link href="/workspace/inventory">
            <Button size="sm">+ Add Sell Inventory</Button>
          </Link>
        </div>
      </div>

      <CoreNotificationBanner />

      {dashboardQuery.isLoading ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : dashboardQuery.error ? (
        <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs text-[#991B1B]" role="alert">
          Failed to load Clean Core Command Center:{' '}
          {dashboardQuery.error instanceof Error ? dashboardQuery.error.message : 'Unknown error'}
        </div>
      ) : data ? (
        <div className="space-y-6">
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold tracking-tight text-[#101010]">{data.agent.fullName}</span>
                  <Badge tone={statusBadgeTone(data.agent.approvalStatus)}>
                    Approval: {formatEnumLabel(data.agent.approvalStatus)}
                  </Badge>
                  <Badge tone={statusBadgeTone(data.agent.verificationStatus)}>
                    Verification: {formatEnumLabel(data.agent.verificationStatus)}
                  </Badge>
                  <Badge tone={statusBadgeTone(data.agent.accountStatus)}>
                    Account: {formatEnumLabel(data.agent.accountStatus)}
                  </Badge>
                </div>
                <p className="text-xs text-[#525252]">
                  {data.agent.primaryCity ? `Primary Market: ${data.agent.primaryCity.name} · ` : ''}
                  {data.agent.email}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={data.capabilities.sellInventoryEnabled ? 'success' : 'warning'}>
                  Sell Inventory: {data.capabilities.sellInventoryEnabled ? 'Enabled' : 'Approval Required'}
                </Badge>
                <Badge tone={data.capabilities.buyRequirementsEnabled ? 'success' : 'warning'}>
                  Buy Requirements: {data.capabilities.buyRequirementsEnabled ? 'Enabled' : 'Approval Required'}
                </Badge>
              </div>
            </CardContent>
          </Card>

          {!data.agent.canOperateInventoryAndRequirements ? (
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-5 text-xs text-[#92400E]"
              role="status"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-bold">Admin Approval Required Before Publishing Inventory or Requirements</p>
                  <p className="mt-0.5">
                    Complete your unified agent profile and submit your RERA Certificate / Government ID on Profile &
                    Verification. Clean Core approval unlocks both Seller & Buyer roles simultaneously.
                  </p>
                </div>
              </div>
              <Link href="/workspace/profile">
                <Button size="sm">Complete Profile & Verification</Button>
              </Link>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <KpiMetricCard
              label="Sell inventory"
              value={data.metrics.inventoryTotal}
              hint={`${data.metrics.inventoryByStatus.OPEN_FOR_MATCHING ?? 0} open for matching`}
              icon={<Building2 className="h-4 w-4 text-[#DC2626]" />}
            />
            <KpiMetricCard
              label="Buyer requirements"
              value={data.metrics.requirementsTotal}
              hint={`${data.metrics.requirementsByStatus.OPEN_FOR_MATCHING ?? 0} actively matching`}
              icon={<FileSearch className="h-4 w-4 text-[#DC2626]" />}
            />
            <KpiMetricCard
              label="Incoming matches"
              value={data.metrics.pendingIncomingMatchesCount}
              hint="Awaiting your response"
              highlightHint={data.metrics.pendingIncomingMatchesCount > 0}
              icon={<GitCompare className="h-4 w-4 text-[#DC2626]" />}
            />
            <KpiMetricCard
              label="Active collaborations"
              value={data.metrics.activeCollaborationsCount}
              hint="Partner threads"
              icon={<Handshake className="h-4 w-4 text-[#DC2626]" />}
            />
            <KpiMetricCard
              label="Unread alerts"
              value={data.metrics.unreadNotifications}
              hint="Account & match events"
              highlightHint={data.metrics.unreadNotifications > 0}
              icon={<Bell className="h-4 w-4 text-[#DC2626]" />}
            />
          </div>

          {/* Reference 27-Agent Overview asymmetric 8/4 + hairline table grid */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-8">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Recent sell inventory</CardTitle>
                  <p className="mt-0.5 text-xs text-[#525252]">Confidential details remain isolated</p>
                </div>
                <Link href="/workspace/inventory" className="text-xs font-semibold text-[#DC2626] hover:underline">
                  View inventory →
                </Link>
              </CardHeader>
              <CardContent className="p-0">
                {data.recentInventory.length === 0 ? (
                  <div className="p-5">
                    <EmptyState
                      title="No Clean Core Inventory Yet"
                      description="Submit verified seller inventory with strict confidential isolation."
                      action={
                        <Link href="/workspace/inventory">
                          <Button size="sm">Add First Property</Button>
                        </Link>
                      }
                    />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E5E5E5] bg-[#F8F8F8] text-[10px] font-semibold uppercase tracking-wider text-[#525252]">
                        <tr>
                          <th className="py-2.5 px-5">Mandate</th>
                          <th className="py-2.5 px-4">Asking price</th>
                          <th className="py-2.5 px-4">Status</th>
                          <th className="py-2.5 px-5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F1F1]">
                        {data.recentInventory.map((item) => (
                          <tr key={item.id} className="hover:bg-[#FAFAFA] transition-colors">
                            <td className="py-3.5 px-5">
                              <p className="font-semibold text-[#101010]">{item.title}</p>
                              <p className="text-[11px] text-[#525252] mt-0.5">
                                {item.approxAreaLabel} · {formatEnumLabel(item.propertyType)}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 font-bold text-[#101010] tabular-nums">
                              {formatCurrencyAmount(item.askingPrice, item.currency)}
                            </td>
                            <td className="py-3.5 px-4">
                              <Badge tone={statusBadgeTone(item.status)}>{formatEnumLabel(item.status)}</Badge>
                            </td>
                            <td className="py-3.5 px-5 text-right">
                              <Link
                                href={`/workspace/matches?inventoryId=${item.id}`}
                                className="font-semibold text-[#DC2626] hover:underline"
                              >
                                Matches
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-4">
              <CardHeader>
                <CardTitle>Network & disclosure health</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <ScoreMeterBar
                  label="Dual-role workspace readiness"
                  score={data.agent.canOperateInventoryAndRequirements ? 100 : 50}
                />
                <div className="divide-y divide-[#F1F1F1]">
                  <div className="py-2.5 flex items-center justify-between">
                    <span className="text-[#525252]">Open inventory mandates</span>
                    <strong className="text-[#101010] tabular-nums">
                      {data.metrics.inventoryByStatus.OPEN_FOR_MATCHING ?? 0}
                    </strong>
                  </div>
                  <div className="py-2.5 flex items-center justify-between">
                    <span className="text-[#525252]">Open buyer briefs</span>
                    <strong className="text-[#101010] tabular-nums">
                      {data.metrics.requirementsByStatus.OPEN_FOR_MATCHING ?? 0}
                    </strong>
                  </div>
                  <div className="py-2.5 flex items-center justify-between">
                    <span className="text-[#525252]">Confidential details lock</span>
                    <Badge tone="red">Locked (Policy)</Badge>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Link href="/workspace/directory">
                    <Button variant="outline" size="sm" className="w-full">
                      <Users className="h-3.5 w-3.5" /> Directory
                    </Button>
                  </Link>
                  <Link href="/workspace/messages">
                    <Button variant="outline" size="sm" className="w-full">
                      <MessageSquare className="h-3.5 w-3.5" /> Messages
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Recent buyer requirements</CardTitle>
                <p className="mt-0.5 text-xs text-[#525252]">End-buyer client identities stay hidden across all disclosures</p>
              </div>
              <Link href="/workspace/requirements" className="text-xs font-semibold text-[#DC2626] hover:underline">
                Manage requirements →
              </Link>
            </CardHeader>
            <CardContent className="p-0">
              {data.recentRequirements.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    title="No Buyer Requirements Yet"
                    description="Create a structured buyer brief using the same unified agent account."
                    action={
                      <Link href="/workspace/requirements">
                        <Button size="sm">Create Requirement</Button>
                      </Link>
                    }
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E5E5E5] bg-[#F8F8F8] text-[10px] font-semibold uppercase tracking-wider text-[#525252]">
                      <tr>
                        <th className="py-2.5 px-5">Requirement brief</th>
                        <th className="py-2.5 px-4">Budget band</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F1F1]">
                      {data.recentRequirements.map((req) => (
                        <tr key={req.id} className="hover:bg-[#FAFAFA] transition-colors">
                          <td className="py-3.5 px-5">
                            <p className="font-semibold text-[#101010]">{req.title}</p>
                            <p className="text-[11px] text-[#525252] mt-0.5">
                              {req.city.name} · {formatEnumLabel(req.propertyType)}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 font-bold text-[#101010] tabular-nums">
                            {formatCurrencyAmount(req.budgetMin, req.currency)} –{' '}
                            {formatCurrencyAmount(req.budgetMax, req.currency)}
                          </td>
                          <td className="py-3.5 px-4">
                            <Badge tone={statusBadgeTone(req.status)}>{formatEnumLabel(req.status)}</Badge>
                          </td>
                          <td className="py-3.5 px-5 text-right">
                            <Link
                              href={`/workspace/matches?requirementId=${req.id}`}
                              className="font-semibold text-[#DC2626] hover:underline"
                            >
                              Find matches
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
