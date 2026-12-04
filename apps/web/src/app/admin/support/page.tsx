'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, DataTable, Input } from '@aod/ui';
import { adminApi } from '@/lib/admin-store';

interface SupportTicketRow {
  id: string;
  ticketNumber: string;
  category: string;
  subject: string;
  status: string;
  priority: string;
  creator?: { fullName: string; email: string } | null;
}

interface AgentComplaintRow {
  id: string;
  complaintNumber: string;
  category: string;
  subject: string;
  description: string;
  status: string;
  resolutionNotes?: string | null;
  rankingImpactApplied?: number | null;
  complainant: { id: string; fullName: string; email: string };
  respondent?: { id: string; fullName: string; email: string } | null;
  deal?: { id: string; dealCode: string; stage: string } | null;
}

export default function AdminSupportPage() {
  const queryClient = useQueryClient();
  const [notes, setNotes] = React.useState<Record<string, string>>({});
  const [penalty, setPenalty] = React.useState<Record<string, string>>({});

  const { data: tickets, isLoading } = useQuery({
    queryKey: ['admin-tickets'],
    queryFn: async () => (await adminApi.get<SupportTicketRow[]>('/admin/support/tickets')).data,
  });

  const { data: complaints = [] } = useQuery({
    queryKey: ['admin-agent-complaints'],
    queryFn: async () => (await adminApi.get<AgentComplaintRow[]>('/admin/deals/admin/complaints')).data,
  });

  const resolveTicket = async (id: string) => {
    await adminApi.patch(`/admin/support/tickets/${id}`, {
      status: 'RESOLVED',
      resolution: 'Reviewed and closed by Super Admin support operations.',
    });
    void queryClient.invalidateQueries({ queryKey: ['admin-tickets'] });
  };

  const resolveComplaint = useMutation({
    mutationFn: async (vars: { id: string; status: 'UNDER_REVIEW' | 'RESOLVED' | 'DISMISSED' }) =>
      (
        await adminApi.patch(`/admin/deals/admin/complaints/${vars.id}`, {
          status: vars.status,
          resolutionNotes: notes[vars.id] || `Complaint marked ${vars.status} by Super Admin.`,
          ...(penalty[vars.id]?.trim() ? { rankingImpactApplied: Number(penalty[vars.id]) } : {}),
        })
      ).data,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-agent-complaints'] });
    },
  });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-extrabold text-[#101010]">Inter-Agent Complaints &amp; Support Disputes</h1>
        <p className="text-xs text-[#525252]">
          Investigate Agent-to-Agent conduct complaints, circumvention reports, deal disputes, and support escalations.
        </p>
      </div>

      {/* Inter-Agent Complaints Queue */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Agent-to-Agent Complaints ({complaints.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          {complaints.length === 0 ? (
            <p className="text-[#525252]">No inter-agent complaints recorded yet.</p>
          ) : (
            complaints.map((c) => (
              <div key={c.id} className="rounded-xl border border-[#E5E5E5] p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold">{c.complaintNumber}</span>
                    <Badge tone={c.status === 'RESOLVED' ? 'success' : c.status === 'DISMISSED' ? 'neutral' : 'red'}>
                      {c.status}
                    </Badge>
                    <Badge tone="dark">{c.category}</Badge>
                  </div>
                  {c.deal && <span className="font-semibold text-[#525252]">Deal {c.deal.dealCode}</span>}
                </div>
                <p className="font-extrabold text-[#101010]">{c.subject}</p>
                <p className="text-[#525252]">{c.description}</p>
                <p className="text-[#525252]">
                  Complainant: <strong>{c.complainant.fullName}</strong> ({c.complainant.email})
                  {c.respondent ? ` • Respondent: ${c.respondent.fullName}` : ''}
                </p>
                {c.status === 'OPEN' || c.status === 'UNDER_REVIEW' ? (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E5E5E5]">
                    <Input
                      placeholder="Resolution notes"
                      value={notes[c.id] || ''}
                      onChange={(e) => setNotes((p) => ({ ...p, [c.id]: e.target.value }))}
                      className="h-8 text-xs max-w-[260px]"
                    />
                    <Input
                      type="number"
                      min={-25}
                      max={10}
                      placeholder="Score impact (-25..10)"
                      value={penalty[c.id] || ''}
                      onChange={(e) => setPenalty((p) => ({ ...p, [c.id]: e.target.value }))}
                      className="h-8 text-xs max-w-[150px]"
                    />
                    <Button
                      size="sm"
                      variant="primary"
                      loading={resolveComplaint.isPending}
                      onClick={() => resolveComplaint.mutate({ id: c.id, status: 'RESOLVED' })}
                    >
                      Resolve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      loading={resolveComplaint.isPending}
                      onClick={() => resolveComplaint.mutate({ id: c.id, status: 'DISMISSED' })}
                    >
                      Dismiss
                    </Button>
                  </div>
                ) : (
                  c.resolutionNotes && <p className="text-[#14532D] font-semibold">Outcome: {c.resolutionNotes}</p>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <DataTable
        loading={isLoading}
        rows={tickets || []}
        rowKey={(r) => r.id}
        columns={[
          { key: 'num', header: 'Ticket', render: (r) => <span className="font-mono text-xs font-bold">{r.ticketNumber}</span> },
          {
            key: 'subj',
            header: 'Subject',
            render: (r) => (
              <div className="text-xs">
                <p className="font-bold">{r.subject}</p>
                <p className="text-[#525252]">{r.creator?.email || 'Guest'} • {r.category}</p>
              </div>
            ),
          },
          { key: 'prio', header: 'Priority', render: (r) => <Badge tone="neutral">{r.priority}</Badge> },
          { key: 'status', header: 'Status', render: (r) => <Badge tone={r.status === 'RESOLVED' ? 'success' : 'warning'}>{r.status}</Badge> },
          {
            key: 'act',
            header: 'Action',
            render: (r) =>
              r.status !== 'RESOLVED' ? (
                <Button size="sm" variant="primary" onClick={() => resolveTicket(r.id)}>
                  Resolve
                </Button>
              ) : (
                <span className="text-xs text-[#525252]">Closed</span>
              ),
          },
        ]}
      />
    </div>
  );
}
