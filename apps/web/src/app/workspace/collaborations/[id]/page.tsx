'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Lock, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Skeleton } from '@aod/ui';
import { CollaborationChat } from '@/components/core/collaboration-chat';
import { StageComparisonCard } from '@/components/core/stage-comparison-card';
import { formatEnumLabel, statusBadgeTone } from '@/components/core/status-helpers';
import { businessApi, useBusinessStore } from '@/lib/business-store';

export default function BusinessCollaborationDetailPage() {
  const params = useParams<{ id: string }>();
  const collaborationId = params?.id ?? '';
  const { user, accessToken } = useBusinessStore();
  const queryClient = useQueryClient();

  const [unlockNote, setUnlockNote] = React.useState('Testing confidential disclosure approval policy');
  const [stage3AccessNote, setStage3AccessNote] = React.useState('');
  const [stage3ResponseAlert, setStage3ResponseAlert] = React.useState<string | null>(null);

  const viewQuery = useQuery({
    queryKey: ['core-collaboration-disclosure', collaborationId],
    enabled: Boolean(collaborationId && user && accessToken),
    queryFn: async () => (await businessApi.core.disclosure.getCollaborationView(collaborationId)).data,
  });

  const conversationsQuery = useQuery({
    queryKey: ['core-messaging-conversations', user?.id],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.messaging.listConversations()).data,
  });

  const auditLogsQuery = useQuery({
    queryKey: ['core-disclosure-my-audit-logs', user?.id],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.disclosure.listMyAuditLogs()).data,
  });

  const requestStage3Mutation = useMutation({
    mutationFn: async () =>
      (await businessApi.core.disclosure.requestStage3Unlock(collaborationId, unlockNote.trim() || undefined))
        .data,
    onSuccess: () => {
      // Backend keeps Stage 3 permanently locked; this path should never unlock unless client approves a future policy.
      setStage3ResponseAlert('Request processed cleanly.');
      void queryClient.invalidateQueries({ queryKey: ['core-disclosure-my-audit-logs'] });
    },
    onError: (err) => {
      setStage3ResponseAlert(
        err instanceof Error
          ? err.message
          : 'Full disclosure rejected cleanly under active unapproved policy.',
      );
      void queryClient.invalidateQueries({ queryKey: ['core-disclosure-my-audit-logs'] });
    },
  });

  const submitStage3RequestMutation = useMutation({
    mutationFn: async () =>
      (
        await businessApi.core.disclosure.submitStage3AccessRequest(
          collaborationId,
          stage3AccessNote.trim() || undefined,
        )
      ).data,
    onSuccess: () => {
      setStage3AccessNote('');
      setStage3ResponseAlert('Confidential property access request submitted to the selling agent.');
      void queryClient.invalidateQueries({ queryKey: ['core-collaboration-disclosure', collaborationId] });
      void queryClient.invalidateQueries({ queryKey: ['core-disclosure-my-audit-logs'] });
    },
    onError: (err) => {
      setStage3ResponseAlert(err instanceof Error ? err.message : 'Unable to submit confidential access request.');
    },
  });

  const decideStage3RequestMutation = useMutation({
    mutationFn: async ({ requestId, decision }: { requestId: string; decision: 'APPROVE' | 'REJECT' }) =>
      (
        await businessApi.core.disclosure.decideStage3AccessRequest(requestId, {
          decision,
          decisionNote:
            decision === 'APPROVE'
              ? 'Seller agent approved property-specific access.'
              : 'Seller agent declined property-specific access.',
        })
      ).data,
    onSuccess: (_res, vars) => {
      setStage3ResponseAlert(
        vars.decision === 'APPROVE'
          ? 'Confidential property access approved for this collaboration.'
          : 'Confidential property access request rejected.',
      );
      void queryClient.invalidateQueries({ queryKey: ['core-collaboration-disclosure', collaborationId] });
      void queryClient.invalidateQueries({ queryKey: ['core-disclosure-my-audit-logs'] });
    },
    onError: (err) => {
      setStage3ResponseAlert(err instanceof Error ? err.message : 'Unable to record access decision.');
    },
  });

  const data = viewQuery.data;
  const matchingConversation = (conversationsQuery.data ?? []).find(
    (c) => c.collaborationId === collaborationId,
  );
  const collabAuditRows = (auditLogsQuery.data ?? []).filter(
    (row) => row.collaborationId === collaborationId,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/workspace/matches?tab=collaborations"
            className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-[#DC2626] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Agent Matches
          </Link>
          <h1 className="text-3xl font-bold tracking-tight text-[#101010]">
            Partner Collaboration & Disclosure Workspace
          </h1>
          <p className="mt-1 text-xs text-[#525252]">
            Collaboration ID: {collaborationId} · Authoritative backend-enforced disclosure boundary
          </p>
        </div>
        {data ? (
          <Badge tone={statusBadgeTone(data.status)}>{formatEnumLabel(data.status)}</Badge>
        ) : null}
      </div>

      {viewQuery.isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      ) : viewQuery.error ? (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEE2E2] p-4 text-xs text-[#991B1B]" role="alert">
          {viewQuery.error instanceof Error
            ? viewQuery.error.message
            : 'Unable to load collaboration disclosure view'}
        </div>
      ) : data ? (
        <div className="space-y-6">
          <StageComparisonCard inventory={data.inventory} requirement={data.requirement} />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-stretch">
            <CollaborationChat conversationId={matchingConversation?.id ?? null} fullHeight className="min-h-[420px]" />

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  {data.stage3Locked ? (
                    <Lock className="h-4 w-4 text-[#991B1B]" />
                  ) : (
                    <ShieldCheck className="h-4 w-4 text-[#15803D]" />
                  )}
                  Full Property Access &amp; Documents
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div
                  className={
                    data.stage3Locked
                      ? 'rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-[#7F1D1D]'
                      : 'rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] p-3 text-[#14532D]'
                  }
                >
                  <p className="font-bold">
                    {data.stage3Locked ? 'Full Details Protected' : 'Full Details & Documents Unlocked'}
                  </p>
                  <p className="mt-1">
                    {data.stage3Locked
                      ? 'Exact address, coordinates, and property documents unlock once the selling agent approves your access request.'
                      : 'Seller approval is active. Full address, unit details, and uploaded documents are unlocked in the property card above.'}
                  </p>
                </div>

                {data.canSubmitStage3Request ? (
                  <div className="space-y-2 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3">
                    <Label htmlFor="stage3-access-note">Request Full Property Details</Label>
                    <p className="text-[11px] text-[#525252]">
                      Submit an access request to the selling agent to unlock the exact address and documents.
                    </p>
                    <div className="flex gap-2">
                      <Input
                        id="stage3-access-note"
                        value={stage3AccessNote}
                        onChange={(e) => setStage3AccessNote(e.target.value)}
                        placeholder="Buyer pre-qualified; requesting exact site address for viewing..."
                      />
                      <Button
                        type="button"
                        disabled={submitStage3RequestMutation.isPending}
                        onClick={() => submitStage3RequestMutation.mutate()}
                      >
                        {submitStage3RequestMutation.isPending ? 'Submitting...' : 'Request Full Details'}
                      </Button>
                    </div>
                  </div>
                ) : null}

                {(data.stage3Requests ?? []).length > 0 ? (
                  <div className="space-y-2 rounded-lg border border-[#E5E5E5] p-3">
                    <p className="font-semibold text-[#181818]">
                      Property Access Requests ({data.stage3Requests?.length ?? 0})
                    </p>
                    <div className="space-y-2">
                      {(data.stage3Requests ?? []).map((reqItem) => (
                        <div
                          key={reqItem.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#E6E6E6] bg-[#FAFAFA] p-2.5"
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <Badge
                                tone={
                                  reqItem.status === 'SELLER_APPROVED'
                                    ? 'success'
                                    : reqItem.status === 'SELLER_REJECTED'
                                      ? 'red'
                                      : 'warning'
                                }
                              >
                                {formatEnumLabel(reqItem.status)}
                              </Badge>
                              <span className="text-[11px] text-[#525252]">
                                {new Date(reqItem.createdAt).toLocaleString()}
                              </span>
                            </div>
                            {reqItem.requestNote ? (
                              <p className="text-[11px] text-[#262626]">{reqItem.requestNote}</p>
                            ) : null}
                            {reqItem.decisionNote ? (
                              <p className="text-[11px] text-[#525252]">Decision: {reqItem.decisionNote}</p>
                            ) : null}
                          </div>
                          {data.canDecideStage3Requests && reqItem.status === 'PENDING_SELLER_APPROVAL' ? (
                            <div className="flex items-center gap-1.5">
                              <Button
                                size="sm"
                                disabled={decideStage3RequestMutation.isPending}
                                onClick={() =>
                                  decideStage3RequestMutation.mutate({
                                    requestId: reqItem.id,
                                    decision: 'APPROVE',
                                  })
                                }
                              >
                                <Check className="mr-1 h-3.5 w-3.5" /> Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={decideStage3RequestMutation.isPending}
                                onClick={() =>
                                  decideStage3RequestMutation.mutate({
                                    requestId: reqItem.id,
                                    decision: 'REJECT',
                                  })
                                }
                              >
                                <X className="mr-1 h-3.5 w-3.5" /> Reject
                              </Button>
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div className="space-y-2">
                  <Label htmlFor="stage3-audit-note">Audit Verification Note</Label>
                  <div className="flex gap-2">
                    <Input
                      id="stage3-audit-note"
                      value={unlockNote}
                      onChange={(e) => setUnlockNote(e.target.value)}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      disabled={requestStage3Mutation.isPending}
                      onClick={() => requestStage3Mutation.mutate()}
                    >
                      {requestStage3Mutation.isPending ? 'Verifying...' : 'Request Full Disclosure'}
                    </Button>
                  </div>
                </div>

                {stage3ResponseAlert ? (
                  <div
                    className="flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEE2E2] p-3 text-xs text-[#991B1B]"
                    role="alert"
                  >
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{stage3ResponseAlert}</span>
                  </div>
                ) : null}

                <div className="space-y-2 border-t border-[#E6E6E6] pt-3">
                  <p className="font-semibold text-[#181818]">
                    Disclosure Audit Events ({collabAuditRows.length})
                  </p>
                  {collabAuditRows.length === 0 ? (
                    <p className="text-[#616161]">No collaboration audit events recorded yet.</p>
                  ) : (
                    <div className="max-h-48 space-y-2 overflow-y-auto">
                      {collabAuditRows.map((evt) => (
                        <div key={evt.id} className="rounded-md border border-[#E6E6E6] bg-[#F7F7F8] p-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#181818]">{evt.eventType}</span>
                            <Badge tone={evt.allowed ? 'success' : 'red'}>
                              {evt.allowed ? 'ALLOWED' : 'DENIED'}
                            </Badge>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#616161]">
                            Requested {formatEnumLabel(evt.requestedStage)} · Effective{' '}
                            {formatEnumLabel(evt.effectiveStage)} · {evt.reason}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}
