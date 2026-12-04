'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, DataTable } from '@aod/ui';
import { adminApi } from '@/lib/admin-store';

interface VerificationRow {
  id: string;
  subjectType: string;
  status: string;
  reviewNotes?: string | null;
  subjectUser?: { fullName: string; email: string } | null;
  organisation?: { name: string; type: string } | null;
  listing?: { referenceCode: string; title: string } | null;
  documents: Array<{ id: string; docType: string; fileName: string }>;
}

export default function AdminVerificationPage() {
  const queryClient = useQueryClient();
  const { data: cases, isLoading } = useQuery({
    queryKey: ['admin-verification-cases'],
    queryFn: async () => (await adminApi.get<VerificationRow[]>('/admin/verification/cases')).data,
  });

  const decide = async (id: string, status: 'VERIFIED' | 'REJECTED') => {
    await adminApi.patch(`/admin/verification/cases/${id}`, {
      status,
      reviewNotes: status === 'VERIFIED' ? 'Evidence validated by compliance desk' : 'Insufficient documentation provided',
    });
    void queryClient.invalidateQueries({ queryKey: ['admin-verification-cases'] });
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-widest text-[#525252]">
          Administration / Verification Queue
        </p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#101010]">Verification Queue</h1>
        <p className="mt-1 text-xs text-[#525252]">Verified labels are awarded only after evidence review is completed here.</p>
      </div>

      <DataTable
        loading={isLoading}
        rows={cases || []}
        rowKey={(r) => r.id}
        columns={[
          { key: 'type', header: 'Subject Type', render: (r) => <Badge tone="dark">{r.subjectType}</Badge> },
          {
            key: 'entity',
            header: 'Entity / Listing',
            render: (r) => (
              <div className="text-xs">
                <p className="font-bold">{r.organisation?.name || r.listing?.title || r.subjectUser?.fullName}</p>
                <p className="text-[#525252]">{r.documents.map((d) => `${d.docType}: ${d.fileName}`).join(', ') || 'No files'}</p>
              </div>
            ),
          },
          { key: 'status', header: 'Status', render: (r) => <Badge tone={r.status === 'VERIFIED' ? 'success' : 'warning'}>{r.status}</Badge> },
          {
            key: 'actions',
            header: 'Decision',
            render: (r) => (
              <div className="flex gap-2">
                <Button size="sm" variant="primary" onClick={() => decide(r.id, 'VERIFIED')}>Approve Verified</Button>
                <Button size="sm" variant="destructive" onClick={() => decide(r.id, 'REJECTED')}>Reject</Button>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
