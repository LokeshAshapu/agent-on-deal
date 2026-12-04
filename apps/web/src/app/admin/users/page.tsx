'use client';

import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, DataTable, Input } from '@aod/ui';
import { adminApi } from '@/lib/admin-store';

interface AdminUserRow {
  id: string;
  fullName: string;
  email: string;
  status: string;
  emailVerified: boolean;
  userRoles: Array<{ role: { code: string } }>;
  organisationMemberships: Array<{ organisation: { name: string } }>;
}

export default function AdminUsersPage() {
  const queryClient = useQueryClient();
  const [q, setQ] = React.useState('');

  const { data: users, isLoading } = useQuery({
    queryKey: ['admin-users', q],
    queryFn: async () => (await adminApi.get<AdminUserRow[]>('/admin/users', { q: q || undefined })).data,
  });

  const toggleStatus = async (u: AdminUserRow) => {
    const nextStatus = u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    await adminApi.patch(`/admin/users/${u.id}/status`, {
      status: nextStatus,
      reason: 'Administrative status review',
    });
    void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#101010]">Users, Roles & Organisations</h1>
          <p className="text-xs text-[#525252]">Inspect multi-role accounts, organisation memberships, and account statuses.</p>
        </div>
        <div className="w-72">
          <Input placeholder="Search by name or email..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      <DataTable
        loading={isLoading}
        rows={users || []}
        rowKey={(r) => r.id}
        columns={[
          {
            key: 'user',
            header: 'Account',
            render: (r) => (
              <div className="text-xs">
                <p className="font-bold text-[#101010]">{r.fullName}</p>
                <p className="text-[#525252]">{r.email}</p>
              </div>
            ),
          },
          {
            key: 'roles',
            header: 'Roles',
            render: (r) => (
              <div className="flex flex-wrap gap-1">
                {r.userRoles.map((ur) => (
                  <Badge key={ur.role.code} tone="neutral">{ur.role.code}</Badge>
                ))}
              </div>
            ),
          },
          {
            key: 'orgs',
            header: 'Organisations',
            render: (r) => <span className="text-xs">{r.organisationMemberships.map((m) => m.organisation.name).join(', ') || '—'}</span>,
          },
          { key: 'status', header: 'Status', render: (r) => <Badge tone={r.status === 'ACTIVE' ? 'success' : 'red'}>{r.status}</Badge> },
          {
            key: 'action',
            header: 'Action',
            render: (r) => (
              <Button size="sm" variant={r.status === 'ACTIVE' ? 'outline' : 'primary'} onClick={() => toggleStatus(r)}>
                {r.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
              </Button>
            ),
          },
        ]}
      />
    </div>
  );
}
