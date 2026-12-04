'use client';

import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatCurrencyAmount } from '@aod/design-system';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, DataTable, Input } from '@aod/ui';
import { adminApi } from '@/lib/admin-store';

interface ModerationQueuePayload {
  listings: Array<{
    id: string;
    referenceCode: string;
    title: string;
    listingStatus: string;
    price: string | number;
    currency: string;
    isFeatured: boolean;
    property: { city: { name: string }; locality: { name: string } };
    createdBy: { fullName: string; email: string };
  }>;
  projects: Array<{
    id: string;
    name: string;
    status: string;
    reraNumber?: string | null;
    city: { name: string };
    developer: { organisation: { name: string } };
  }>;
  reports: Array<{ id: string; targetType: string; reasonCategory: string; details: string; status: string }>;
}

export default function AdminModerationPage() {
  const queryClient = useQueryClient();
  const [reasonText, setReasonText] = React.useState('Verified content compliance against platform guidelines');
  const [notice, setNotice] = React.useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-moderation'],
    queryFn: async () => (await adminApi.get<ModerationQueuePayload>('/admin/moderation')).data,
  });

  const moderate = async (id: string, action: string, isFeatured?: boolean) => {
    await adminApi.patch(`/admin/moderation/listings/${id}`, {
      action,
      reason: reasonText,
      isFeatured,
    });
    setNotice(`Listing transitioned to ${action}.`);
    void queryClient.invalidateQueries({ queryKey: ['admin-moderation'] });
  };

  const moderateProject = async (id: string, action: string, isFeatured?: boolean) => {
    await adminApi.patch(`/admin/moderation/projects/${id}`, {
      action,
      reason: reasonText,
      isFeatured,
    });
    setNotice(`Developer project transitioned to ${action}.`);
    void queryClient.invalidateQueries({ queryKey: ['admin-moderation'] });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#101010]">Listing & Project Moderation + Reports</h1>
        <p className="text-xs text-[#525252]">Approve, request changes, reject, or feature marketplace listings and developer projects with logged reasons.</p>
      </div>

      {notice && <div className="rounded-lg bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">{notice}</div>}

      <Card>
        <CardContent className="p-4 flex flex-wrap items-center gap-3">
          <span className="text-xs font-bold">Default Moderation Reason:</span>
          <Input value={reasonText} onChange={(e) => setReasonText(e.target.value)} className="max-w-lg" />
        </CardContent>
      </Card>

      <DataTable
        loading={isLoading}
        rows={data?.listings || []}
        rowKey={(r) => r.id}
        columns={[
          { key: 'ref', header: 'Ref', render: (r) => <span className="font-mono text-xs font-bold">{r.referenceCode}</span> },
          {
            key: 'title',
            header: 'Listing & Owner',
            render: (r) => (
              <div>
                <p className="font-bold text-sm">{r.title}</p>
                <p className="text-xs text-[#525252]">{r.property.locality.name}, {r.property.city.name} • {r.createdBy.email}</p>
              </div>
            ),
          },
          { key: 'price', header: 'Price', render: (r) => <span className="font-bold tabular-nums">{formatCurrencyAmount(Number(r.price), r.currency, true)}</span> },
          { key: 'status', header: 'Status', render: (r) => <Badge tone={r.listingStatus === 'PUBLISHED' ? 'success' : 'warning'}>{r.listingStatus}</Badge> },
          {
            key: 'actions',
            header: 'Moderation Actions',
            render: (r) => (
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="primary" onClick={() => moderate(r.id, 'PUBLISHED', true)}>Approve & Publish</Button>
                <Button size="sm" variant="outline" onClick={() => moderate(r.id, 'CHANGES_REQUESTED')}>Request Changes</Button>
                <Button size="sm" variant="destructive" onClick={() => moderate(r.id, 'REJECTED')}>Reject</Button>
              </div>
            ),
          },
        ]}
      />

      <Card>
        <CardHeader><CardTitle>Developer Projects Queue ({(data?.projects || []).length})</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-xs">
          {(data?.projects || []).map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#E5E5E5] p-3">
              <div>
                <p className="font-bold text-sm">{p.name}</p>
                <p className="text-[#525252]">{p.developer.organisation.name} • {p.city.name} {p.reraNumber ? `• ${p.reraNumber}` : ''}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={p.status === 'PUBLISHED' ? 'success' : 'warning'}>{p.status}</Badge>
                <Button size="sm" variant="primary" onClick={() => moderateProject(p.id, 'PUBLISHED', true)}>Publish</Button>
                <Button size="sm" variant="destructive" onClick={() => moderateProject(p.id, 'REJECTED')}>Reject</Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>User Abuse & Quality Reports ({(data?.reports || []).length})</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-xs">
          {(data?.reports || []).map((rep) => (
            <div key={rep.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#E5E5E5] p-3">
              <div>
                <p className="font-bold">{rep.targetType} • {rep.reasonCategory}</p>
                <p className="text-[#525252]">{rep.details}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={rep.status === 'RESOLVED' ? 'success' : 'warning'}>{rep.status}</Badge>
                {rep.status === 'OPEN' && (
                  <>
                    <Button
                      size="sm"
                      variant="dark"
                      onClick={async () => {
                        await adminApi.patch(`/admin/reports/${rep.id}`, { status: 'RESOLVED', resolutionNote: reasonText });
                        void queryClient.invalidateQueries({ queryKey: ['admin-moderation'] });
                      }}
                    >
                      Resolve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        await adminApi.patch(`/admin/reports/${rep.id}`, { status: 'DISMISSED', resolutionNote: 'Reviewed' });
                        void queryClient.invalidateQueries({ queryKey: ['admin-moderation'] });
                      }}
                    >
                      Dismiss
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
