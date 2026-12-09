'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, MessageSquare, Search } from 'lucide-react';
import { Badge, Button, Card, CardContent, EmptyState, Input, SegmentedTabs, Skeleton } from '@aod/ui';
import { CollaborationChat } from '@/components/core/collaboration-chat';
import { statusBadgeTone } from '@/components/core/status-helpers';
import { businessApi, useBusinessStore } from '@/lib/business-store';

export default function BusinessMessagesPage() {
  const { user, accessToken } = useBusinessStore();
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [threadScope, setThreadScope] = React.useState<'DIRECT' | 'DISCLOSURE'>('DIRECT');
  const [search, setSearch] = React.useState('');
  const [mobilePane, setMobilePane] = React.useState<'list' | 'chat'>('list');

  React.useEffect(() => {
    const paramId = new URLSearchParams(window.location.search).get('conversationId');
    if (paramId) setSelectedId(paramId);
  }, []);

  const conversationsQuery = useQuery({
    queryKey: ['core-messaging-conversations', user?.id],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.messaging.listConversations()).data,
  });

  const directCount = React.useMemo(
    () => (conversationsQuery.data ?? []).filter((c) => !c.collaborationId).length,
    [conversationsQuery.data],
  );
  const disclosureCount = React.useMemo(
    () => (conversationsQuery.data ?? []).filter((c) => Boolean(c.collaborationId)).length,
    [conversationsQuery.data],
  );

  React.useEffect(() => {
    const list = conversationsQuery.data ?? [];
    if (!selectedId || list.length === 0) return;
    const target = list.find((c) => c.id === selectedId);
    if (target) {
      setThreadScope(target.collaborationId ? 'DISCLOSURE' : 'DIRECT');
    }
  }, [conversationsQuery.data, selectedId]);

  const filtered = React.useMemo(() => {
    const list = (conversationsQuery.data ?? []).filter((c) =>
      threadScope === 'DISCLOSURE' ? Boolean(c.collaborationId) : !c.collaborationId,
    );
    const term = search.trim().toLowerCase();
    if (!term) return list;
    return list.filter((c) =>
      `${c.counterpart.fullName} ${c.context.inventory.title} ${c.context.requirement.title} ${c.context.inventory.approxAreaLabel}`
        .toLowerCase()
        .includes(term),
    );
  }, [conversationsQuery.data, search, threadScope]);

  React.useEffect(() => {
    if (filtered.length > 0 && !filtered.some((c) => c.id === selectedId)) {
      setSelectedId(filtered[0]?.id ?? null);
    } else if (filtered.length === 0) {
      setSelectedId(null);
    }
  }, [filtered, selectedId]);

  const activeConv = filtered.find((c) => c.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-[#DC2626]">
            Workspace / Partner Messages
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#101010]">Partner &amp; Match Messages</h1>
          <p className="mt-1 text-xs text-[#525252]">
            Communicate directly with verified agents or discuss system-matched deals.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedTabs
            value={threadScope}
            onChange={(v) => setThreadScope(v as 'DIRECT' | 'DISCLOSURE')}
            items={[
              { id: 'DIRECT', label: `Direct Chats (${directCount})` },
              { id: 'DISCLOSURE', label: `Match Threads (${disclosureCount})` },
            ]}
          />
        </div>
      </div>

      {conversationsQuery.isLoading ? (
        <Skeleton className="h-[540px] w-full" />
      ) : (conversationsQuery.data ?? []).length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="h-8 w-8 text-[#DC2626]" />}
          title="No Conversations Yet"
          description="Message any partner agent directly from the Partner Directory, or add Sell Inventory / Buyer Requirements for automatic system matching."
          action={
            <Link href="/workspace/directory">
              <Button size="sm">Open Partner Directory</Button>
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
                  <Link href={`/workspace/collaborations/${activeConv.collaborationId}`}>
                    <Button size="sm" variant="outline">
                      Disclosure Workspace
                    </Button>
                  </Link>
                ) : null
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}
