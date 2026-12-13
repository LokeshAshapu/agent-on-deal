'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Check, CheckCircle2, Clock, GitCompare, MessageSquare, RefreshCw, X } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Skeleton,
  buttonVariants,
} from '@aod/ui';
import { formatEnumLabel, statusBadgeTone } from '@/components/core/status-helpers';
import { businessApi, useBusinessStore } from '@/lib/business-store';

export default function BusinessMatchesPage() {
  const { user, accessToken } = useBusinessStore();
  const queryClient = useQueryClient();
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const collaborationsQuery = useQuery({
    queryKey: ['core-collaborations-mine', user?.id],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.collaborations.listMine()).data,
  });

  const respondMutation = useMutation({
    mutationFn: async ({ matchId, decision }: { matchId: string; decision: 'ACCEPT' | 'DECLINE' }) =>
      (await businessApi.core.collaborations.respondToMatch(matchId, { decision })).data,
    onSuccess: (_res, vars) => {
      setErrorMessage(null);
      setStatusMessage(
        vars.decision === 'ACCEPT'
          ? 'Match accepted! You can now exchange messages directly.'
          : 'Match declined.',
      );
      void queryClient.invalidateQueries({ queryKey: ['core-collaborations-mine'] });
      void queryClient.invalidateQueries({ queryKey: ['core-messaging-conversations'] });
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to respond to match');
    },
  });

  const notAFitMutation = useMutation({
    mutationFn: async (matchId: string) =>
      (
        await businessApi.core.collaborations.notAFitAndRematch(matchId, {
          reason: 'Deal did not fit — requested next compatible match',
        })
      ).data,
    onSuccess: (res) => {
      setErrorMessage(null);
      if (res.newInventoryMatchCreated || res.newRequirementMatchCreated) {
        setStatusMessage(
          'Match closed as not a fit. The system automatically found a new compatible match and notified both agents in Messages & Email!',
        );
      } else {
        setStatusMessage(
          'Match closed as not a fit. No other open match is available right now — the system will automatically match and notify you as soon as a compatible listing or requirement is added.',
        );
      }
      void queryClient.invalidateQueries({ queryKey: ['core-collaborations-mine'] });
      void queryClient.invalidateQueries({ queryKey: ['core-messaging-conversations'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to close match and re-match');
    },
  });

  const interestedMutation = useMutation({
    mutationFn: async (matchId: string) =>
      (await businessApi.core.collaborations.markInterested(matchId)).data,
    onSuccess: (res) => {
      setErrorMessage(null);
      setStatusMessage(
        res.bothInterested
          ? 'Both agents confirmed interest! Open Messages to discuss and finalize, or click "Deal Not Set — Find Next Match" if it does not work.'
          : 'Interest recorded! Open Messages is now unlocked. Partner has 2 business days to confirm Interested, or the system will automatically move this match to another agent.',
      );
      void queryClient.invalidateQueries({ queryKey: ['core-collaborations-mine'] });
      void queryClient.invalidateQueries({ queryKey: ['core-messaging-conversations'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['core-inventory-mine'] });
      void queryClient.invalidateQueries({ queryKey: ['core-requirements-mine'] });
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to confirm interest');
    },
  });

  const completeMutation = useMutation({
    mutationFn: async (matchId: string) =>
      (await businessApi.core.collaborations.completeDeal(matchId)).data,
    onSuccess: () => {
      setErrorMessage(null);
      setStatusMessage(
        'Deal marked as completed & fulfilled! Mandate and requirement are now closed from further matching.',
      );
      void queryClient.invalidateQueries({ queryKey: ['core-collaborations-mine'] });
      void queryClient.invalidateQueries({ queryKey: ['core-messaging-conversations'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['core-inventory-mine'] });
      void queryClient.invalidateQueries({ queryKey: ['core-requirements-mine'] });
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to complete deal');
    },
  });

  const matchRows = collaborationsQuery.data?.matches ?? [];
  const activeMatches = React.useMemo(
    () =>
      matchRows.filter(
        (m) =>
          m.status !== 'DECLINED' &&
          m.status !== 'EXPIRED' &&
          m.collaboration?.status !== 'CANCELLED' &&
          m.collaboration?.status !== 'CLOSED',
      ),
    [matchRows],
  );
  const currentMatch = activeMatches[0] ?? null;
  const visibleMatches = currentMatch ? [currentMatch] : [];
  const collabs = collaborationsQuery.data?.collaborations ?? [];
  const collabByMatchId = React.useMemo(() => {
    const map = new Map<string, (typeof collabs)[number]>();
    for (const c of collabs) map.set(c.matchId, c);
    return map;
  }, [collabs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-[#DC2626]">
            Workspace / Internal Auto-Matching
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#101010]">System Agent Matches</h1>
          <p className="mt-1 text-xs text-[#525252]">
            Inventories and buyer briefs stay private. When your Sell Inventory or Buyer Requirement matches another
            agent&apos;s entry, the system pairs you automatically, opens a chat in Messages, and emails both agents.
            If a deal doesn&apos;t work out, click <strong>Not a Fit — Find Next Match</strong> to get paired with the
            next matching agent.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <Link href="/workspace/inventory" className={buttonVariants({ size: 'sm', variant: 'outline' })}>
            My Sell Inventory
          </Link>
          <Link href="/workspace/requirements" className={buttonVariants({ size: 'sm', variant: 'outline' })}>
            My Buyer Requirements
          </Link>
        </div>
      </div>

      {statusMessage ? (
        <div className="rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] p-3 text-xs text-[#15803D]" role="status">
          {statusMessage}
        </div>
      ) : null}

      {errorMessage ? (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEE2E2] p-3 text-xs text-[#991B1B]" role="alert">
          {errorMessage}
        </div>
      ) : null}

      {collaborationsQuery.isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
        </div>
      ) : visibleMatches.length === 0 ? (
        <EmptyState
          icon={<GitCompare className="h-8 w-8 text-[#991B1B]" />}
          title="No Active System Matches"
          description="Add a Sell Inventory mandate or Buyer Requirement. As soon as another agent posts a compatible counterpart, the system will automatically match you, send an email/notification, and open a message thread."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link href="/workspace/inventory" className={buttonVariants({ size: 'sm', variant: 'primary' })}>
                + Add Sell Inventory
              </Link>
              <Link href="/workspace/requirements" className={buttonVariants({ size: 'sm', variant: 'outline' })}>
                + Add Buyer Requirement
              </Link>
            </div>
          }
        />
      ) : (
        <div className="mx-auto w-full max-w-lg space-y-4 py-2">
          {activeMatches.length > 1 ? (
            <p className="text-center text-xs font-medium text-[#525252]">
              Showing <strong>1 of {activeMatches.length}</strong> active matches — respond to proceed to the next match.
            </p>
          ) : null}
          {visibleMatches.map((m) => {
            const collabRecord = m.collaboration ? collabByMatchId.get(m.id) : undefined;
            const conversationId = collabRecord?.conversations?.[0]?.id ?? null;
            const bothInterested = Boolean(m.interestState?.dealConfirmedAt);
            const isDealCompleted = m.collaboration?.status === 'CLOSED';
            const isClosed =
              isDealCompleted ||
              m.status === 'DECLINED' ||
              m.status === 'EXPIRED' ||
              m.collaboration?.status === 'CANCELLED';
            const myInterestedAt = m.interestState?.myInterestedAt ?? null;
            const partnerInterestedAt = m.interestState?.partnerInterestedAt ?? null;
            const interestExpiresAt = m.interestState?.interestExpiresAt ?? null;
            const isMyInventory = collabRecord
              ? collabRecord.inventoryAgentUserId === user?.id
              : m.requestedByUserId === user?.id;

            return (
              <Card key={m.id} className="border-[#E5E5E5] shadow-sm">
                <CardContent className="flex flex-col items-center text-center space-y-5 p-6 sm:p-8">
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]">
                    <Building2 className="h-7 w-7" />
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Badge tone={isDealCompleted ? 'success' : isClosed ? 'neutral' : 'success'}>
                      {isDealCompleted
                        ? 'Deal Completed'
                        : bothInterested
                          ? 'Both Interested · Discuss & Finalize'
                          : m.status === 'EXPIRED'
                            ? 'Expired · Moved to Next Match'
                            : isClosed
                              ? 'Closed · Not a Fit'
                              : 'System Matched'}
                    </Badge>
                    <Badge tone="neutral">Score {m.matchScore}%</Badge>
                    <Badge tone="neutral">
                      {isMyInventory ? 'Your Sell Mandate' : 'Your Buyer Brief'}
                    </Badge>
                  </div>

                  {!isClosed && partnerInterestedAt && !myInterestedAt ? (
                    <Badge tone="warning">
                      <Clock className="mr-1 h-3 w-3" />
                      Partner Interested · Respond by{' '}
                      {interestExpiresAt ? new Date(interestExpiresAt).toLocaleDateString() : '2 business days'}
                    </Badge>
                  ) : null}
                  {!isClosed && myInterestedAt && !partnerInterestedAt ? (
                    <Badge tone="warning">
                      <Clock className="mr-1 h-3 w-3" />
                      You Marked Interested · Partner due by{' '}
                      {interestExpiresAt ? new Date(interestExpiresAt).toLocaleDateString() : '2 business days'}
                    </Badge>
                  ) : null}

                  <div className="space-y-1.5">
                    <h2 className="text-lg font-bold tracking-tight text-[#101010]">
                      {isMyInventory ? m.inventory.title : m.requirement.title}
                    </h2>
                    <p className="text-xs text-[#525252]">
                      Market Area: <span className="font-semibold text-[#101010]">{m.inventory.approxAreaLabel}</span> · Compatibility:{' '}
                      <span className="font-semibold text-[#101010]">{m.matchScore}%</span>
                    </p>
                  </div>

                  {m.matchReasons.length > 0 ? (
                    <div className="flex flex-wrap justify-center gap-1.5">
                      {m.matchReasons.map((reason) => (
                        <Badge key={reason} tone="neutral">
                          {reason}
                        </Badge>
                      ))}
                    </div>
                  ) : null}

                  <div className="w-full space-y-2.5 border-t border-[#E6E6E6] pt-5">
                    {!isClosed && m.awaitingMyResponse && m.status === 'REQUESTED' ? (
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          size="sm"
                          className="w-full"
                          disabled={respondMutation.isPending}
                          onClick={() => respondMutation.mutate({ matchId: m.id, decision: 'ACCEPT' })}
                        >
                          <Check className="mr-1 h-3.5 w-3.5" /> Accept
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="w-full"
                          disabled={respondMutation.isPending}
                          onClick={() => respondMutation.mutate({ matchId: m.id, decision: 'DECLINE' })}
                        >
                          <X className="mr-1 h-3.5 w-3.5" /> Decline
                        </Button>
                      </div>
                    ) : null}

                    {!isClosed && !myInterestedAt && m.status === 'STAGE2_ACCEPTED' ? (
                      <Button
                        size="md"
                        variant="primary"
                        className="w-full"
                        disabled={interestedMutation.isPending}
                        onClick={() => interestedMutation.mutate(m.id)}
                      >
                        <CheckCircle2 className="mr-1.5 h-4 w-4" /> Interested — Confirm Deal
                      </Button>
                    ) : null}

                    {!isClosed && bothInterested ? (
                      <Button
                        size="md"
                        variant="primary"
                        className="w-full"
                        disabled={completeMutation.isPending}
                        onClick={() => completeMutation.mutate(m.id)}
                      >
                        <CheckCircle2 className="mr-1.5 h-4 w-4" /> Mark Deal Completed &amp; Fulfilled
                      </Button>
                    ) : null}

                    <div
                      className={`grid gap-2 ${
                        !isClosed && myInterestedAt ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
                      }`}
                    >
                      {myInterestedAt ? (
                        conversationId ? (
                          <Link
                            href={`/workspace/messages?conversationId=${conversationId}`}
                            className={buttonVariants({
                              size: 'sm',
                              variant: bothInterested ? 'outline' : 'primary',
                              className: 'w-full',
                            })}
                          >
                            <MessageSquare className="mr-1.5 h-3.5 w-3.5" /> Open Messages
                          </Link>
                        ) : (
                          <Link
                            href="/workspace/messages"
                            className={buttonVariants({
                              size: 'sm',
                              variant: bothInterested ? 'outline' : 'primary',
                              className: 'w-full',
                            })}
                          >
                            <MessageSquare className="mr-1.5 h-3.5 w-3.5" /> Messages
                          </Link>
                        )
                      ) : null}

                      {!isClosed ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="w-full"
                          disabled={notAFitMutation.isPending}
                          onClick={() =>
                            notAFitMutation.mutate(m.id)
                          }
                        >
                          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />{' '}
                          {myInterestedAt ? 'Deal Not Set — Find Next Match' : 'Not a Fit — Find Next Match'}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
