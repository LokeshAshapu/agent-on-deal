'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS } from '@aod/types';
import { formatCurrencyAmount } from '@aod/design-system';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Input, KpiMetricCard, Label, Select } from '@aod/ui';
import { businessApi, useBusinessStore } from '@/lib/business-store';

export default function BusinessAgencyPage() {
  const queryClient = useQueryClient();
  const { activeOrganisationId } = useBusinessStore();
  const [branchName, setBranchName] = React.useState('');
  const [branchCode, setBranchCode] = React.useState('');
  const [inviteEmail, setInviteEmail] = React.useState('');
  const [inviteRole, setInviteRole] = React.useState('AGENCY_AGENT');
  const [msg, setMsg] = React.useState<string | null>(null);

  const { data: org } = useQuery({
    queryKey: ['biz-agency-details', activeOrganisationId],
    queryFn: async () =>
      (
        await businessApi.get<{
          name: string;
          type: string;
          reraNumber?: string | null;
          verificationStatus: string;
          branches: Array<{ id: string; name: string; code: string }>;
          members: Array<{ id: string; memberRole: string; status: string; user: { fullName: string; email: string } }>;
        }>('/organisations/current', undefined, activeOrganisationId)
      ).data,
    enabled: Boolean(activeOrganisationId),
  });

  const { data: analytics } = useQuery({
    queryKey: ['biz-agency-analytics', activeOrganisationId],
    queryFn: async () =>
      (
        await businessApi.get<{
          listingsCount: number;
          membersCount: number;
          convertedDeals: number;
          totalCommissionRecorded: number;
        }>('/agencies/current/analytics', undefined, activeOrganisationId)
      ).data,
    enabled: Boolean(activeOrganisationId),
  });

  const addBranchMut = useMutation({
    mutationFn: async () =>
      businessApi.post('/organisations/current/branches', { name: branchName, code: branchCode }, activeOrganisationId),
    onSuccess: () => {
      setBranchName('');
      setBranchCode('');
      void queryClient.invalidateQueries({ queryKey: ['biz-agency-details'] });
    },
  });

  const inviteMut = useMutation({
    mutationFn: async () =>
      businessApi.post(
        '/organisations/current/members',
        {
          email: inviteEmail,
          memberRole: inviteRole,
          permissions:
            inviteRole === 'AGENCY_MANAGER'
              ? [PERMISSIONS.LISTING_CREATE, PERMISSIONS.LISTING_READ_ORG, PERMISSIONS.LISTING_UPDATE_ORG, PERMISSIONS.CRM_READ_ORG, PERMISSIONS.CRM_ASSIGN_LEAD, PERMISSIONS.CRM_UPDATE_LEAD]
              : [PERMISSIONS.LISTING_CREATE, PERMISSIONS.LISTING_READ_ORG, PERMISSIONS.CRM_READ_OWN, PERMISSIONS.CRM_UPDATE_LEAD],
        },
        activeOrganisationId,
      ),
    onSuccess: () => {
      setInviteEmail('');
      setMsg('Team member added with scoped RBAC permissions.');
      void queryClient.invalidateQueries({ queryKey: ['biz-agency-details'] });
    },
    onError: (err) => setMsg(err instanceof Error ? err.message : 'Unable to add member'),
  });

  if (!activeOrganisationId) {
    return (
      <EmptyState
        title="Select an Organisation Workspace"
        description="Use the workspace switcher in the top bar to manage an Agency, Brokerage, or Organisation team."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#101010]">{org?.name || 'Agency Operations'}</h1>
          <p className="text-xs text-[#525252]">Branches, team permissions, inventory governance, and brokerage analytics.</p>
        </div>
        {org && <Badge tone={org.verificationStatus === 'VERIFIED' ? 'success' : 'warning'}>{org.verificationStatus}</Badge>}
      </div>

      {msg && <div className="rounded-lg bg-[#F7F7F8] border border-[#E5E5E5] p-3 text-xs font-semibold">{msg}</div>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard label="Shared Listings" value={analytics?.listingsCount ?? 0} />
        <KpiMetricCard label="Active Staff" value={analytics?.membersCount ?? 0} />
        <KpiMetricCard label="Converted Deals" value={analytics?.convertedDeals ?? 0} />
        <KpiMetricCard label="Recorded Commissions" value={formatCurrencyAmount(analytics?.totalCommissionRecorded ?? 0, 'INR', true)} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Branches</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {(org?.branches || []).map((b) => (
              <div key={b.id} className="flex items-center justify-between rounded-lg border border-[#E5E5E5] p-3 text-xs">
                <span className="font-bold">{b.name}</span>
                <Badge tone="neutral">{b.code}</Badge>
              </div>
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addBranchMut.mutate();
              }}
              className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E5E5E5]"
            >
              <Input placeholder="Branch name" required value={branchName} onChange={(e) => setBranchName(e.target.value)} className="col-span-2" />
              <Input placeholder="Code" required value={branchCode} onChange={(e) => setBranchCode(e.target.value)} />
              <Button type="submit" size="sm" variant="outline" className="col-span-3">Add Branch</Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Team Members & RBAC</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {(org?.members || []).map((m) => (
              <div key={m.id} className="flex items-center justify-between rounded-lg border border-[#E5E5E5] p-3 text-xs">
                <div>
                  <p className="font-bold">{m.user.fullName}</p>
                  <p className="text-[#525252]">{m.user.email}</p>
                </div>
                <Badge tone="dark">{m.memberRole}</Badge>
              </div>
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                inviteMut.mutate();
              }}
              className="space-y-2 border-t border-[#E5E5E5] pt-3"
            >
              <Label>Invite Existing User by Email</Label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Input type="email" required placeholder="agent@example.com" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} />
                <Select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
                  <option value="AGENCY_AGENT">Agency Agent</option>
                  <option value="AGENCY_MANAGER">Agency Manager</option>
                </Select>
              </div>
              <Button type="submit" size="sm" variant="primary">Add Staff Member</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
