'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { createRealtimeSocket } from '@aod/api-client';
import { Badge, Button } from '@aod/ui';
import { businessApi, useBusinessStore } from '@/lib/business-store';

export function CoreNotificationBanner() {
  const { accessToken, user } = useBusinessStore();
  const queryClient = useQueryClient();

  const notificationsQuery = useQuery({
    queryKey: ['core-notifications-unread-summary', user?.id],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.notifications.list(false)).data,
  });

  React.useEffect(() => {
    if (!accessToken || !user) return;
    const socket = createRealtimeSocket(accessToken);
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ['core-notifications-unread-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['core-notifications-list'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
    };
    socket.on('notification:new', refresh);
    socket.on('notification.created', refresh);
    socket.on('message.created', refresh);
    return () => {
      socket.disconnect();
    };
  }, [accessToken, user, queryClient]);

  if (!user) return null;

  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E6E6E6] bg-white px-4 py-2.5 text-xs">
      <div className="flex items-center gap-2.5">
        <Bell className="h-4 w-4 text-[#991B1B]" />
        <span className="font-medium text-[#181818]">Clean Core Activity & Notifications</span>
        <Badge tone={unreadCount > 0 ? 'red' : 'neutral'}>
          {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
        </Badge>
      </div>
      <div className="flex items-center gap-2">
        {unreadCount > 0 ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              void businessApi.core.notifications.markAllRead().then(() => {
                void queryClient.invalidateQueries({ queryKey: ['core-notifications-unread-summary'] });
                void queryClient.invalidateQueries({ queryKey: ['core-notifications-list'] });
                void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
              });
            }}
          >
            <CheckCheck className="mr-1 h-3.5 w-3.5" />
            Mark All Read
          </Button>
        ) : null}
        <Link
          href="/workspace/notifications"
          className="rounded-md border border-[#E6E6E6] bg-[#F7F7F8] px-2.5 py-1 font-medium text-[#181818] hover:border-[#991B1B] hover:text-[#991B1B]"
        >
          Open Inbox
        </Link>
      </div>
    </div>
  );
}
