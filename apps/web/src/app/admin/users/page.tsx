'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldAlert, UserCog, X } from 'lucide-react';
import type { AdminUserRow } from '@aod/api-client';
import { SystemRole } from '@aod/types';
import { Badge, Button, Card, CardContent, DataTable, EmptyState, Input } from '@aod/ui';
import { adminApi, useAdminStore } from '@/lib/admin-store';

export default function AdminUsersPage() {
  const queryClient = useQueryClient();
  const { user: currentUser } = useAdminStore();
  const [search, setSearch] = React.useState('');
  const [roleFilter, setRoleFilter] = React.useState('');
  const [editingUser, setEditingUser] = React.useState<AdminUserRow | null>(null);
  const [selectedRoles, setSelectedRoles] = React.useState<string[]>([]);
  const [formError, setFormError] = React.useState<string | null>(null);

  const isSuperAdmin = Boolean(currentUser?.roles?.includes(SystemRole.SUPER_ADMIN));

  const usersQuery = useQuery({
    queryKey: ['core-admin-users', search, roleFilter],
    enabled: isSuperAdmin,
    queryFn: async () =>
      (
        await adminApi.core.admin.listUsers({
          search: search.trim() || undefined,
          role: roleFilter || undefined,
        })
      ).data,
  });

  const updateRolesMutation = useMutation({
    mutationFn: async (payload: { userId: string; roleCodes: string[] }) =>
      (await adminApi.core.admin.updateUserRoles(payload.userId, payload.roleCodes)).data,
    onSuccess: () => {
      setEditingUser(null);
      setFormError(null);
      void queryClient.invalidateQueries({ queryKey: ['core-admin-users'] });
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : 'Failed to update roles.');
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: async (u: AdminUserRow) => {
      const nextStatus = u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
      return (
        await adminApi.core.admin.updateUserStatus(u.id, {
          status: nextStatus,
          reason: 'Super Admin role & account review',
        })
      ).data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['core-admin-users'] });
    },
  });

  const openRoleEditor = (u: AdminUserRow) => {
    setEditingUser(u);
    setSelectedRoles(
      u.userRoles
        .map((ur) => ur.role.code)
        .filter((code) => code === SystemRole.INDEPENDENT_AGENT || code === SystemRole.SUPER_ADMIN),
    );
    setFormError(null);
  };

  const toggleRoleCode = (code: string) => {
    setSelectedRoles((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code],
    );
  };

  if (!isSuperAdmin) {
    return (
      <EmptyState
        icon={<ShieldAlert className="h-8 w-8 text-[#DC2626]" />}
        title="Super Admin Access Required"
        description="Role assignment and platform privilege management are restricted to Super Administrator accounts."
      />
    );
  }

  const users = usersQuery.data?.users ?? [];
  const roles = (usersQuery.data?.roles ?? []).filter(
    (r) => r.code === SystemRole.INDEPENDENT_AGENT || r.code === SystemRole.SUPER_ADMIN,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-[#DC2626]">
            Super Admin / Role Governance
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#101010]">
            Users &amp; Role Management
          </h1>
          <p className="mt-1 text-xs text-[#525252]">
            Assign or revoke platform and agent roles, inspect organisation memberships, and manage account status.
          </p>
        </div>
        <div className="w-full sm:w-72">
          <Input
            aria-label="Search users by name or email"
            placeholder="Search by name or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {roles.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRoleFilter('')}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
              roleFilter === ''
                ? 'border-[#111111] bg-[#111111] text-white'
                : 'border-[#E5E5E5] bg-white text-[#525252] hover:bg-[#FAFAFA]'
            }`}
          >
            All Roles
          </button>
          {roles.map((role) => (
            <button
              key={role.id}
              type="button"
              onClick={() => setRoleFilter(role.code)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                roleFilter === role.code
                  ? 'border-[#DC2626] bg-[#FEF2F2] text-[#991B1B]'
                  : 'border-[#E5E5E5] bg-white text-[#525252] hover:bg-[#FAFAFA]'
              }`}
            >
              {role.code}
            </button>
          ))}
        </div>
      )}

      <DataTable
        loading={usersQuery.isLoading}
        rows={users}
        rowKey={(r) => r.id}
        emptyTitle="No matching users"
        emptyDescription="Try clearing the search term or role filter."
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
            header: 'Assigned Roles',
            render: (r) => (
              <div className="flex flex-wrap gap-1">
                {r.userRoles.map((ur) => (
                  <Badge
                    key={ur.role.code}
                    tone={ur.role.code === SystemRole.SUPER_ADMIN ? 'red' : 'neutral'}
                  >
                    {ur.role.code}
                  </Badge>
                ))}
              </div>
            ),
          },
          {
            key: 'orgs',
            header: 'Organisations',
            render: (r) => (
              <span className="text-xs text-[#525252]">
                {r.organisationMemberships.map((m) => m.organisation.name).join(', ') || '—'}
              </span>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            render: (r) => (
              <Badge tone={r.status === 'ACTIVE' ? 'success' : 'red'}>{r.status}</Badge>
            ),
          },
          {
            key: 'action',
            header: 'Actions',
            render: (r) => (
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => openRoleEditor(r)}>
                  <UserCog className="h-3.5 w-3.5" />
                  Manage Roles
                </Button>
                <Button
                  size="sm"
                  variant={r.status === 'ACTIVE' ? 'outline' : 'primary'}
                  disabled={updateStatusMutation.isPending || r.id === currentUser?.id}
                  onClick={() => updateStatusMutation.mutate(r)}
                >
                  {r.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
                </Button>
              </div>
            ),
          },
        ]}
      />

      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#101010]/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="role-modal-title"
        >
          <Card className="w-full max-w-lg border-[#E5E5E5] bg-white shadow-2xl">
            <CardContent className="p-5 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-[#E5E5E5] pb-3">
                <div>
                  <h2 id="role-modal-title" className="text-base font-bold text-[#101010]">
                    Manage Roles — {editingUser.fullName}
                  </h2>
                  <p className="text-xs text-[#525252]">{editingUser.email}</p>
                </div>
                <button
                  type="button"
                  aria-label="Close role editor"
                  onClick={() => setEditingUser(null)}
                  className="rounded-lg p-1.5 text-[#525252] hover:bg-[#F5F5F5]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {editingUser.id === currentUser?.id && (
                <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E]">
                  You are editing your own account. <strong>SUPER_ADMIN</strong> must remain checked.
                </div>
              )}

              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {roles.map((role) => {
                  const checked = selectedRoles.includes(role.code);
                  const lockedSelf =
                    editingUser.id === currentUser?.id && role.code === SystemRole.SUPER_ADMIN;
                  return (
                    <label
                      key={role.id}
                      className={`flex items-start gap-3 rounded-xl border p-3 text-xs transition-colors cursor-pointer ${
                        checked
                          ? 'border-[#FCA5A5] bg-[#FEF2F2]/60'
                          : 'border-[#E5E5E5] bg-white hover:bg-[#FAFAFA]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={lockedSelf}
                        onChange={() => toggleRoleCode(role.code)}
                        className="mt-0.5 h-4 w-4 accent-[#DC2626]"
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-[#101010]">
                          {role.name}{' '}
                          <span className="font-mono text-[11px] font-medium text-[#525252]">
                            ({role.code})
                          </span>
                        </p>
                        {role.description ? (
                          <p className="mt-0.5 text-[11px] text-[#525252]">{role.description}</p>
                        ) : null}
                      </div>
                    </label>
                  );
                })}
              </div>

              {formError && (
                <p
                  role="alert"
                  className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#991B1B]"
                >
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-[#E5E5E5] pt-3">
                <Button type="button" variant="outline" size="sm" onClick={() => setEditingUser(null)}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  loading={updateRolesMutation.isPending}
                  disabled={selectedRoles.length === 0}
                  onClick={() =>
                    updateRolesMutation.mutate({
                      userId: editingUser.id,
                      roleCodes: selectedRoles,
                    })
                  }
                >
                  Save Roles
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
