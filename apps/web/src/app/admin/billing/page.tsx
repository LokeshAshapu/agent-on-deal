'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatCurrencyAmount } from '@aod/design-system';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, DataTable, Input, Label, Select } from '@aod/ui';
import { adminApi } from '@/lib/admin-store';

interface AdminBillingOverview {
  plans: Array<{
    id: string;
    code: string;
    name: string;
    tier: string;
    currency: string;
    monthlyPrice: string | number;
    annualPrice: string | number;
    maxActiveListings: number;
    isActive: boolean;
  }>;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    totalAmount: string | number;
    currency: string;
    status: string;
    issuedAt: string;
    payments: Array<{
      id: string;
      provider: string;
      providerOrderId?: string | null;
      providerPaymentId?: string | null;
      amount: string | number;
      status: string;
    }>;
  }>;
  campaigns: Array<{
    id: string;
    name: string;
    placementType: string;
    status: string;
    budget: string | number;
    currency: string;
    organisation?: { name: string } | null;
  }>;
}

export default function AdminBillingPage() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = React.useState<{ ok?: string; err?: string }>({});
  const [planForm, setPlanForm] = React.useState({
    code: '',
    name: '',
    tier: 'AGENCY',
    description: 'Professional brokerage inventory and CRM allocation.',
    monthlyPrice: 4999,
    annualPrice: 49990,
    maxActiveListings: 50,
    monthlyLeadCredits: 100,
    featuredCredits: 5,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['admin-billing-overview'],
    queryFn: async () => (await adminApi.get<AdminBillingOverview>('/admin/billing/overview')).data,
  });

  const createPlanMut = useMutation({
    mutationFn: async () => adminApi.post('/subscriptions/plans', planForm),
    onSuccess: () => {
      setPlanForm((p) => ({ ...p, code: '', name: '' }));
      setNotice({ ok: 'Subscription plan created and active.' });
      void queryClient.invalidateQueries({ queryKey: ['admin-billing-overview'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Unable to create plan' }),
  });

  const refundMut = useMutation({
    mutationFn: async ({ paymentId, amount }: { paymentId: string; amount: number }) =>
      adminApi.post(`/payments/${paymentId}/refund`, { amount, reason: 'Admin Razorpay Test Refund' }),
    onSuccess: () => {
      setNotice({ ok: 'Refund processed against payment record.' });
      void queryClient.invalidateQueries({ queryKey: ['admin-billing-overview'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Refund failed' }),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#101010]">Subscriptions, Invoices, Razorpay Refunds & Ads</h1>
        <p className="text-xs text-[#525252]">Configured monetisation tiers, captured Razorpay payments, refunds, and ad placements.</p>
      </div>

      {notice.ok && <div className="rounded-lg bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">{notice.ok}</div>}
      {notice.err && <div className="rounded-lg bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">{notice.err}</div>}

      <Card>
        <CardHeader><CardTitle>Create Subscription Plan</CardTitle></CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createPlanMut.mutate();
            }}
            className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs"
          >
            <div>
              <Label>Plan Code</Label>
              <Input required value={planForm.code} onChange={(e) => setPlanForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} placeholder="ENTERPRISE_2026" />
            </div>
            <div>
              <Label>Plan Name</Label>
              <Input required value={planForm.name} onChange={(e) => setPlanForm((f) => ({ ...f, name: e.target.value }))} placeholder="Enterprise Brokerage" />
            </div>
            <div>
              <Label>Tier</Label>
              <Select value={planForm.tier} onChange={(e) => setPlanForm((f) => ({ ...f, tier: e.target.value }))}>
                <option value="FREE">FREE</option>
                <option value="STARTER">STARTER</option>
                <option value="PROFESSIONAL">PROFESSIONAL</option>
                <option value="AGENCY">AGENCY</option>
                <option value="ENTERPRISE">ENTERPRISE</option>
                <option value="DEVELOPER">DEVELOPER</option>
                <option value="DEVELOPER_ENTERPRISE">DEVELOPER_ENTERPRISE</option>
                <option value="PROPERTY_MANAGER">PROPERTY_MANAGER</option>
              </Select>
            </div>
            <div>
              <Label>Monthly Price (INR)</Label>
              <Input type="number" required value={planForm.monthlyPrice} onChange={(e) => setPlanForm((f) => ({ ...f, monthlyPrice: Number(e.target.value) || 0 }))} />
            </div>
            <div>
              <Label>Annual Price (INR)</Label>
              <Input type="number" required value={planForm.annualPrice} onChange={(e) => setPlanForm((f) => ({ ...f, annualPrice: Number(e.target.value) || 0 }))} />
            </div>
            <div>
              <Label>Max Active Listings</Label>
              <Input type="number" required value={planForm.maxActiveListings} onChange={(e) => setPlanForm((f) => ({ ...f, maxActiveListings: Number(e.target.value) || 10 }))} />
            </div>
            <div className="sm:col-span-3">
              <Button type="submit" variant="primary" loading={createPlanMut.isPending}>Add Plan</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <DataTable
        loading={isLoading}
        rows={data?.plans || []}
        rowKey={(r) => r.id}
        columns={[
          { key: 'code', header: 'Plan Code', render: (r) => <span className="font-mono text-xs font-bold">{r.code}</span> },
          { key: 'name', header: 'Name', render: (r) => <span className="font-bold">{r.name}</span> },
          { key: 'tier', header: 'Tier', render: (r) => <Badge tone="dark">{r.tier}</Badge> },
          { key: 'monthly', header: 'Monthly', render: (r) => <span className="tabular-nums">{formatCurrencyAmount(Number(r.monthlyPrice), r.currency)}</span> },
          { key: 'annual', header: 'Annual', render: (r) => <span className="tabular-nums">{formatCurrencyAmount(Number(r.annualPrice), r.currency)}</span> },
          { key: 'limit', header: 'Listing Limit', render: (r) => <span>{r.maxActiveListings}</span> },
        ]}
      />

      <Card>
        <CardHeader><CardTitle>Invoices, Razorpay Transactions & Test Refunds</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-xs">
          {(data?.invoices || []).map((inv) => (
            <div key={inv.id} className="rounded-lg border border-[#E5E5E5] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-bold">{inv.invoiceNumber}</span>
                <div className="flex items-center gap-2">
                  <span className="font-bold tabular-nums">{formatCurrencyAmount(Number(inv.totalAmount), inv.currency)}</span>
                  <Badge tone={inv.status === 'PAID' ? 'success' : inv.status === 'FAILED' ? 'red' : 'warning'}>{inv.status}</Badge>
                </div>
              </div>
              {inv.payments.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-[#F7F7F8] p-2">
                  <span className="font-mono">
                    {p.provider.toUpperCase()} • Order: {p.providerOrderId || 'N/A'} • Payment: {p.providerPaymentId || 'Pending'} ({p.status})
                  </span>
                  {p.status === 'CAPTURED' && (
                    <Button
                      size="sm"
                      variant="destructive"
                      loading={refundMut.isPending}
                      onClick={() => refundMut.mutate({ paymentId: p.id, amount: Number(p.amount) })}
                    >
                      Issue Test Refund
                    </Button>
                  )}
                </div>
              ))}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Advertising Campaigns ({(data?.campaigns || []).length})</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-xs">
          {(data?.campaigns || []).map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded border border-[#E5E5E5] p-3">
              <div>
                <p className="font-bold">{c.name}</p>
                <p className="text-[#525252]">{c.placementType} • {c.organisation?.name || 'Platform'}</p>
              </div>
              <Badge tone="info">{c.status}</Badge>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
