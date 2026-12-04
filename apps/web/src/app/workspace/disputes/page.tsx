'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Flag, ShieldAlert } from 'lucide-react';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select, Textarea } from '@aod/ui';
import { businessApi } from '@/lib/business-store';

interface ComplaintRow {
  id: string;
  complaintNumber: string;
  category: string;
  subject: string;
  description: string;
  status: string;
  resolutionNotes?: string | null;
  rankingImpactApplied?: number | null;
  createdAt: string;
  complainant: { id: string; fullName: string };
  respondent?: { id: string; fullName: string } | null;
  deal?: { id: string; dealCode: string; stage: string } | null;
}

interface DealBrief {
  id: string;
  dealCode: string;
  propertyTitle: string;
}

export default function AgentDisputesPage() {
  const queryClient = useQueryClient();
  const [dealId, setDealId] = React.useState('');
  const [category, setCategory] = React.useState('UNPROFESSIONAL_CONDUCT');
  const [subject, setSubject] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [feedback, setFeedback] = React.useState<{ ok?: string; err?: string }>({});

  const { data: complaints = [] } = useQuery({
    queryKey: ['b2b-complaints-mine'],
    queryFn: async () => (await businessApi.get<ComplaintRow[]>('/workspace/deals/complaints/mine')).data,
  });

  const { data: deals = [] } = useQuery({
    queryKey: ['b2b-deals-mine'],
    queryFn: async () => (await businessApi.get<DealBrief[]>('/workspace/deals/mine')).data,
  });

  const createMutation = useMutation({
    mutationFn: async () =>
      (
        await businessApi.post<ComplaintRow>('/workspace/deals/complaints', {
          dealId: dealId || null,
          category,
          subject: subject.trim(),
          description: description.trim(),
        })
      ).data,
    onSuccess: (res) => {
      setFeedback({ ok: `Inter-agent complaint ${res.complaintNumber} submitted for Super Admin review.` });
      setSubject('');
      setDescription('');
      queryClient.invalidateQueries({ queryKey: ['b2b-complaints-mine'] });
    },
    onError: (e: Error) => setFeedback({ err: e.message }),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#101010] flex items-center gap-2">
          <ShieldAlert className="h-6 w-6 text-[#DC2626]" aria-hidden="true" /> Inter-Agent Complaints &amp; Conduct Escalations
        </h1>
        <p className="mt-1 text-sm text-[#525252]">
          Report circumvention attempts, false documentation, commission withholding, or unresponsive collaboration directly to Super Admin.
        </p>
      </div>

      {feedback.ok && (
        <div role="status" className="rounded-lg border border-[#BBF7D0] bg-[#DCFCE7] px-4 py-3 text-xs font-bold text-[#14532D]">
          {feedback.ok}
        </div>
      )}
      {feedback.err && (
        <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-bold text-[#991B1B]">
          {feedback.err}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">File Formal Agent-to-Agent Complaint</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4 text-xs"
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="cmp-cat">Complaint Category</Label>
                <Select id="cmp-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="UNPROFESSIONAL_CONDUCT">Unprofessional Conduct</option>
                  <option value="CIRCUMVENTION_ATTEMPT">Anti-Circumvention Breach</option>
                  <option value="FALSE_INFORMATION">False Information / Unverified Claim</option>
                  <option value="PAYMENT_DISPUTE">Commission / Payment Dispute</option>
                  <option value="DELAY_NEGLIGENCE">Unexplained Delay / Negligence</option>
                  <option value="OTHER">Other Conduct Issue</option>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="cmp-deal">Related Deal Room (Optional)</Label>
                <Select id="cmp-deal" value={dealId} onChange={(e) => setDealId(e.target.value)}>
                  <option value="">General / Not Deal-Specific</option>
                  {deals.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.dealCode} — {d.propertyTitle}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="cmp-sub">Subject</Label>
              <Input
                id="cmp-sub"
                placeholder="Brief summary of conduct or dispute"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cmp-desc">Detailed Account &amp; Dates</Label>
              <Textarea
                id="cmp-desc"
                rows={4}
                placeholder="Describe exact events, communications, and desired resolution..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
              />
            </div>
            <Button type="submit" variant="primary" size="sm" loading={createMutation.isPending} className="inline-flex items-center gap-2">
              <Flag className="h-3.5 w-3.5" aria-hidden="true" /> Submit Complaint to Super Admin
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your Complaints &amp; Responses ({complaints.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          {complaints.length === 0 ? (
            <p className="text-[#525252]">No complaints filed or received.</p>
          ) : (
            complaints.map((c) => (
              <div key={c.id} className="rounded-xl border border-[#E5E5E5] p-3.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-[#101010]">{c.complaintNumber}</span>
                    <Badge tone={c.status === 'RESOLVED' ? 'success' : c.status === 'DISMISSED' ? 'neutral' : 'red'}>
                      {c.status}
                    </Badge>
                    <Badge tone="dark">{c.category.replace(/_/g, ' ')}</Badge>
                  </div>
                  {c.deal && <span className="text-[#525252]">Deal {c.deal.dealCode}</span>}
                </div>
                <p className="font-extrabold text-[#101010]">{c.subject}</p>
                <p className="text-[#525252]">{c.description}</p>
                {c.resolutionNotes && (
                  <p className="rounded-md bg-[#F7F7F8] p-2 font-semibold text-[#14532D]">
                    Admin Resolution: {c.resolutionNotes}
                  </p>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
