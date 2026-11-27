'use client';

import { useQuery } from '@tanstack/react-query';
import { ExternalLink, Mail, MessageSquare } from 'lucide-react';
import type { IntegrationStatusItem } from '@aod/types';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, buttonVariants } from '@aod/ui';
import { adminApi } from '@/lib/store';

interface DevCommsResponse {
  mailpitUrl: string;
  events: Array<{
    id: string;
    channel: string;
    provider: string;
    recipient: string;
    subject?: string | null;
    body?: string | null;
    isSimulated: boolean;
    deliveryStatus: string;
    createdAt: string;
  }>;
}

export default function AdminSecurityPage() {
  const { data } = useQuery({
    queryKey: ['admin-integrations-status'],
    queryFn: async () =>
      (await adminApi.get<{ envStatuses: IntegrationStatusItem[] }>('/integrations/status')).data,
  });

  const { data: devComms, refetch } = useQuery({
    queryKey: ['admin-dev-communications'],
    queryFn: async () => (await adminApi.get<DevCommsResponse>('/admin/communications')).data,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#101010]">Security, Credentials & Dev Messaging Inbox</h1>
        <p className="text-xs text-[#525252]">
          Providers without live secrets explicitly report UNCONFIGURED or SIMULATED_LOCAL and never fabricate external transactions.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {(data?.envStatuses || []).map((st) => (
          <Card key={st.key}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>{st.provider}</CardTitle>
                <Badge tone={st.configured ? 'success' : 'warning'}>{st.mode.toUpperCase()}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <p className="text-[#525252]">{st.message}</p>
              {st.missingEnvKeys.length > 0 && (
                <div className="rounded bg-[#F7F7F8] p-2.5">
                  <span className="font-bold text-[#101010]">Required optional/live keys:</span>{' '}
                  <code className="text-[#991B1B]">{st.missingEnvKeys.join(', ')}</code>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-[#DC2626]" />
              Local Development Communications Inbox (Email / Simulated SMS & WhatsApp)
            </CardTitle>
            <div className="flex items-center gap-3 text-xs">
              <a
                href={devComms?.mailpitUrl || 'http://localhost:8025'}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ size: 'sm', variant: 'outline' })}
              >
                <Mail className="h-3.5 w-3.5 text-[#DC2626]" />
                Open Mailpit Web Inbox
                <ExternalLink className="h-3 w-3" />
              </a>
              <Button size="sm" variant="dark" onClick={() => void refetch()}>
                Refresh Log
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-2.5 text-xs">
          {(devComms?.events || []).length === 0 ? (
            <p className="text-[#525252]">No email, OTP SMS, or WhatsApp events logged yet. Trigger registration, password recovery, OTP, or enquiry workflows to inspect them here.</p>
          ) : (
            devComms!.events.map((ev) => (
              <div key={ev.id} className="rounded-lg border border-[#E5E5E5] p-3 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge tone="dark">{ev.channel}</Badge>
                    <Badge tone={ev.isSimulated ? 'warning' : ev.deliveryStatus === 'SENT' ? 'success' : 'neutral'}>
                      {ev.deliveryStatus}
                    </Badge>
                    <span className="font-bold text-[#101010]">{ev.recipient}</span>
                    <span className="text-[#525252]">via {ev.provider}</span>
                  </div>
                  <span className="text-[#525252]">{new Date(ev.createdAt).toLocaleString()}</span>
                </div>
                {ev.subject && <p className="font-semibold text-[#101010]">{ev.subject}</p>}
                {ev.body && (
                  <pre className="whitespace-pre-wrap rounded bg-[#F7F7F8] p-2 font-mono text-[11px] text-[#525252] max-h-28 overflow-y-auto">
                    {ev.body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}
                  </pre>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
