'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, LockOpen, ShieldCheck } from 'lucide-react';
import { SystemRole } from '@aod/types';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Skeleton } from '@aod/ui';
import { adminApi, useAdminStore } from '@/lib/admin-store';

export default function AdminSecurityAuditPage() {
  const queryClient = useQueryClient();
  const { user } = useAdminStore();
  const isSuperAdmin = Boolean(user?.roles?.includes(SystemRole.SUPER_ADMIN));

  const policyQuery = useQuery({
    queryKey: ['admin-clean-core-disclosure-policy'],
    queryFn: async () => (await adminApi.core.admin.getDisclosurePolicy()).data,
  });

  const auditLogsQuery = useQuery({
    queryKey: ['admin-clean-core-disclosure-audit-logs'],
    queryFn: async () => (await adminApi.core.admin.listAuditLogs()).data,
  });

  const togglePolicyMutation = useMutation({
    mutationFn: async (unlock: boolean) =>
      (
        await adminApi.core.admin.updateDisclosurePolicy(
          unlock
            ? {
                stage3ApprovedByClient: true,
                activeMode: 'MUTUAL_CONFIRMATION',
              }
            : {
                stage3ApprovedByClient: false,
                activeMode: 'LOCKED_PENDING_CLIENT_POLICY',
              },
        )
      ).data,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-clean-core-disclosure-policy'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-clean-core-overview'] });
    },
  });

  const policy = policyQuery.data;
  const events = auditLogsQuery.data ?? [];
  const policyNotes = (policy?.notes || '')
    .replace(/\bStage 3\b/gi, 'Confidential')
    .trim();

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
        <Card
          className={
            policy.isStage3Locked
              ? 'border-[#FCA5A5] bg-[#FEF2F2]'
              : 'border-[#BBF7D0] bg-[#ECFDF5]'
          }
        >
          <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 text-xs">
            <div className={policy.isStage3Locked ? 'space-y-1.5 text-[#7F1D1D]' : 'space-y-1.5 text-[#166534]'}>
              <div className="flex flex-wrap items-center gap-2">
                {policy.isStage3Locked ? (
                  <Lock className="h-4 w-4 shrink-0 text-[#991B1B]" />
                ) : (
                  <LockOpen className="h-4 w-4 shrink-0 text-[#15803D]" />
                )}
                <span className={`text-sm font-extrabold ${policy.isStage3Locked ? 'text-[#991B1B]' : 'text-[#15803D]'}`}>
                  {policy.policyCode} · {policy.activeMode}
                </span>
                <Badge tone={policy.isStage3Locked ? 'red' : 'success'}>
                  {policy.isStage3Locked ? 'CONFIDENTIAL VAULT STRICTLY LOCKED' : 'AUTHORIZED · MUTUAL CONFIRMATION'}
                </Badge>
              </div>
              <p>
                {policyNotes ||
                  (policy.isStage3Locked
                    ? 'Full disclosure remains locked pending explicit client specification approval.'
                    : 'Confidential details are authorized for mutual partner confirmation.')}
              </p>
            </div>
            <div className="flex flex-col items-start sm:items-end gap-2 shrink-0">
              <div className={`text-[11px] sm:text-right ${policy.isStage3Locked ? 'text-[#7F1D1D]' : 'text-[#166534]'}`}>
                <p>Client Approved: {String(policy.stage3ApprovedByClient)}</p>
                <p>Updated: {new Date(policy.updatedAt).toLocaleString()}</p>
              </div>
              {isSuperAdmin ? (
                <Button
                  type="button"
                  size="sm"
                  variant={policy.isStage3Locked ? 'primary' : 'outline'}
                  loading={togglePolicyMutation.isPending}
                  onClick={() => togglePolicyMutation.mutate(policy.isStage3Locked)}
                >
                  {policy.isStage3Locked ? 'Authorize & Unlock Policy' : 'Lock Confidential Vault'}
                </Button>
              ) : null}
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
