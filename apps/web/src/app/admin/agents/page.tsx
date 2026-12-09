'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Download, History, ShieldAlert, UserCheck, UserX } from 'lucide-react';
import type { AdminCoreAgentRow } from '@aod/api-client';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Label,
  Select,
  Skeleton,
} from '@aod/ui';
import { adminApi } from '@/lib/admin-store';

function approvalTone(status: string) {
  if (status === 'APPROVED' || status === 'VERIFIED' || status === 'ACTIVE') return 'success' as const;
  if (status === 'REJECTED' || status === 'SUSPENDED') return 'red' as const;
  return 'warning' as const;
}

function formatStatusLabel(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  return value
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function formatAuditEntry(entry: {
  action: string;
  metadataJson?: Record<string, unknown> | null;
}): {
  title: string;
  badges: Array<{ label: string; tone: 'success' | 'red' | 'warning' | 'neutral' }>;
  message: string;
} {
  const meta =
    entry.metadataJson && typeof entry.metadataJson === 'object' ? entry.metadataJson : {};
  const decision = typeof meta.decision === 'string' ? meta.decision : '';
  const approvalStatus = typeof meta.approvalStatus === 'string' ? meta.approvalStatus : '';
  const verificationStatus =
    typeof meta.verificationStatus === 'string' ? meta.verificationStatus : '';
  const accountStatus = typeof meta.accountStatus === 'string' ? meta.accountStatus : '';

  let title = formatStatusLabel(entry.action) || 'Review Update';
  if (entry.action === 'CORE_ADMIN_REVIEWED_AGENT') {
    if (decision === 'APPROVE') title = 'Agent Application Approved';
    else if (decision === 'REJECT') title = 'Agent Application Rejected';
    else if (decision === 'REQUEST_CHANGES') title = 'Changes Requested';
    else title = 'Agent Application Reviewed';
  } else if (entry.action === 'CORE_ADMIN_ACCOUNT_STATUS_CHANGED') {
    title = accountStatus === 'SUSPENDED' ? 'Agent Account Suspended' : 'Agent Account Reactivated';
  } else if (entry.action === 'CORE_AGENT_VERIFICATION_SUBMITTED') {
    title = 'Verification Profile Submitted';
  } else if (entry.action === 'AGENT_RERA_VERIFIED') {
    title = 'RERA Credentials Verified';
  } else if (entry.action === 'AGENT_RERA_REJECTED') {
    title = 'RERA Verification Rejected';
  }

  const badges: Array<{ label: string; tone: 'success' | 'red' | 'warning' | 'neutral' }> = [];
  if (approvalStatus) {
    badges.push({ label: formatStatusLabel(approvalStatus), tone: approvalTone(approvalStatus) });
  }
  if (verificationStatus && verificationStatus !== approvalStatus) {
    badges.push({
      label: formatStatusLabel(verificationStatus),
      tone: approvalTone(verificationStatus),
    });
  }
  if (accountStatus) {
    badges.push({ label: formatStatusLabel(accountStatus), tone: approvalTone(accountStatus) });
  }

  const rawMessage =
    (typeof meta.notes === 'string' && meta.notes.trim()) ||
    (typeof meta.reason === 'string' && meta.reason.trim()) ||
    (typeof meta.message === 'string' && meta.message.trim()) ||
    '';

  let message = rawMessage;
  if (!message) {
    const ignoredKeys = new Set([
      'targetUserId',
      'decision',
      'approvalStatus',
      'verificationStatus',
      'accountStatus',
    ]);
    const extraParts = Object.entries(meta)
      .filter(([key, val]) => !ignoredKeys.has(key) && val !== null && val !== undefined && String(val).trim() !== '')
      .map(([key, val]) => `${formatStatusLabel(key)}: ${String(val)}`);
    message = extraParts.join(' · ') || 'Status updated by platform administrator.';
  }

  return { title, badges, message };
}

export default function AdminAgentsPage() {
  const queryClient = useQueryClient();
  const [approvalFilter, setApprovalFilter] = React.useState('');
  const [verificationFilter, setVerificationFilter] = React.useState('');
  const [accountFilter, setAccountFilter] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [notesByUserId, setNotesByUserId] = React.useState<Record<string, string>>({});
  const [expandedHistoryUserId, setExpandedHistoryUserId] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<{ ok?: string; err?: string }>({});

  const agentsQuery = useQuery({
    queryKey: ['admin-core-agents', approvalFilter, verificationFilter, accountFilter, search],
    queryFn: async () =>
      (
        await adminApi.core.admin.listAgents({
          ...(approvalFilter ? { approvalStatus: approvalFilter } : {}),
          ...(verificationFilter ? { verificationStatus: verificationFilter } : {}),
          ...(accountFilter ? { accountStatus: accountFilter } : {}),
          ...(search.trim() ? { search: search.trim() } : {}),
        })
      ).data,
  });

  const historyQuery = useQuery({
    queryKey: ['admin-core-agent-history', expandedHistoryUserId],
    enabled: Boolean(expandedHistoryUserId),
    queryFn: async () => {
      if (!expandedHistoryUserId) return [];
      return (await adminApi.core.admin.getAgentHistory(expandedHistoryUserId)).data;
    },
  });

  const reviewMutation = useMutation({
    mutationFn: async ({
      userId,
      decision,
      verificationStatus,
      notes,
    }: {
      userId: string;
      decision: 'APPROVE' | 'REJECT' | 'REQUEST_CHANGES' | 'UNDER_REVIEW';
      verificationStatus?: 'VERIFIED' | 'REJECTED' | 'UNDER_REVIEW' | 'PENDING';
      notes: string;
    }) => (await adminApi.core.admin.reviewAgent(userId, { decision, verificationStatus, notes })).data,
    onSuccess: (_, vars) => {
      setNotice({ ok: `Clean Core decision "${vars.decision}" applied authoritatively.` });
      void queryClient.invalidateQueries({ queryKey: ['admin-core-agents'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-core-agent-history'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-clean-core-overview'] });
    },
    onError: (err) => {
      setNotice({ err: err instanceof Error ? err.message : 'Unable to apply review decision' });
    },
  });

  const accountStatusMutation = useMutation({
    mutationFn: async ({
      userId,
      accountStatus,
      reason,
    }: {
      userId: string;
      accountStatus: 'ACTIVE' | 'SUSPENDED' | 'PENDING';
      reason: string;
    }) => (await adminApi.core.admin.updateAgentStatus(userId, { accountStatus, reason })).data,
    onSuccess: (_, vars) => {
      setNotice({ ok: `Agent account status changed to ${vars.accountStatus}.` });
      void queryClient.invalidateQueries({ queryKey: ['admin-core-agents'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-core-agent-history'] });
    },
    onError: (err) => {
      setNotice({ err: err instanceof Error ? err.message : 'Unable to update account status' });
    },
  });

  const handleInspectDoc = async (userId: string, docType: 'RERA_CERTIFICATE' | 'GOVERNMENT_ID') => {
    try {
      const res = (await adminApi.core.admin.downloadAgentDoc(userId, docType)).data;
      if (res.configured && res.downloadUrl) {
        window.open(res.downloadUrl, '_blank', 'noopener,noreferrer');
      } else {
        setNotice({ ok: `${docType}: ${res.message || res.downloadUrl}` });
      }
    } catch (err) {
      setNotice({ err: err instanceof Error ? err.message : `Unable to inspect ${docType}` });
    }
  };

  const rows: AdminCoreAgentRow[] = agentsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-widest text-[#525252]">
          Administration / Authoritative Clean Core Governance
        </p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#101010]">
          Agents &amp; Verification Review Queue
        </h1>
        <p className="mt-1 text-xs text-[#525252]">
          Approve, reject, request changes, inspect private verification documents, audit historical decisions, or
          suspend/reactivate unified B2B agents. Legacy RERA reviews cannot override Clean Core decisions.
        </p>
      </div>

      {notice.ok ? (
        <div className="rounded-lg bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]" role="status">
          {notice.ok}
        </div>
      ) : null}
      {notice.err ? (
        <div className="rounded-lg bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]" role="alert">
          {notice.err}
        </div>
      ) : null}

      <Card>
        <CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-4 sm:items-end">
          <div>
            <Label htmlFor="admin-agent-search">Search Name / Email / RERA</Label>
            <Input
              id="admin-agent-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search agent..."
            />
          </div>
          <div>
            <Label htmlFor="admin-approval-filter">Approval Status</Label>
            <Select
              id="admin-approval-filter"
              value={approvalFilter}
              onChange={(e) => setApprovalFilter(e.target.value)}
            >
              <option value="">All Approval States</option>
              <option value="PENDING">PENDING</option>
              <option value="UNDER_REVIEW">UNDER_REVIEW</option>
              <option value="APPROVED">APPROVED</option>
              <option value="CHANGES_REQUESTED">CHANGES_REQUESTED</option>
              <option value="REJECTED">REJECTED</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="admin-verif-filter">Verification Status</Label>
            <Select
              id="admin-verif-filter"
              value={verificationFilter}
              onChange={(e) => setVerificationFilter(e.target.value)}
            >
              <option value="">All Verification States</option>
              <option value="UNVERIFIED">UNVERIFIED</option>
              <option value="PENDING">PENDING</option>
              <option value="UNDER_REVIEW">UNDER_REVIEW</option>
              <option value="VERIFIED">VERIFIED</option>
              <option value="REJECTED">REJECTED</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="admin-account-filter">Account Status</Label>
            <Select
              id="admin-account-filter"
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
            >
              <option value="">All Account States</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="SUSPENDED">SUSPENDED</option>
              <option value="PENDING">PENDING</option>
            </Select>
          </div>
        </CardContent>
      </Card>

      {agentsQuery.isLoading ? (
        <Skeleton className="h-44 w-full" />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No Matching Clean Core Agents"
          description="Adjust your search or approval filters to inspect agent applications."
        />
      ) : (
        <div className="space-y-4">
          {rows.map((agent) => {
            const noteValue =
              notesByUserId[agent.userId] ??
              agent.approvalNotes ??
              'Reviewed RERA credentials and Clean Core profile completeness.';
            const historyOpen = expandedHistoryUserId === agent.userId;

            return (
              <Card key={agent.id}>
                <CardContent className="space-y-4 p-5 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-extrabold text-[#101010]">{agent.user.fullName}</h2>
                        <Badge tone={approvalTone(agent.approvalStatus)}>
                          Approval: {agent.approvalStatus}
                        </Badge>
                        <Badge tone={approvalTone(agent.verificationStatus)}>
                          Verification: {agent.verificationStatus}
                        </Badge>
                        <Badge tone={approvalTone(agent.user.status)}>Account: {agent.user.status}</Badge>
                      </div>
                      <p className="text-[#525252]">
                        {agent.user.email} {agent.user.phone ? `· ${agent.user.phone}` : ''} ·{' '}
                        {agent.primaryCity?.name || 'No primary city'} · RERA:{' '}
                        {agent.reraRegistrationNumber || 'Not provided'}
                      </p>
                      <p className="text-[#525252]">
                        Inventory: <strong>{agent.user._count.corePropertyInventories}</strong> · Requirements:{' '}
                        <strong>{agent.user._count.coreBuyRequirements}</strong> · Experience:{' '}
                        {agent.experienceYears} yrs
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {agent.reraCertificateObjectKey ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleInspectDoc(agent.userId, 'RERA_CERTIFICATE')}
                        >
                          <Download className="mr-1 h-3.5 w-3.5" /> Inspect RERA Cert
                        </Button>
                      ) : null}
                      {agent.governmentIdObjectKey ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleInspectDoc(agent.userId, 'GOVERNMENT_ID')}
                        >
                          <Download className="mr-1 h-3.5 w-3.5" /> Inspect Gov ID
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setExpandedHistoryUserId(historyOpen ? null : agent.userId)
                        }
                      >
                        <History className="mr-1 h-3.5 w-3.5" /> {historyOpen ? 'Hide History' : 'Review History'}
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 border-t border-[#E6E6E6] pt-3 lg:grid-cols-12 lg:items-end">
                    <div className="lg:col-span-5">
                      <Label htmlFor={`review-note-${agent.userId}`}>Review / Action Reason</Label>
                      <Input
                        id={`review-note-${agent.userId}`}
                        value={noteValue}
                        onChange={(e) =>
                          setNotesByUserId((prev) => ({ ...prev, [agent.userId]: e.target.value }))
                        }
                      />
                    </div>
                    <div className="flex flex-wrap gap-2 lg:col-span-7 lg:justify-end">
                      {!(agent.approvalStatus === 'APPROVED' && agent.verificationStatus === 'VERIFIED') && (
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={reviewMutation.isPending}
                          onClick={() =>
                            reviewMutation.mutate({
                              userId: agent.userId,
                              decision: 'APPROVE',
                              verificationStatus: 'VERIFIED',
                              notes: noteValue,
                            })
                          }
                        >
                          <BadgeCheck className="mr-1 h-3.5 w-3.5" /> Approve & Verify
                        </Button>
                      )}
                      {agent.approvalStatus !== 'CHANGES_REQUESTED' && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={reviewMutation.isPending}
                          onClick={() =>
                            reviewMutation.mutate({
                              userId: agent.userId,
                              decision: 'REQUEST_CHANGES',
                              verificationStatus: 'UNDER_REVIEW',
                              notes: noteValue,
                            })
                          }
                        >
                          Request Changes
                        </Button>
                      )}
                      {!(agent.approvalStatus === 'REJECTED' && agent.verificationStatus === 'REJECTED') && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={reviewMutation.isPending}
                          onClick={() =>
                            reviewMutation.mutate({
                              userId: agent.userId,
                              decision: 'REJECT',
                              verificationStatus: 'REJECTED',
                              notes: noteValue,
                            })
                          }
                        >
                          <ShieldAlert className="mr-1 h-3.5 w-3.5" /> Reject
                        </Button>
                      )}

                      {agent.user.status === 'ACTIVE' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={accountStatusMutation.isPending}
                          onClick={() =>
                            accountStatusMutation.mutate({
                              userId: agent.userId,
                              accountStatus: 'SUSPENDED',
                              reason: noteValue,
                            })
                          }
                        >
                          <UserX className="mr-1 h-3.5 w-3.5" /> Suspend
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={accountStatusMutation.isPending}
                          onClick={() =>
                            accountStatusMutation.mutate({
                              userId: agent.userId,
                              accountStatus: 'ACTIVE',
                              reason: noteValue,
                            })
                          }
                        >
                          <UserCheck className="mr-1 h-3.5 w-3.5" /> Reactivate
                        </Button>
                      )}
                    </div>
                  </div>

                  {historyOpen ? (
                    <div className="rounded-lg border border-[#E6E6E6] bg-[#F7F7F8] p-3 space-y-2">
                      <CardTitle className="text-xs font-bold">Audit & Approval History</CardTitle>
                      {historyQuery.isLoading ? (
                        <Skeleton className="h-16 w-full" />
                      ) : (historyQuery.data ?? []).length === 0 ? (
                        <p className="text-[#525252]">No Clean Core review history recorded yet.</p>
                      ) : (
                        (historyQuery.data ?? []).map((entry) => {
                          const formatted = formatAuditEntry(entry);
                          return (
                            <div
                              key={entry.id}
                              className="rounded-md border border-[#E6E6E6] bg-white p-3 space-y-1.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-semibold text-[#101010]">
                                    {formatted.title}
                                  </span>
                                  {formatted.badges.map((badge) => (
                                    <Badge key={badge.label} tone={badge.tone}>
                                      {badge.label}
                                    </Badge>
                                  ))}
                                </div>
                                <span className="text-[11px] text-[#525252]">
                                  {new Date(entry.createdAt).toLocaleString()} ·{' '}
                                  {entry.actor?.fullName || 'System'}
                                </span>
                              </div>
                              <p className="text-xs leading-relaxed text-[#404040]">
                                {formatted.message}
                              </p>
                            </div>
                          );
                        })
                      )}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
