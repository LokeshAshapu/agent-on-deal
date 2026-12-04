'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LeadStatus } from '@aod/types';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Input, Label, Select, Textarea } from '@aod/ui';
import { businessApi, useBusinessStore } from '@/lib/business-store';

interface LeadRow {
  id: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  source: string;
  status: LeadStatus;
  priority: string;
  requirementsSummary?: string | null;
  assignedTo?: { id: string; fullName: string } | null;
  notes: Array<{ id: string; body: string; createdAt: string }>;
  tasks: Array<{ id: string; title: string; dueAt: string; completedAt?: string | null }>;
  siteVisits?: Array<{ id: string; scheduledAt: string; status: string; notes?: string | null }>;
}

interface ConversationRow {
  id: string;
  subject?: string | null;
  messages: Array<{ id: string; body: string; createdAt: string; sender: { fullName: string } }>;
}

export default function BusinessCrmPage() {
  const queryClient = useQueryClient();
  const { activeOrganisationId } = useBusinessStore();
  const [selectedLeadId, setSelectedLeadId] = React.useState<string | null>(null);
  const [noteBody, setNoteBody] = React.useState('');
  const [taskTitle, setTaskTitle] = React.useState('');
  const [visitAt, setVisitAt] = React.useState('');
  const [visitNotes, setVisitNotes] = React.useState('');
  const [assignMemberId, setAssignMemberId] = React.useState('');
  const [replyByConv, setReplyByConv] = React.useState<Record<string, string>>({});

  const { data: leads } = useQuery({
    queryKey: ['biz-crm-leads', activeOrganisationId],
    queryFn: async () => (await businessApi.get<LeadRow[]>('/leads', undefined, activeOrganisationId)).data,
  });

  const { data: conversations } = useQuery({
    queryKey: ['biz-crm-conversations', activeOrganisationId],
    queryFn: async () => (await businessApi.get<ConversationRow[]>('/workspace/messages/conversations', undefined, activeOrganisationId)).data,
  });

  const { data: orgDetails } = useQuery({
    queryKey: ['biz-org-members', activeOrganisationId],
    queryFn: async () =>
      (
        await businessApi.get<{
          members: Array<{ userId: string; user: { id: string; fullName: string } }>;
        }>('/organisations/current', undefined, activeOrganisationId)
      ).data,
    enabled: Boolean(activeOrganisationId),
  });

  const selectedLead = (leads || []).find((l) => l.id === selectedLeadId) || leads?.[0] || null;

  const statusMut = useMutation({
    mutationFn: async ({ leadId, status }: { leadId: string; status: LeadStatus }) =>
      businessApi.patch(`/leads/${leadId}`, { status }, activeOrganisationId),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['biz-crm-leads'] }),
  });

  const addNoteMut = useMutation({
    mutationFn: async () => {
      if (!selectedLead) return;
      return businessApi.post(`/leads/${selectedLead.id}/notes`, { body: noteBody, isPrivate: true }, activeOrganisationId);
    },
    onSuccess: () => {
      setNoteBody('');
      void queryClient.invalidateQueries({ queryKey: ['biz-crm-leads'] });
    },
  });

  const addTaskMut = useMutation({
    mutationFn: async () => {
      if (!selectedLead) return;
      return businessApi.post(
        `/leads/${selectedLead.id}/tasks`,
        { title: taskTitle, dueAt: new Date(Date.now() + 86400000).toISOString() },
        activeOrganisationId,
      );
    },
    onSuccess: () => {
      setTaskTitle('');
      void queryClient.invalidateQueries({ queryKey: ['biz-crm-leads'] });
    },
  });

  const addVisitMut = useMutation({
    mutationFn: async () => {
      if (!selectedLead || !visitAt) return;
      return businessApi.post(
        '/site-visits',
        { leadId: selectedLead.id, scheduledAt: new Date(visitAt).toISOString(), notes: visitNotes || undefined },
        activeOrganisationId,
      );
    },
    onSuccess: () => {
      setVisitAt('');
      setVisitNotes('');
      void queryClient.invalidateQueries({ queryKey: ['biz-crm-leads'] });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#101010]">CRM Lead Inbox, Site Visits & Messages</h1>
        <p className="text-xs text-[#525252]">Track customer requirements, reassign leads within your organisation, schedule tours, and reply to enquiries.</p>
      </div>

      {!leads || leads.length === 0 ? (
        <EmptyState title="No leads in inbox" description="Enquiries submitted on your listings or projects appear here automatically." />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-3">
            {leads.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setSelectedLeadId(l.id)}
                className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                  selectedLead?.id === l.id ? 'border-[#DC2626] bg-white shadow-sm' : 'border-[#E5E5E5] bg-white hover:border-[#101010]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-[#101010]">{l.customerName}</span>
                  <Badge tone="info">{l.status}</Badge>
                </div>
                <p className="mt-1 text-xs text-[#525252]">{l.customerPhone} • {l.source}</p>
                {l.assignedTo && <p className="mt-1 text-[11px] font-semibold text-[#991B1B]">Owner: {l.assignedTo.fullName}</p>}
              </button>
            ))}
          </div>

          {selectedLead && (
            <div className="lg:col-span-7 space-y-5">
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle>{selectedLead.customerName}</CardTitle>
                      <p className="text-xs text-[#525252]">{selectedLead.customerEmail} • {selectedLead.customerPhone}</p>
                    </div>
                    <Select
                      aria-label="Update lead status"
                      value={selectedLead.status}
                      onChange={(e) => statusMut.mutate({ leadId: selectedLead.id, status: e.target.value as LeadStatus })}
                      className="w-48 h-9 text-xs font-bold"
                    >
                      {Object.values(LeadStatus).map((st) => (
                        <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>
                      ))}
                    </Select>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="rounded-lg bg-[#F7F7F8] p-3 text-xs text-[#101010]">
                    {selectedLead.requirementsSummary || 'No detailed requirements captured yet.'}
                  </p>

                  {orgDetails && orgDetails.members.length > 0 && (
                    <div className="flex flex-wrap items-end gap-2 border-t border-[#E5E5E5] pt-4">
                      <div className="flex-1 min-w-[180px]">
                        <Label>Assign / Reassign Agent</Label>
                        <Select value={assignMemberId} onChange={(e) => setAssignMemberId(e.target.value)}>
                          <option value="">Select team member...</option>
                          {orgDetails.members.map((m) => (
                            <option key={m.userId} value={m.userId}>{m.user.fullName}</option>
                          ))}
                        </Select>
                      </div>
                      <Button
                        size="sm"
                        variant="dark"
                        disabled={!assignMemberId}
                        onClick={async () => {
                          await businessApi.post(
                            `/leads/${selectedLead.id}/assign`,
                            { assignedToUserId: assignMemberId, reason: 'Workspace lead routing' },
                            activeOrganisationId,
                          );
                          void queryClient.invalidateQueries({ queryKey: ['biz-crm-leads'] });
                        }}
                      >
                        Reassign
                      </Button>
                    </div>
                  )}

                  <div className="border-t border-[#E5E5E5] pt-4 space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#525252]">Site Visits</h3>
                    {(selectedLead.siteVisits || []).map((v) => (
                      <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#E5E5E5] p-2.5 text-xs">
                        <span>{new Date(v.scheduledAt).toLocaleString()}</span>
                        <div className="flex items-center gap-1.5">
                          <Badge tone="info">{v.status}</Badge>
                          {v.status === 'REQUESTED' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={async () => {
                                await businessApi.patch(`/site-visits/${v.id}`, { status: 'CONFIRMED' }, activeOrganisationId);
                                void queryClient.invalidateQueries({ queryKey: ['biz-crm-leads'] });
                              }}
                            >
                              Confirm
                            </Button>
                          )}
                          {v.status !== 'COMPLETED' && v.status !== 'CANCELLED' && (
                            <Button
                              size="sm"
                              variant="dark"
                              onClick={async () => {
                                await businessApi.patch(`/site-visits/${v.id}`, { status: 'COMPLETED' }, activeOrganisationId);
                                void queryClient.invalidateQueries({ queryKey: ['biz-crm-leads'] });
                              }}
                            >
                              Complete
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        addVisitMut.mutate();
                      }}
                      className="grid grid-cols-1 gap-2 sm:grid-cols-3"
                    >
                      <Input type="datetime-local" required value={visitAt} onChange={(e) => setVisitAt(e.target.value)} />
                      <Input value={visitNotes} onChange={(e) => setVisitNotes(e.target.value)} placeholder="Meeting point notes..." />
                      <Button type="submit" size="sm" variant="outline" loading={addVisitMut.isPending}>Schedule Site Visit</Button>
                    </form>
                  </div>

                  <div className="border-t border-[#E5E5E5] pt-4 space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#525252]">Private Team Notes</h3>
                    {selectedLead.notes.map((n) => (
                      <div key={n.id} className="rounded border border-[#E5E5E5] p-2.5 text-xs">{n.body}</div>
                    ))}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (noteBody.trim()) addNoteMut.mutate();
                      }}
                      className="flex gap-2"
                    >
                      <Textarea value={noteBody} onChange={(e) => setNoteBody(e.target.value)} placeholder="Add internal call summary..." className="min-h-[54px]" />
                      <Button type="submit" size="sm" variant="primary">Save Note</Button>
                    </form>
                  </div>

                  <div className="border-t border-[#E5E5E5] pt-4 space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#525252]">Follow-Up Tasks</h3>
                    {selectedLead.tasks.map((t) => (
                      <div key={t.id} className="flex items-center justify-between rounded border border-[#E5E5E5] p-2.5 text-xs">
                        <span className={t.completedAt ? 'line-through text-[#525252]' : 'font-semibold'}>{t.title}</span>
                        {!t.completedAt && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              await businessApi.post(`/workspace/crm/tasks/${t.id}/complete`, undefined, activeOrganisationId);
                              void queryClient.invalidateQueries({ queryKey: ['biz-crm-leads'] });
                            }}
                          >
                            Done
                          </Button>
                        )}
                      </div>
                    ))}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (taskTitle.trim()) addTaskMut.mutate();
                      }}
                      className="flex gap-2"
                    >
                      <Input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Add next follow-up task..." />
                      <Button type="submit" size="sm" variant="outline">Add Task</Button>
                    </form>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      )}

      {conversations && conversations.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Direct Customer Conversations</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {conversations.map((conv) => (
              <div key={conv.id} className="rounded-lg border border-[#E5E5E5] p-3 space-y-2 text-xs">
                <p className="font-bold text-[#101010]">{conv.subject || 'Property Conversation'}</p>
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {conv.messages.map((m) => (
                    <div key={m.id} className="rounded bg-[#F7F7F8] p-2">
                      <strong>{m.sender.fullName}:</strong> {m.body}
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const text = (replyByConv[conv.id] || '').trim();
                    if (!text) return;
                    await businessApi.post(`/workspace/messages/conversations/${conv.id}`, { body: text }, activeOrganisationId);
                    setReplyByConv((prev) => ({ ...prev, [conv.id]: '' }));
                    void queryClient.invalidateQueries({ queryKey: ['biz-crm-conversations'] });
                  }}
                  className="flex gap-2"
                >
                  <Input
                    value={replyByConv[conv.id] || ''}
                    onChange={(e) => setReplyByConv((prev) => ({ ...prev, [conv.id]: e.target.value }))}
                    placeholder="Reply to buyer..."
                  />
                  <Button type="submit" size="sm" variant="primary">Send</Button>
                </form>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
