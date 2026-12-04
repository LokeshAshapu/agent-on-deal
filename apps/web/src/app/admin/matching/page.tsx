'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Save, SlidersHorizontal } from 'lucide-react';
import { formatCurrencyAmount } from '@aod/design-system';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Textarea } from '@aod/ui';
import { adminApi } from '@/lib/admin-store';

interface MatchingConfig {
  priceTolerancePct: number;
  areaTolerancePct: number;
  minCompatibilityScore: number;
  suggestedPropertyAgentPct: number | null;
  suggestedRequirementAgentPct: number | null;
  suggestedPlatformFeePct: number | null;
  splitGuidanceNotes: string | null;
}

interface AdminMatchRow {
  id: string;
  status: string;
  compatibilityScore: number;
  priceVariancePct: string | number;
  toleranceAppliedPct: string | number;
  propertyAgent: { id: string; fullName: string };
  requirementAgent: { id: string; fullName: string };
  propertyEnquiry: {
    id: string;
    listing: { title: string; referenceCode: string; price: string | number; currency: string };
  };
  buyerRequirement: {
    id: string;
    referenceCode: string;
    budgetMin: string | number;
    budgetMax: string | number;
    currency: string;
  };
  deal?: { id: string; dealCode: string; stage: string } | null;
}

export default function AdminMatchingPage() {
  const queryClient = useQueryClient();
  const [priceTolerancePct, setPriceTolerancePct] = React.useState('15');
  const [areaTolerancePct, setAreaTolerancePct] = React.useState('20');
  const [minCompatibilityScore, setMinCompatibilityScore] = React.useState('50');
  const [suggestedPropertyAgentPct, setSuggestedPropertyAgentPct] = React.useState('');
  const [suggestedRequirementAgentPct, setSuggestedRequirementAgentPct] = React.useState('');
  const [suggestedPlatformFeePct, setSuggestedPlatformFeePct] = React.useState('');
  const [splitGuidanceNotes, setSplitGuidanceNotes] = React.useState('');
  const [feedback, setFeedback] = React.useState<{ ok?: string; err?: string }>({});

  const { data: config } = useQuery({
    queryKey: ['admin-matching-config'],
    queryFn: async () => (await adminApi.get<MatchingConfig>('/admin/matching/config')).data,
  });

  const { data: overview } = useQuery({
    queryKey: ['admin-matching-overview'],
    queryFn: async () =>
      (await adminApi.get<{ config: MatchingConfig; matches: AdminMatchRow[] }>('/admin/matching/admin/overview')).data,
  });
  const matches = overview?.matches ?? [];

  const { data: coreOversight } = useQuery({
    queryKey: ['admin-core-oversight'],
    queryFn: async () =>
      (
        await adminApi.get<{
          matches: Array<{
            id: string;
            status: string;
            matchScore: number;
            expiresAt?: string | null;
            inventory: { title: string; approxAreaLabel: string };
            requirement: { title: string };
          }>;
          collaborations: Array<{
            id: string;
            status: string;
            currentDisclosureStage: string;
            updatedAt: string;
          }>;
          stage3Requests: Array<{
            id: string;
            collaborationId: string;
            status: string;
            createdAt: string;
          }>;
        }>('/core/admin/oversight')
      ).data,
  });

  React.useEffect(() => {
    if (!config) return;
    setPriceTolerancePct(String(config.priceTolerancePct));
    setAreaTolerancePct(String(config.areaTolerancePct));
    setMinCompatibilityScore(String(config.minCompatibilityScore));
    setSuggestedPropertyAgentPct(config.suggestedPropertyAgentPct !== null ? String(config.suggestedPropertyAgentPct) : '');
    setSuggestedRequirementAgentPct(
      config.suggestedRequirementAgentPct !== null ? String(config.suggestedRequirementAgentPct) : '',
    );
    setSuggestedPlatformFeePct(config.suggestedPlatformFeePct !== null ? String(config.suggestedPlatformFeePct) : '');
    setSplitGuidanceNotes(config.splitGuidanceNotes || '');
  }, [config]);

  const saveConfigMutation = useMutation({
    mutationFn: async () =>
      (
        await adminApi.patch<MatchingConfig>('/admin/matching/admin/config', {
          priceTolerancePct: Number(priceTolerancePct),
          areaTolerancePct: Number(areaTolerancePct),
          minCompatibilityScore: Number(minCompatibilityScore),
          suggestedPropertyAgentPct: suggestedPropertyAgentPct.trim() ? Number(suggestedPropertyAgentPct) : null,
          suggestedRequirementAgentPct: suggestedRequirementAgentPct.trim() ? Number(suggestedRequirementAgentPct) : null,
          suggestedPlatformFeePct: suggestedPlatformFeePct.trim() ? Number(suggestedPlatformFeePct) : null,
          splitGuidanceNotes: splitGuidanceNotes.trim() || null,
        })
      ).data,
    onSuccess: (res) => {
      setFeedback({ ok: `Matching configuration saved (±${res.priceTolerancePct}% budget tolerance active).` });
      queryClient.invalidateQueries({ queryKey: ['admin-matching-config'] });
    },
    onError: (err: Error) => setFeedback({ err: err.message }),
  });

  const runMutation = useMutation({
    mutationFn: async () =>
      (await adminApi.post<{ createdCount: number; updatedCount: number; priceTolerancePct: number }>('/admin/matching/run')).data,
    onSuccess: (res) => {
      setFeedback({
        ok: `Matching cycle complete (±${res.priceTolerancePct}%): ${res.createdCount} created, ${res.updatedCount} refreshed.`,
      });
      queryClient.invalidateQueries({ queryKey: ['admin-matching-overview'] });
    },
    onError: (err: Error) => setFeedback({ err: err.message }),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#101010] flex items-center gap-2">
            <SlidersHorizontal className="h-6 w-6 text-[#DC2626]" aria-hidden="true" /> Matching Configuration &amp; Monitor
          </h1>
          <p className="mt-1 text-sm text-[#525252]">
            Control the 10%–20% budget matching tolerance, compatibility thresholds, and advisory commission guidance.
          </p>
        </div>

        <Button
          variant="primary"
          loading={runMutation.isPending}
          onClick={() => runMutation.mutate()}
          className="inline-flex items-center gap-2"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" /> Run Global Match Cycle
        </Button>
      </div>

      {feedback.ok && (
        <div role="status" className="rounded-lg border border-[#BBF7D0] bg-[#DCFCE7] px-4 py-3 text-xs font-bold text-[#14532D]">
          {feedback.ok}
        </div>
      )}
      {feedback.err && (
        <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-bold text-[#991B1B]">
          {feedback.err}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Platform Matching Rules &amp; Advisory Split Guidance</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              saveConfigMutation.mutate();
            }}
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="price-tolerance">Price Tolerance % (Allowed: 10% – 20%)</Label>
                <Input
                  id="price-tolerance"
                  type="number"
                  min={10}
                  max={20}
                  step="0.5"
                  value={priceTolerancePct}
                  onChange={(e) => setPriceTolerancePct(e.target.value)}
                  required
                />
                <p className="text-[11px] text-[#525252]">
                  Controls how far above/below target budget a property qualifies (enforced 10%–20%).
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="area-tolerance">Area Tolerance % (5% – 30%)</Label>
                <Input
                  id="area-tolerance"
                  type="number"
                  min={5}
                  max={30}
                  step="1"
                  value={areaTolerancePct}
                  onChange={(e) => setAreaTolerancePct(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="min-score">Minimum Compatibility Score (20 – 95)</Label>
                <Input
                  id="min-score"
                  type="number"
                  min={20}
                  max={95}
                  value={minCompatibilityScore}
                  onChange={(e) => setMinCompatibilityScore(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="rounded-xl border border-[#FDE68A] bg-[#FEF3C7]/40 p-4 space-y-3">
              <div>
                <p className="text-xs font-extrabold text-[#78350F]">
                  Optional Advisory Commission Split Suggestion (Never Overrides Deal-Specific Agreement)
                </p>
                <p className="text-[11px] text-[#78350F]">
                  Leave blank to avoid pre-filling any default. Collaborating agents always agree their exact split per deal inside the Deal Room.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="space-y-1">
                  <Label htmlFor="adv-prop">Advisory Property Agent %</Label>
                  <Input
                    id="adv-prop"
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    placeholder="Optional"
                    value={suggestedPropertyAgentPct}
                    onChange={(e) => setSuggestedPropertyAgentPct(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="adv-req">Advisory Requirement Agent %</Label>
                  <Input
                    id="adv-req"
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    placeholder="Optional"
                    value={suggestedRequirementAgentPct}
                    onChange={(e) => setSuggestedRequirementAgentPct(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="adv-fee">Advisory Platform Share %</Label>
                  <Input
                    id="adv-fee"
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    placeholder="Optional"
                    value={suggestedPlatformFeePct}
                    onChange={(e) => setSuggestedPlatformFeePct(e.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="adv-notes">Guidance Note Shown in Deal Rooms</Label>
                <Textarea
                  id="adv-notes"
                  rows={2}
                  value={splitGuidanceNotes}
                  onChange={(e) => setSplitGuidanceNotes(e.target.value)}
                />
              </div>
            </div>

            <Button type="submit" variant="primary" loading={saveConfigMutation.isPending} className="inline-flex items-center gap-2">
              <Save className="h-4 w-4" aria-hidden="true" /> Save Matching Configuration
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Platform Agent-to-Agent Matches ({matches.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {matches.length === 0 ? (
            <p className="text-xs text-[#525252]">No matches recorded yet.</p>
          ) : (
            matches.map((m) => (
              <div key={m.id} className="rounded-xl border border-[#E5E5E5] p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={m.status === 'ACCEPTED' ? 'success' : m.status === 'REJECTED' ? 'red' : 'info'}>
                      {m.status}
                    </Badge>
                    <Badge tone="dark">Score {m.compatibilityScore}%</Badge>
                    <Badge tone="neutral">Variance {m.priceVariancePct}% (Tol ±{m.toleranceAppliedPct}%)</Badge>
                  </div>
                  <p className="font-extrabold text-[#101010]">
                    {m.propertyEnquiry.listing.title} ({m.propertyEnquiry.listing.referenceCode}) ↔ {m.buyerRequirement.referenceCode}
                  </p>
                  <p className="text-[#525252]">
                    {m.propertyAgent.fullName} (Property) • {m.requirementAgent.fullName} (Requirement) • Ask{' '}
                    {formatCurrencyAmount(Number(m.propertyEnquiry.listing.price), m.propertyEnquiry.listing.currency)} vs Target{' '}
                    {formatCurrencyAmount(Number(m.buyerRequirement.budgetMin), m.buyerRequirement.currency)}–
                    {formatCurrencyAmount(Number(m.buyerRequirement.budgetMax), m.buyerRequirement.currency)}
                  </p>
                </div>
                {m.deal && (
                  <Badge tone="success">
                    Deal {m.deal.dealCode} ({m.deal.stage})
                  </Badge>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Clean Core Oversight — Matches ({coreOversight?.matches.length ?? 0}) · Collaborations (
            {coreOversight?.collaborations.length ?? 0}) · Full Disclosure Requests (
            {coreOversight?.stage3Requests.length ?? 0})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          {(coreOversight?.matches ?? []).length === 0 ? (
            <p className="text-[#525252]">No Clean Core matches recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {(coreOversight?.matches ?? []).slice(0, 15).map((cm) => (
                <div
                  key={cm.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E5E5] p-3"
                >
                  <div>
                    <p className="font-bold text-[#101010]">
                      {cm.inventory?.title} ↔ {cm.requirement?.title}
                    </p>
                    <p className="text-[#525252]">
                      {cm.inventory?.approxAreaLabel}
                      {cm.expiresAt ? ` · Expires ${new Date(cm.expiresAt).toLocaleString()}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={cm.status === 'STAGE2_ACCEPTED' ? 'success' : cm.status === 'EXPIRED' ? 'warning' : 'neutral'}>
                      {cm.status}
                    </Badge>
                    <Badge tone="dark">Score {cm.matchScore}%</Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
