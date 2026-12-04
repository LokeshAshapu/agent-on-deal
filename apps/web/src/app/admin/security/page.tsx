'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Lock, ShieldCheck } from 'lucide-react';
import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState, Skeleton } from '@aod/ui';
import { adminApi } from '@/lib/admin-store';

export default function AdminSecurityAuditPage() {
  const policyQuery = useQuery({
    queryKey: ['admin-clean-core-disclosure-policy'],
    queryFn: async () => (await adminApi.core.admin.getDisclosurePolicy()).data,
  });

  const auditLogsQuery = useQuery({
    queryKey: ['admin-clean-core-disclosure-audit-logs'],
    queryFn: async () => (await adminApi.core.admin.listAuditLogs()).data,
  });

  const policy = policyQuery.data;
  const events = auditLogsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-widest text-[#525252]">
          Administration / Disclosure Governance &amp; Security
        </p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#101010]">
          Confidential Policy &amp; Disclosure Audit Logs
        </h1>
        <p className="mt-1 text-xs text-[#525252]">
          Real-time Clean Core disclosure enforcement state and immutable audit trail of all disclosure access and
          blocked full-disclosure unlock attempts.
        </p>
      </div>

      {policyQuery.isLoading ? (
        <Skeleton className="h-28 w-full" />
      ) : policy ? (
        <Card className="border-[#FCA5A5] bg-[#FEF2F2]">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5 text-xs">
            <div className="space-y-1 text-[#7F1D1D]">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-[#991B1B]" />
                <span className="text-sm font-extrabold text-[#991B1B]">
                  {policy.policyCode} · {policy.activeMode}
                </span>
                <Badge tone="red">{policy.isStage3Locked ? 'CONFIDENTIAL VAULT STRICTLY LOCKED' : 'UNLOCKED'}</Badge>
              </div>
              <p>{policy.notes || 'Full disclosure remains locked pending explicit client specification approval.'}</p>
            </div>
            <div className="text-right text-[11px] text-[#7F1D1D]">
              <p>Client Approved: {String(policy.stage3ApprovedByClient)}</p>
              <p>Updated: {new Date(policy.updatedAt).toLocaleString()}</p>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-[#991B1B]" />
            Immutable Disclosure Audit Events ({events.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {auditLogsQuery.isLoading ? (
            <Skeleton className="h-44 w-full" />
          ) : events.length === 0 ? (
            <EmptyState
              title="No Disclosure Audit Events Logged Yet"
              description="Collaboration unlocks and denied full-disclosure unlock attempts appear here chronologically."
            />
          ) : (
            <div className="space-y-2 text-xs">
              {events.map((evt) => (
                <div
                  key={evt.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E6E6E6] p-3"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={evt.allowed ? 'success' : 'red'}>
                        {evt.allowed ? 'ALLOWED' : 'DENIED'}
                      </Badge>
                      <span className="font-bold text-[#101010]">{evt.eventType}</span>
                      <span className="text-[#525252]">
                        {evt.actor?.fullName || evt.actorUserId} ({evt.actor?.email || 'actor'})
                      </span>
                    </div>
                    <p className="text-[#525252]">
                      Requested: <strong>{evt.requestedStage}</strong> · Effective:{' '}
                      <strong>{evt.effectiveStage}</strong> · {evt.reason}
                    </p>
                  </div>
                  <span className="text-[11px] text-[#525252]">
                    {new Date(evt.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
