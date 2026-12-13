'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, MessageSquare, RefreshCw, Search } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Input, Skeleton } from '@aod/ui';
import { CollaborationChat } from '@/components/core/collaboration-chat';
import { statusBadgeTone } from '@/components/core/status-helpers';
import { businessApi, useBusinessStore } from '@/lib/business-store';

export default function BusinessMessagesPage() {
  const { user, accessToken } = useBusinessStore();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState('');
  const [mobilePane, setMobilePane] = React.useState<'list' | 'chat'>('list');
  const [actionNotice, setActionNotice] = React.useState<{ ok?: string; err?: string }>({});

  React.useEffect(() => {
    const paramId = new URLSearchParams(window.location.search).get('conversationId');
    if (paramId) setSelectedId(paramId);
  }, []);

  const conversationsQuery = useQuery({
    queryKey: ['core-messaging-conversations', user?.id],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.messaging.listConversations()).data,
  });

  const collaborationsQuery = useQuery({
    queryKey: ['core-collaborations-mine', user?.id],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.collaborations.listMine()).data,
  });

  const matchByCollabId = React.useMemo(() => {
    const map = new Map<string, NonNullable<typeof collaborationsQuery.data>['matches'][number]>();
    for (const m of collaborationsQuery.data?.matches ?? []) {
      if (m.collaboration?.id) {
        map.set(m.collaboration.id, m);
      }
    }
    return map;
  }, [collaborationsQuery.data]);

  const notAFitMutation = useMutation({
    mutationFn: async (matchId: string) =>
      (
        await businessApi.core.collaborations.notAFitAndRematch(matchId, {
          reason: 'Deal did not set after communication — moved to next match',
        })
      ).data,
    onSuccess: (res) => {
      setActionNotice({
        ok:
          res.newInventoryMatchCreated || res.newRequirementMatchCreated
            ? 'Match closed without fulfilling needs. System automatically matched you with the next compatible profile!'
            : 'Match closed without fulfilling needs. System will match you as soon as the next compatible profile is available.',
      });
      void queryClient.invalidateQueries({ queryKey: ['core-collaborations-mine'] });
      void queryClient.invalidateQueries({ queryKey: ['core-messaging-conversations'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
    },
    onError: (err) => {
      setActionNotice({ err: err instanceof Error ? err.message : 'Unable to close match' });
    },
  });

  const completeMutation = useMutation({
    mutationFn: async (matchId: string) =>
      (await businessApi.core.collaborations.completeDeal(matchId)).data,
    onSuccess: () => {
      setActionNotice({ ok: 'Deal marked as completed & fulfilled!' });
      void queryClient.invalidateQueries({ queryKey: ['core-collaborations-mine'] });
      void queryClient.invalidateQueries({ queryKey: ['core-messaging-conversations'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
    },
    onError: (err) => {
      setActionNotice({ err: err instanceof Error ? err.message : 'Unable to complete deal' });
    },
  });

  const filtered = React.useMemo(() => {
    const list = (conversationsQuery.data ?? []).filter((c) => {
      if (!c.collaborationId) return true;
      const match = matchByCollabId.get(c.collaborationId);
      if (!match) return true;
      return Boolean(match.interestState?.myInterestedAt);
    });
    const term = search.trim().toLowerCase();
    if (!term) return list;
    return list.filter((c) =>
      `${c.counterpart.fullName} ${c.context.inventory.approxAreaLabel}`
        .toLowerCase()
        .includes(term),
    );
  }, [conversationsQuery.data, matchByCollabId, search]);

  React.useEffect(() => {
    if (filtered.length > 0 && !filtered.some((c) => c.id === selectedId)) {
      setSelectedId(filtered[0]?.id ?? null);
    } else if (filtered.length === 0) {
      setSelectedId(null);
    }
  }, [filtered, selectedId]);

  const activeConv = filtered.find((c) => c.id === selectedId) ?? filtered[0] ?? null;
  const activeMatch = activeConv?.collaborationId
    ? matchByCollabId.get(activeConv.collaborationId) ?? null
    : null;
  const isActiveMatchOpen =
    Boolean(activeMatch) &&
    activeMatch?.status === 'STAGE2_ACCEPTED' &&
    activeMatch?.collaboration?.status === 'ACTIVE';
  const activeBothInterested = Boolean(activeMatch?.interestState?.dealConfirmedAt);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-[#DC2626]">
            Workspace / Partner Messages
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#101010]">Matched Agent Messages</h1>
          <p className="mt-1 text-xs text-[#525252]">
            Communicate directly with your system-matched partner agents after marking Interested.
          </p>
        </div>
      </div>

      {actionNotice.ok ? (
        <div className="rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] p-3 text-xs text-[#15803D]" role="status">
          {actionNotice.ok}
        </div>
      ) : null}
      {actionNotice.err ? (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEE2E2] p-3 text-xs text-[#991B1B]" role="alert">
          {actionNotice.err}
        </div>
      ) : null}

      {conversationsQuery.isLoading ? (
        <Skeleton className="h-[540px] w-full" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="h-8 w-8 text-[#DC2626]" />}
          title="No Conversations Yet"
          description="Add Sell Inventory or Buyer Requirements. When the system finds a match, a conversation opens here automatically."
          action={
            <Link href="/workspace/matches">
              <Button size="sm">View Agent Matches</Button>
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:h-[calc(100vh-195px)] lg:min-h-[540px] lg:max-h-[820px]">
          {/* Full-height left conversation sidebar */}
          <Card className={`lg:col-span-4 flex flex-col h-[520px] lg:h-full min-h-0 overflow-hidden ${mobilePane === 'list' ? 'flex' : 'hidden lg:flex'}`}>
            <div className="shrink-0 border-b border-[#E5E5E5] p-3 bg-white">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#616161]" />
                <Input
                  aria-label="Filter collaboration threads"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search partner or mandate..."
                  className="pl-8 h-9 text-xs bg-[#F8F8F8]"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {filtered.map((conv) => {
                const active = activeConv?.id === conv.id;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(conv.id);
                      setMobilePane('chat');
                    }}
                    className={`w-full text-left py-3 px-3 rounded-xl border transition-colors ${active
                        ? 'bg-[#FEF2F2] border-[#FECACA]'
                        : 'border-transparent hover:bg-[#FAFAFA]'
                      }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#101010] truncate">
                        {conv.counterpart.fullName}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {(conv.unreadCount ?? 0) > 0 ? (
                          <Badge tone="red">{conv.unreadCount} new</Badge>
                        ) : null}
                        <Badge tone={statusBadgeTone(conv.collaborationStatus)}>
                          {conv.collaborationId
                            ? conv.collaborationStatus === 'CANCELLED'
                              ? 'Closed'
                              : 'System Match'
                            : 'Direct Chat'}
                        </Badge>
                      </div>
                    </div>
                    <p className="mt-1 text-[11px] font-medium text-[#262626] truncate">
                      {conv.collaborationId
                        ? `Match · ${conv.context.inventory.approxAreaLabel}`
                        : 'Direct Agent Discussion'}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#525252] truncate">
                      {conv.lastMessage ? conv.lastMessage.body : conv.context.inventory.approxAreaLabel}
                    </p>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Full-height right chat thread */}
          <div className={`lg:col-span-8 flex flex-col h-[540px] lg:h-full min-h-0 ${mobilePane === 'chat' ? 'flex' : 'hidden lg:flex'}`}>
            <div className="mb-2 flex items-center justify-between lg:hidden">
              <Button type="button" size="sm" variant="outline" onClick={() => setMobilePane('list')}>
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to conversations
              </Button>
            </div>
            <CollaborationChat
              conversationId={activeConv?.id ?? null}
              fullHeight
              className="flex-1 min-h-0"
              headerTitle={activeConv?.counterpart.fullName}
              headerAction={
                activeConv?.collaborationId ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {isActiveMatchOpen && activeMatch && activeBothInterested ? (
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={completeMutation.isPending}
                        onClick={() => completeMutation.mutate(activeMatch.id)}
                      >
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Deal Completed
                      </Button>
                    ) : null}
                    {isActiveMatchOpen && activeMatch ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={notAFitMutation.isPending}
                        onClick={() => notAFitMutation.mutate(activeMatch.id)}
                      >
                        <RefreshCw className="mr-1 h-3.5 w-3.5" /> Deal Not Set — Next Match
                      </Button>
                    ) : null}
                    <Link href="/workspace/matches">
                      <Button size="sm" variant="outline">
                        Matches
                      </Button>
                    </Link>
                  </div>
                ) : null
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}
