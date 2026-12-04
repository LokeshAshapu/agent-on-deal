'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquare, Send } from 'lucide-react';
import { createRealtimeSocket } from '@aod/api-client';
import { Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Input, Skeleton } from '@aod/ui';
import { businessApi, useBusinessStore } from '@/lib/business-store';

export function CollaborationChat({
  conversationId,
  fullHeight = false,
  className = '',
  headerTitle,
  headerAction,
}: {
  conversationId: string | null;
  fullHeight?: boolean;
  className?: string;
  headerTitle?: string;
  headerAction?: React.ReactNode;
}) {
  const { user, accessToken } = useBusinessStore();
  const queryClient = useQueryClient();
  const [draft, setDraft] = React.useState('');
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const messagesEndRef = React.useRef<HTMLDivElement | null>(null);

  const messagesQuery = useQuery({
    queryKey: ['core-collaboration-messages', conversationId],
    enabled: Boolean(conversationId && user && accessToken),
    queryFn: async () => {
      if (!conversationId) return null;
      return (await businessApi.core.messaging.getMessages(conversationId)).data;
    },
  });

  React.useEffect(() => {
    if (!conversationId || !accessToken) return;
    const socket = createRealtimeSocket(accessToken);
    socket.emit('join_conversation', { conversationId });
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ['core-collaboration-messages', conversationId] });
      void queryClient.invalidateQueries({ queryKey: ['core-messaging-conversations'] });
    };
    socket.on('core:message:created', refresh);
    socket.on('message.created', refresh);
    socket.on('message:new', refresh);
    return () => {
      socket.disconnect();
    };
  }, [conversationId, accessToken, queryClient]);

  const messages = messagesQuery.data?.messages ?? [];

  React.useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [conversationId, messages.length]);

  const sendMutation = useMutation({
    mutationFn: async () => {
      if (!conversationId || !draft.trim()) {
        throw new Error('Write a message before sending.');
      }
      return (await businessApi.core.messaging.sendMessage(conversationId, draft.trim())).data;
    },
    onSuccess: () => {
      setErrorMsg(null);
      setDraft('');
      void queryClient.invalidateQueries({ queryKey: ['core-collaboration-messages', conversationId] });
      void queryClient.invalidateQueries({ queryKey: ['core-messaging-conversations'] });
      void queryClient.invalidateQueries({ queryKey: ['core-notifications-unread-summary'] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send message');
    },
  });

  return (
    <Card className={`${fullHeight ? 'flex flex-col h-full min-h-0 overflow-hidden' : ''} ${className}`}>
      <CardHeader className={fullHeight ? 'shrink-0 border-b border-[#F1F1F1] py-3 px-4' : ''}>
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageSquare className="h-4 w-4 text-[#991B1B]" />
            {headerTitle || 'Partner Collaboration Thread'}
          </CardTitle>
          {headerAction}
        </div>
      </CardHeader>
      <CardContent className={fullHeight ? 'flex-1 flex flex-col min-h-0 p-0' : 'space-y-4'}>
        {!conversationId ? (
          <div className={fullHeight ? 'flex-1 flex items-center justify-center p-6' : ''}>
            <EmptyState
              title="No Conversation Thread Available Yet"
              description="Conversation rooms are initialized when a match or partner connection is accepted."
            />
          </div>
        ) : messagesQuery.isLoading ? (
          <div className="p-4 flex-1">
            <Skeleton className="h-full min-h-[160px] w-full" />
          </div>
        ) : messagesQuery.error ? (
          <div className="m-4 rounded-md bg-[#FEE2E2] p-3 text-xs text-[#991B1B]" role="alert">
            {messagesQuery.error instanceof Error ? messagesQuery.error.message : 'Unable to load thread'}
          </div>
        ) : (
          <>
            <div
              className={
                fullHeight
                  ? 'flex-1 overflow-y-auto bg-[#F7F7F8] px-4 py-3 space-y-2.5'
                  : 'max-h-72 space-y-2 overflow-y-auto rounded-lg border border-[#E6E6E6] bg-[#F7F7F8] p-3'
              }
            >
              {messages.length === 0 ? (
                <div className="flex h-full min-h-[120px] items-center justify-center">
                  <p className="text-center text-xs text-[#616161]">
                    Start coordinating viewing slots or commercial alignment with your partner agent.
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  const mine = msg.senderUserId === user?.id;
                  return (
                    <div key={msg.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`max-w-[78%] px-3.5 py-2 text-xs shadow-xs ${
                          mine
                            ? 'rounded-2xl rounded-br-sm bg-[#181818] text-white'
                            : 'rounded-2xl rounded-bl-sm border border-[#E6E6E6] bg-white text-[#181818]'
                        }`}
                      >
                        <p className="font-semibold text-[11px] opacity-75">{msg.sender.fullName}</p>
                        <p className="mt-0.5 leading-relaxed whitespace-pre-wrap break-words">{msg.body}</p>
                        <p className="mt-1 text-right text-[10px] opacity-65">
                          {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {errorMsg ? (
              <div className="mx-3 mt-2 rounded-md bg-[#FEE2E2] p-2.5 text-xs text-[#991B1B]" role="alert">
                {errorMsg}
              </div>
            ) : null}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMutation.mutate();
              }}
              className={
                fullHeight
                  ? 'shrink-0 border-t border-[#E5E5E5] bg-white p-3 flex gap-2'
                  : 'flex gap-2'
              }
            >
              <Input
                aria-label="Collaboration message"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Write a partner coordination message (avoid sharing confidential client PII)..."
              />
              <Button type="submit" disabled={sendMutation.isPending || !draft.trim()}>
                <Send className="mr-1.5 h-3.5 w-3.5" /> Send
              </Button>
            </form>
          </>
        )}
      </CardContent>
    </Card>
  );
}
