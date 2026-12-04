'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, ExternalLink, Settings2 } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  SegmentedTabs,
  Skeleton,
} from '@aod/ui';
import {
  formatEnumLabel,
  mapNotificationActionHref,
  sanitizeNotificationText,
} from '@/components/core/status-helpers';
import { businessApi, useBusinessStore } from '@/lib/business-store';

export default function BusinessNotificationsPage() {
  const { user, accessToken } = useBusinessStore();
  const queryClient = useQueryClient();
  const [tab, setTab] = React.useState<'ALL' | 'UNREAD'>('ALL');
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ['core-notifications-list', user?.id, tab],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.notifications.list(tab === 'UNREAD')).data,
  });

  const prefsQuery = useQuery({
    queryKey: ['core-notification-preferences', user?.id],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.notifications.getPreferences()).data,
  });

  const markOneMutation = useMutation({
    mutationFn: async (id: string) => (await businessApi.core.notifications.markRead(id)).data,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['core-notifications-list'] });
      void queryClient.invalidateQueries({ queryKey: ['core-notifications-unread-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: async () => (await businessApi.core.notifications.markAllRead()).data,
    onSuccess: (res) => {
      setFeedback(`Marked ${res.markedCount} notification(s) as read.`);
      void queryClient.invalidateQueries({ queryKey: ['core-notifications-list'] });
      void queryClient.invalidateQueries({ queryKey: ['core-notifications-unread-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
    },
  });

  const updatePrefsMutation = useMutation({
    mutationFn: async (patch: {
      inAppEnabled?: boolean;
      emailEnabled?: boolean;
      smsEnabled?: boolean;
      whatsappEnabled?: boolean;
    }) => (await businessApi.core.notifications.updatePreferences(patch)).data,
    onSuccess: () => {
      setFeedback('Notification channel preferences saved.');
      void queryClient.invalidateQueries({ queryKey: ['core-notification-preferences'] });
    },
  });

  const items = listQuery.data?.items ?? [];
  const unreadCount = listQuery.data?.unreadCount ?? 0;
  const prefs = prefsQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-[#DC2626]">
            Workspace / Clean Core Alerts
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#101010]">
            Notifications & Delivery Preferences
          </h1>
          <p className="mt-1 text-xs text-[#525252]">
            Real-time verification updates, match requests, partner collaborations, and account security events.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={unreadCount === 0 || markAllMutation.isPending}
          onClick={() => markAllMutation.mutate()}
        >
          <CheckCheck className="mr-1.5 h-3.5 w-3.5" />
          Mark All Read ({unreadCount})
        </Button>
      </div>

      {feedback ? (
        <div className="rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] p-3 text-xs text-[#15803D]" role="status">
          {feedback}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedTabs
              value={tab}
              onChange={(v) => setTab(v as 'ALL' | 'UNREAD')}
              items={[
                { id: 'ALL', label: `All Notifications` },
                { id: 'UNREAD', label: `Unread (${unreadCount})` },
              ]}
            />
          </div>

          {listQuery.isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-24 w-full" />
              ))}
            </div>
          ) : listQuery.error ? (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEE2E2] p-4 text-xs text-[#991B1B]" role="alert">
              {listQuery.error instanceof Error ? listQuery.error.message : 'Unable to load notifications.'}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={<Bell className="h-8 w-8 text-[#991B1B]" />}
              title={tab === 'UNREAD' ? 'No unread notifications' : 'No notifications yet'}
              description="Verification reviews, match proposals, and collaboration messages will appear here automatically."
            />
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <Card key={item.id} className={item.readAt ? 'opacity-85' : 'border-[#FCA5A5]'}>
                  <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={item.readAt ? 'neutral' : 'red'}>
                          {item.readAt ? 'Read' : 'Unread'}
                        </Badge>
                        <Badge tone="neutral">{formatEnumLabel(item.category)}</Badge>
                        <span className="text-[11px] text-[#616161]">
                          {new Date(item.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <h2 className="text-sm font-semibold text-[#181818]">
                        {sanitizeNotificationText(item.title)}
                      </h2>
                      <p className="text-xs text-[#616161]">{sanitizeNotificationText(item.body)}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {!item.readAt ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={markOneMutation.isPending}
                          onClick={() => markOneMutation.mutate(item.id)}
                        >
                          Mark Read
                        </Button>
                      ) : null}
                      {item.actionUrl ? (
                        <Link
                          href={mapNotificationActionHref(item.actionUrl)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#E6E6E6] px-2.5 py-1.5 text-xs font-medium text-[#181818] hover:border-[#991B1B] hover:text-[#991B1B]"
                        >
                          Open <ExternalLink className="h-3 w-3" />
                        </Link>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Settings2 className="h-4 w-4 text-[#991B1B]" />
              Channel Preferences
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {prefsQuery.isLoading ? (
              <Skeleton className="h-36 w-full" />
            ) : prefs ? (
              <div className="space-y-3">
                {[
                  {
                    key: 'inAppEnabled' as const,
                    label: 'In-App Workspace Alerts',
                    hint: 'Instant alerts inside Business Portal & notifications bell.',
                  },
                  {
                    key: 'emailEnabled' as const,
                    label: 'Email Digests & Decisions',
                    hint: 'Verification reviews and match requests via email.',
                  },
                  {
                    key: 'smsEnabled' as const,
                    label: 'SMS Priority Alerts',
                    hint: 'Urgent partner acceptances.',
                  },
                  {
                    key: 'whatsappEnabled' as const,
                    label: 'WhatsApp Notifications',
                    hint: 'Opt-in B2B collaboration alerts.',
                  },
                ].map((channel) => (
                  <label
                    key={channel.key}
                    className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-[#E6E6E6] p-3"
                  >
                    <div>
                      <p className="font-semibold text-[#181818]">{channel.label}</p>
                      <p className="text-[11px] text-[#616161]">{channel.hint}</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(prefs[channel.key])}
                      disabled={updatePrefsMutation.isPending}
                      onChange={(e) =>
                        updatePrefsMutation.mutate({ [channel.key]: e.target.checked })
                      }
                      className="mt-1 h-4 w-4 accent-[#991B1B]"
                    />
                  </label>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
