'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { formatCurrencyAmount } from '@aod/design-system';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Input, Label, Select } from '@aod/ui';
import { businessApi, useBusinessStore } from '@/lib/business-store';

interface PmDashboardPayload {
  availableProperties?: Array<{ id: string; propertyId: string; referenceCode: string; title: string }>;
  portfolio: Array<{
    id: string;
    ownerName: string;
    ownerEmail: string;
    occupancyState: string;
    property: { addressLine: string; city: { name: string }; locality: { name: string } };
    rentalAgreements: Array<{
      id: string;
      tenantName: string;
      monthlyRent: string | number;
      endDate: string;
      status: string;
      rentSchedules: Array<{ id: string; dueDate: string; amountDue: string | number; status: string }>;
    }>;
    maintenanceRequests: Array<{ id: string; title: string; status: string; priority: string }>;
    ownerStatements: Array<{ id: string; periodLabel: string; netPayout: string | number }>;
  }>;
}

export default function BusinessPropertyManagementPage() {
  const queryClient = useQueryClient();
  const { activeOrganisationId } = useBusinessStore();
  const [showAddProp, setShowAddProp] = React.useState(false);
  const [notice, setNotice] = React.useState<{ ok?: string; err?: string }>({});
  const [propForm, setPropForm] = React.useState({
    propertyId: '',
    ownerName: '',
    ownerEmail: '',
    addressLine: '',
    postalCode: '560038',
    managementFeePct: 8,
  });
  const [leaseByMp, setLeaseByMp] = React.useState<Record<string, { tenantName: string; tenantEmail: string; tenantPhone: string; monthlyRent: number; securityDeposit: number }>>({});
  const [maintByMp, setMaintByMp] = React.useState<Record<string, { title: string; description: string; reportedByName: string }>>({});

  const { data } = useQuery({
    queryKey: ['pm-dashboard', activeOrganisationId],
    queryFn: async () => (await businessApi.get<PmDashboardPayload>('/workspace/property-management/dashboard', undefined, activeOrganisationId)).data,
    enabled: Boolean(activeOrganisationId),
  });

  const { data: hierarchy } = useQuery({
    queryKey: ['locations-hierarchy'],
    queryFn: async () =>
      (
        await businessApi.get<{
          countries: Array<{ states: Array<{ id: string; cities: Array<{ id: string; localities: Array<{ id: string }> }> }> }>;
        }>('/locations/hierarchy')
      ).data,
  });

  const defaultState = hierarchy?.countries[0]?.states[0];
  const defaultCity = defaultState?.cities[0];
  const defaultLocality = defaultCity?.localities[0];

  const addManagedMut = useMutation({
    mutationFn: async () =>
      businessApi.post(
        '/workspace/property-management/portfolio',
        {
          ...(propForm.propertyId ? { propertyId: propForm.propertyId } : {
            stateId: defaultState?.id,
            cityId: defaultCity?.id,
            localityId: defaultLocality?.id,
            addressLine: propForm.addressLine,
            postalCode: propForm.postalCode,
          }),
          ownerName: propForm.ownerName,
          ownerEmail: propForm.ownerEmail,
          managementFeePct: propForm.managementFeePct,
        },
        activeOrganisationId,
      ),
    onSuccess: () => {
      setShowAddProp(false);
      setNotice({ ok: 'Property added to management portfolio.' });
      void queryClient.invalidateQueries({ queryKey: ['pm-dashboard'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Unable to add managed property' }),
  });

  if (!activeOrganisationId) {
    return (
      <EmptyState
        title="Property Management Workspace Requires an Organisation"
        description="Switch to a Property Management Company workspace in the top bar to manage leases, rent collections, and maintenance."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#101010]">Property Management Operations</h1>
          <p className="text-xs text-[#525252]">Owners, tenants, rental agreements, rent collection, maintenance work orders, and statements.</p>
        </div>
        <Button variant="primary" onClick={() => setShowAddProp((v) => !v)}>
          <Plus className="h-4 w-4" /> Add Managed Property
        </Button>
      </div>

      {notice.ok && <div className="rounded-lg bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">{notice.ok}</div>}
      {notice.err && <div className="rounded-lg bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">{notice.err}</div>}

      {showAddProp && (
        <Card>
          <CardHeader><CardTitle>Onboard Property into Portfolio</CardTitle></CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addManagedMut.mutate();
              }}
              className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs"
            >
              <div>
                <Label>Existing Org Property (Optional)</Label>
                <Select value={propForm.propertyId} onChange={(e) => setPropForm((f) => ({ ...f, propertyId: e.target.value }))}>
                  <option value="">Create new address inline</option>
                  {(data?.availableProperties || []).map((p) => (
                    <option key={p.id} value={p.propertyId}>{p.referenceCode} — {p.title}</option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Management Fee (%)</Label>
                <Input type="number" step="0.5" value={propForm.managementFeePct} onChange={(e) => setPropForm((f) => ({ ...f, managementFeePct: Number(e.target.value) || 8 }))} />
              </div>
              <div>
                <Label>Owner Name</Label>
                <Input required value={propForm.ownerName} onChange={(e) => setPropForm((f) => ({ ...f, ownerName: e.target.value }))} />
              </div>
              <div>
                <Label>Owner Email</Label>
                <Input type="email" required value={propForm.ownerEmail} onChange={(e) => setPropForm((f) => ({ ...f, ownerEmail: e.target.value }))} />
              </div>
              {!propForm.propertyId && (
                <>
                  <div>
                    <Label>Street / Flat Address</Label>
                    <Input required value={propForm.addressLine} onChange={(e) => setPropForm((f) => ({ ...f, addressLine: e.target.value }))} />
                  </div>
                  <div>
                    <Label>Postal Code</Label>
                    <Input required value={propForm.postalCode} onChange={(e) => setPropForm((f) => ({ ...f, postalCode: e.target.value }))} />
                  </div>
                </>
              )}
              <div className="sm:col-span-2 flex gap-2">
                <Button type="submit" variant="primary" loading={addManagedMut.isPending}>Save Managed Property</Button>
                <Button type="button" variant="outline" onClick={() => setShowAddProp(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {(data?.portfolio || []).length === 0 ? (
        <EmptyState title="No managed properties in portfolio" description="Add properties under management above to track leases and maintenance." />
      ) : (
        <div className="space-y-5">
          {data!.portfolio.map((mp) => {
            const leaseDraft = leaseByMp[mp.id] || { tenantName: '', tenantEmail: '', tenantPhone: '+919800000001', monthlyRent: 45000, securityDeposit: 150000 };
            const maintDraft = maintByMp[mp.id] || { title: '', description: '', reportedByName: mp.ownerName };
            return (
              <Card key={mp.id}>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle>{mp.property.addressLine}</CardTitle>
                      <p className="text-xs text-[#525252]">
                        {mp.property.locality.name}, {mp.property.city.name} • Owner: {mp.ownerName} ({mp.ownerEmail})
                      </p>
                    </div>
                    <Badge tone={mp.occupancyState === 'OCCUPIED' ? 'success' : 'warning'}>{mp.occupancyState}</Badge>
                  </div>
                </CardHeader>
                <CardContent className="grid grid-cols-1 gap-5 lg:grid-cols-3 text-xs">
                  <div className="space-y-3">
                    <h3 className="font-bold uppercase text-[#525252]">Rental Agreements</h3>
                    {mp.rentalAgreements.map((ag) => (
                      <div key={ag.id} className="rounded border border-[#E5E5E5] p-3 space-y-1.5">
                        <p className="font-bold text-[#101010]">{ag.tenantName}</p>
                        <p>Rent: <strong>{formatCurrencyAmount(Number(ag.monthlyRent), 'INR')}</strong>/mo</p>
                        <p className="text-[#525252]">Ends: {new Date(ag.endDate).toLocaleDateString()}</p>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            await businessApi.post(
                              `/workspace/property-management/agreements/${ag.id}/payments`,
                              { paidAmount: Number(ag.monthlyRent), paymentMethod: 'BANK_TRANSFER' },
                              activeOrganisationId,
                            );
                            void queryClient.invalidateQueries({ queryKey: ['pm-dashboard'] });
                          }}
                        >
                          Record Rent Receipt
                        </Button>
                      </div>
                    ))}
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const now = new Date();
                        const end = new Date(Date.now() + 335 * 86400000);
                        await businessApi.post(
                          `/workspace/property-management/${mp.id}/agreements`,
                          { ...leaseDraft, startDate: now.toISOString(), endDate: end.toISOString() },
                          activeOrganisationId,
                        );
                        setLeaseByMp((p) => ({ ...p, [mp.id]: { ...leaseDraft, tenantName: '', tenantEmail: '' } }));
                        void queryClient.invalidateQueries({ queryKey: ['pm-dashboard'] });
                      }}
                      className="space-y-2 rounded bg-[#F7F7F8] p-3"
                    >
                      <p className="font-bold">Create Rental Agreement</p>
                      <Input required placeholder="Tenant name" value={leaseDraft.tenantName} onChange={(e) => setLeaseByMp((p) => ({ ...p, [mp.id]: { ...leaseDraft, tenantName: e.target.value } }))} />
                      <Input type="email" required placeholder="Tenant email" value={leaseDraft.tenantEmail} onChange={(e) => setLeaseByMp((p) => ({ ...p, [mp.id]: { ...leaseDraft, tenantEmail: e.target.value } }))} />
                      <Input type="number" required placeholder="Monthly rent" value={leaseDraft.monthlyRent} onChange={(e) => setLeaseByMp((p) => ({ ...p, [mp.id]: { ...leaseDraft, monthlyRent: Number(e.target.value) || 0 } }))} />
                      <Button type="submit" size="sm" variant="dark">Activate Lease</Button>
                    </form>
                  </div>

                  <div className="space-y-3">
                    <h3 className="font-bold uppercase text-[#525252]">Maintenance Requests</h3>
                    {mp.maintenanceRequests.map((mr) => (
                      <div key={mr.id} className="rounded border border-[#E5E5E5] p-3 space-y-2">
                        <div className="flex justify-between font-bold">
                          <span>{mr.title}</span>
                          <Badge tone={mr.status === 'RESOLVED' ? 'success' : 'warning'}>{mr.status}</Badge>
                        </div>
                        {mr.status !== 'RESOLVED' && (
                          <Button
                            size="sm"
                            variant="dark"
                            onClick={async () => {
                              await businessApi.patch(
                                `/workspace/property-management/maintenance/${mr.id}`,
                                { status: 'RESOLVED' },
                                activeOrganisationId,
                              );
                              void queryClient.invalidateQueries({ queryKey: ['pm-dashboard'] });
                            }}
                          >
                            Mark Resolved
                          </Button>
                        )}
                      </div>
                    ))}
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        await businessApi.post(`/workspace/property-management/${mp.id}/maintenance`, maintDraft, activeOrganisationId);
                        setMaintByMp((p) => ({ ...p, [mp.id]: { ...maintDraft, title: '', description: '' } }));
                        void queryClient.invalidateQueries({ queryKey: ['pm-dashboard'] });
                      }}
                      className="space-y-2 rounded bg-[#F7F7F8] p-3"
                    >
                      <p className="font-bold">Log Maintenance Work Order</p>
                      <Input required placeholder="Issue title" value={maintDraft.title} onChange={(e) => setMaintByMp((p) => ({ ...p, [mp.id]: { ...maintDraft, title: e.target.value } }))} />
                      <Input required placeholder="Description" value={maintDraft.description} onChange={(e) => setMaintByMp((p) => ({ ...p, [mp.id]: { ...maintDraft, description: e.target.value } }))} />
                      <Button type="submit" size="sm" variant="outline">Create Work Order</Button>
                    </form>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-bold uppercase text-[#525252]">Owner Statements</h3>
                    {mp.ownerStatements.map((st) => (
                      <div key={st.id} className="rounded border border-[#E5E5E5] p-3 flex justify-between">
                        <span className="font-bold">{st.periodLabel}</span>
                        <span className="font-extrabold text-[#14532D] tabular-nums">
                          Net {formatCurrencyAmount(Number(st.netPayout), 'INR')}
                        </span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
