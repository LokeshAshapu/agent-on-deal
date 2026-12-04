'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { formatCurrencyAmount } from '@aod/design-system';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, SegmentedTabs } from '@aod/ui';
import { businessApi, useBusinessStore } from '@/lib/business-store';

interface PlanRow {
  id: string;
  code: string;
  name: string;
  tier: string;
  description: string;
  currency: string;
  monthlyPrice: string | number;
  annualPrice: string | number;
  maxActiveListings: number;
  monthlyLeadCredits: number;
  featuredCredits: number;
  crmEnabled: boolean;
}

interface RazorpayWindow extends Window {
  Razorpay?: new (options: Record<string, unknown>) => {
    open: () => void;
    on: (event: string, cb: (payload: { error?: { description?: string } }) => void) => void;
  };
}

function loadRazorpayCheckoutScript(): Promise<boolean> {
  return new Promise((resolve) => {
    const win = window as RazorpayWindow;
    if (win.Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function BusinessBillingPage() {
  const queryClient = useQueryClient();
  const { user, activeOrganisationId } = useBusinessStore();
  const [interval, setInterval] = React.useState<'MONTHLY' | 'ANNUAL'>('MONTHLY');
  const [gstin, setGstin] = React.useState('');
  const [couponCode, setCouponCode] = React.useState('');
  const [msg, setMsg] = React.useState<{ ok?: string; err?: string }>({});

  const { data: capabilities } = useQuery({
    queryKey: ['public-capabilities-billing'],
    queryFn: async () =>
      (
        await businessApi.get<{
          payment?: { configured: boolean; mode: string; isTestMode?: boolean; message: string; missingEnvKeys?: string[] };
        }>('/integrations/public-capabilities')
      ).data,
  });

  const { data: plans } = useQuery({
    queryKey: ['subscription-plans'],
    queryFn: async () => (await businessApi.get<PlanRow[]>('/subscriptions/plans')).data,
  });

  const { data: summary } = useQuery({
    queryKey: ['my-billing', activeOrganisationId],
    queryFn: async () =>
      (
        await businessApi.get<{
          subscriptions: Array<{ id: string; status: string; interval: string; currentPeriodEnd: string; cancelAtPeriodEnd?: boolean; plan: PlanRow }>;
          invoices: Array<{ id: string; invoiceNumber: string; totalAmount: string | number; status: string; currency: string; payments?: Array<{ id: string; providerOrderId?: string | null; providerPaymentId?: string | null; status: string }> }>;
        }>('/subscriptions/me', undefined, activeOrganisationId)
      ).data,
  });

  const checkoutMut = useMutation({
    mutationFn: async (plan: PlanRow) => {
      const res = await businessApi.post<{
        activatedImmediately?: boolean;
        invoiceNumber?: string;
        isTestMode?: boolean;
        checkoutPayload?: { keyId: string; orderId: string; amount: number; currency: string; isTestMode?: boolean };
      }>(
        '/subscriptions/checkout',
        {
          planId: plan.id,
          interval,
          ...(gstin.trim() ? { gstin: gstin.trim() } : {}),
          ...(couponCode.trim() ? { couponCode: couponCode.trim() } : {}),
        },
        activeOrganisationId,
      );
      return { payload: res.data, plan };
    },
    onSuccess: async ({ payload, plan }) => {
      setMsg({});
      if (payload.activatedImmediately) {
        setMsg({ ok: `Subscription activated immediately (Invoice ${payload.invoiceNumber}).` });
        void queryClient.invalidateQueries({ queryKey: ['my-billing'] });
        return;
      }

      if (!payload.checkoutPayload?.orderId) {
        setMsg({ err: 'Payment order was not returned by Razorpay gateway.' });
        return;
      }

      const loaded = await loadRazorpayCheckoutScript();
      const RazorpayCtor = (window as RazorpayWindow).Razorpay;
      if (!loaded || !RazorpayCtor) {
        setMsg({ err: 'Unable to load Razorpay Checkout script (check browser internet access).' });
        return;
      }

      const rzp = new RazorpayCtor({
        key: payload.checkoutPayload.keyId,
        amount: payload.checkoutPayload.amount,
        currency: payload.checkoutPayload.currency,
        name: 'AGENT ON DEAL',
        description: `${plan.name} (${interval})${payload.checkoutPayload.isTestMode ? ' — TEST MODE' : ''}`,
        order_id: payload.checkoutPayload.orderId,
        prefill: {
          name: user?.fullName || '',
          email: user?.email || '',
          contact: user?.phone || '',
        },
        notes: {
          mode: payload.checkoutPayload.isTestMode ? 'RAZORPAY_TEST_MODE' : 'LIVE',
          planCode: plan.code,
        },
        theme: { color: '#DC2626' },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verified = await businessApi.post<{ invoiceNumber?: string }>(
              '/subscriptions/verify-payment',
              {
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              },
              activeOrganisationId,
            );
            setMsg({
              ok: `Razorpay payment verified and subscription activated! Invoice ${verified.data.invoiceNumber} • Payment ID ${response.razorpay_payment_id}`,
            });
            void queryClient.invalidateQueries({ queryKey: ['my-billing'] });
          } catch (err) {
            setMsg({ err: err instanceof Error ? err.message : 'Payment signature verification failed' });
          }
        },
        modal: {
          ondismiss: () => {
            setMsg({ err: 'Razorpay checkout closed before completion. Pending invoice remains unpaid.' });
          },
        },
      });

      rzp.on('payment.failed', async (failure) => {
        const desc = failure.error?.description || 'Razorpay Test payment failed';
        await businessApi.post(
          '/subscriptions/payment-failed',
          { providerOrderId: payload.checkoutPayload!.orderId, reason: desc },
          activeOrganisationId,
        ).catch(() => undefined);
        setMsg({ err: `Payment failed: ${desc}` });
        void queryClient.invalidateQueries({ queryKey: ['my-billing'] });
      });

      rzp.open();
    },
    onError: (err) => setMsg({ err: err instanceof Error ? err.message : 'Checkout unavailable' }),
  });

  const paymentCap = capabilities?.payment;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#101010]">Subscriptions, Credits & Billing</h1>
          <p className="text-xs text-[#525252]">Backend-enforced listing limits, lead credits, GST invoices, and Razorpay Test Mode checkout.</p>
        </div>
        <SegmentedTabs
          variant="container"
          size="sm"
          tone="dark"
          value={interval}
          onChange={setInterval}
          items={[
            { id: 'MONTHLY', label: 'MONTHLY' },
            { id: 'ANNUAL', label: 'ANNUAL' },
          ]}
        />
      </div>

      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-xs ${
          paymentCap?.configured
            ? 'border-[#BBF7D0] bg-[#DCFCE7] text-[#14532D]'
            : 'border-[#FDE68A] bg-[#FEF3C7] text-[#101010]'
        }`}
      >
        <div className="flex items-start gap-2">
          {paymentCap?.configured ? <ShieldCheck className="h-4 w-4 shrink-0" /> : <ShieldAlert className="h-4 w-4 shrink-0" />}
          <div>
            <p className="font-extrabold">
              {paymentCap?.configured
                ? `RAZORPAY ${paymentCap.isTestMode !== false ? 'TEST MODE' : 'API'} CONNECTED`
                : 'RAZORPAY TEST MODE KEYS NOT CONFIGURED'}
            </p>
            <p>{paymentCap?.message || 'Configure RAZORPAY_KEY_ID (rzp_test_...), RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET in .env.'}</p>
          </div>
        </div>
        <Badge tone={paymentCap?.configured ? 'warning' : 'neutral'}>
          {paymentCap?.configured ? 'TEST MODE ONLY' : 'UNCONFIGURED'}
        </Badge>
      </div>

      <Card>
        <CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 text-xs">
          <div>
            <Label htmlFor="bill-gstin">Business GSTIN (Optional on Invoice)</Label>
            <Input id="bill-gstin" value={gstin} onChange={(e) => setGstin(e.target.value)} placeholder="e.g. 29ABCDE1234F1Z5" />
          </div>
          <div>
            <Label htmlFor="bill-coupon">Promo Coupon Code (Optional)</Label>
            <Input id="bill-coupon" value={couponCode} onChange={(e) => setCouponCode(e.target.value)} placeholder="e.g. LAUNCH20" />
          </div>
        </CardContent>
      </Card>

      {msg.ok && <div className="rounded-lg bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">{msg.ok}</div>}
      {msg.err && <div className="rounded-lg bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">{msg.err}</div>}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {(plans || []).map((plan) => {
          const price = interval === 'ANNUAL' ? Number(plan.annualPrice) : Number(plan.monthlyPrice);
          return (
            <Card key={plan.id} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex justify-between items-center">
                  <CardTitle>{plan.name}</CardTitle>
                  <Badge tone="neutral">{plan.tier}</Badge>
                </div>
                <p className="text-2xl font-extrabold text-[#101010] tabular-nums pt-2">
                  {price === 0 ? 'Free' : formatCurrencyAmount(price, plan.currency)}
                  {price > 0 && <span className="text-xs font-medium text-[#525252]">/{interval === 'ANNUAL' ? 'yr' : 'mo'}</span>}
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-xs text-[#525252]">{plan.description}</p>
                <ul className="space-y-1 text-xs font-medium">
                  <li>• {plan.maxActiveListings} active listings</li>
                  <li>• {plan.monthlyLeadCredits} monthly lead credits</li>
                  <li>• {plan.featuredCredits} featured placements</li>
                  <li>• CRM Pipeline: {plan.crmEnabled ? 'Included' : 'Not included'}</li>
                </ul>
                <Button variant="primary" className="w-full" loading={checkoutMut.isPending} onClick={() => checkoutMut.mutate(plan)}>
                  {price === 0 ? `Activate ${plan.name}` : `Pay via Razorpay Test (${plan.name})`}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {summary && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Active Subscriptions</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-xs">
              {summary.subscriptions.map((sub) => (
                <div key={sub.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#E5E5E5] p-3">
                  <div>
                    <p className="font-bold">{sub.plan.name} ({sub.interval})</p>
                    <p className="text-[#525252]">
                      Renews {new Date(sub.currentPeriodEnd).toLocaleDateString()}
                      {sub.cancelAtPeriodEnd ? ' (Cancellation scheduled)' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone="success">{sub.status}</Badge>
                    {!sub.cancelAtPeriodEnd && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          await businessApi.post(`/subscriptions/${sub.id}/cancel`, undefined, activeOrganisationId);
                          void queryClient.invalidateQueries({ queryKey: ['my-billing'] });
                        }}
                      >
                        Cancel Renewal
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>GST Invoices & Payment References</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-xs">
              {summary.invoices.map((inv) => (
                <div key={inv.id} className="rounded border border-[#E5E5E5] p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold">{inv.invoiceNumber}</span>
                    <Badge tone={inv.status === 'PAID' ? 'success' : inv.status === 'FAILED' ? 'red' : 'warning'}>
                      {inv.status}
                    </Badge>
                  </div>
                  <p className="text-[#525252] tabular-nums">
                    Amount: <strong>{formatCurrencyAmount(Number(inv.totalAmount), inv.currency)}</strong>
                  </p>
                  {inv.payments?.map((p) => (
                    <p key={p.id} className="text-[11px] font-mono text-[#525252]">
                      Order: {p.providerOrderId || '—'} • Payment: {p.providerPaymentId || p.status}
                    </p>
                  ))}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
