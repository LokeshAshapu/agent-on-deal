'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileSearch, GitCompare, Lock, Pencil, Plus, ShieldAlert, X } from 'lucide-react';
import {
  FacingDirection,
  FurnishingStatus,
  ListingPurpose,
  PropertyCategory,
  PropertyTypeCode,
} from '@aod/types';
import type {
  CoreRequirementOwnerItem,
  CoreRequirementStatus,
  CreateCoreRequirementPayload,
} from '@aod/api-client';
import { formatCurrencyAmount } from '@aod/design-system';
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
  Textarea,
} from '@aod/ui';
import { formatEnumLabel, statusBadgeTone } from '@/components/core/status-helpers';
import { useLocationsHierarchy } from '@/components/core/use-locations-hierarchy';
import { businessApi, useBusinessStore } from '@/lib/business-store';

interface RequirementFormState {
  title: string;
  summary: string;
  category: PropertyCategory;
  propertyType: PropertyTypeCode;
  purpose: ListingPurpose;
  stateId: string;
  cityId: string;
  preferredLocalityIds: string[];
  budgetMin: string;
  budgetMax: string;
  minAreaSqFt: string;
  maxAreaSqFt: string;
  minBedrooms: string;
  preferredFacing: string;
  furnishingPreference: string;
  urgencyLabel: string;
  additionalPreferences: string;
  buyerClientName: string;
  buyerClientPhone: string;
  buyerClientEmail: string;
  buyerFundingNote: string;
}

const INITIAL_REQ_FORM: RequirementFormState = {
  title: '',
  summary: '',
  category: PropertyCategory.RESIDENTIAL,
  propertyType: PropertyTypeCode.APARTMENT,
  purpose: ListingPurpose.RESALE,
  stateId: '',
  cityId: '',
  preferredLocalityIds: [],
  budgetMin: '12000000',
  budgetMax: '18000000',
  minAreaSqFt: '1500',
  maxAreaSqFt: '2500',
  minBedrooms: '3',
  preferredFacing: FacingDirection.EAST,
  furnishingPreference: FurnishingStatus.SEMI_FURNISHED,
  urgencyLabel: 'Closing within 45 days',
  additionalPreferences: 'Prefer high floor with covered car parking',
  buyerClientName: '',
  buyerClientPhone: '',
  buyerClientEmail: '',
  buyerFundingNote: '',
};

function formFromRequirement(item: CoreRequirementOwnerItem): RequirementFormState {
  const c = item.confidentialDetail;
  return {
    title: item.title,
    summary: item.summary,
    category: item.category,
    propertyType: item.propertyType,
    purpose: item.purpose,
    stateId: '',
    cityId: item.cityId,
    preferredLocalityIds: (item.preferredLocalities ?? []).map((pl) => pl.locality.id),
    budgetMin: String(item.budgetMin),
    budgetMax: String(item.budgetMax),
    minAreaSqFt: item.minAreaSqFt != null ? String(item.minAreaSqFt) : '',
    maxAreaSqFt: item.maxAreaSqFt != null ? String(item.maxAreaSqFt) : '',
    minBedrooms: item.minBedrooms != null ? String(item.minBedrooms) : '',
    preferredFacing: item.preferredFacing ?? '',
    furnishingPreference: item.furnishingPreference ?? '',
    urgencyLabel: item.urgencyLabel ?? '',
    additionalPreferences: item.additionalPreferences ?? '',
    buyerClientName: c?.buyerClientName ?? '',
    buyerClientPhone: c?.buyerClientPhone ?? '',
    buyerClientEmail: c?.buyerClientEmail ?? '',
    buyerFundingNote: c?.buyerFundingNote ?? '',
  };
}

export default function BusinessRequirementsPage() {
  const { user, accessToken } = useBusinessStore();
  const queryClient = useQueryClient();
  const { states, cities, citiesById } = useLocationsHierarchy();

  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [formOpen, setFormOpen] = React.useState(false);
  const [form, setForm] = React.useState<RequirementFormState>(INITIAL_REQ_FORM);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const dashboardQuery = useQuery({
    queryKey: ['core-agent-dashboard', user?.id],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.agents.getDashboard()).data,
  });

  const requirementsQuery = useQuery({
    queryKey: ['core-requirements-mine', user?.id],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.requirements.listMine()).data,
  });

  React.useEffect(() => {
    const firstCity = cities[0];
    if (!form.cityId && firstCity) {
      setForm((prev) => ({
        ...prev,
        stateId: prev.stateId || firstCity.stateId,
        cityId: firstCity.id,
        preferredLocalityIds: firstCity.localities[0]?.id ? [firstCity.localities[0].id] : [],
      }));
    }
  }, [cities, form.cityId]);

  const stateCities = React.useMemo(
    () => (form.stateId ? cities.filter((c) => c.stateId === form.stateId) : cities),
    [cities, form.stateId],
  );
  const selectedCity = citiesById.get(form.cityId);
  const localities = selectedCity?.localities ?? [];

  const toggleLocality = (localityId: string) => {
    setForm((prev) => ({
      ...prev,
      preferredLocalityIds: prev.preferredLocalityIds.includes(localityId)
        ? prev.preferredLocalityIds.filter((id) => id !== localityId)
        : [...prev.preferredLocalityIds, localityId],
    }));
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!form.cityId || form.preferredLocalityIds.length === 0) {
        throw new Error('Select an operating city and at least one preferred locality.');
      }
      const bMin = Number(form.budgetMin);
      const bMax = Number(form.budgetMax);
      if (!Number.isFinite(bMin) || bMin <= 0 || !Number.isFinite(bMax) || bMax < bMin) {
        throw new Error('Please enter a valid Budget Min and Budget Max (Max >= Min).');
      }
      const optionalNum = (val: string): number | undefined => {
        const trimmed = val.trim();
        if (!trimmed) return undefined;
        const parsed = Number(trimmed);
        return Number.isFinite(parsed) ? parsed : undefined;
      };

      const payload: CreateCoreRequirementPayload = {
        title: form.title.trim(),
        summary: form.summary.trim(),
        category: form.category,
        propertyType: form.propertyType,
        purpose: form.purpose,
        cityId: form.cityId,
        preferredLocalityIds: form.preferredLocalityIds,
        budgetMin: Number(form.budgetMin),
        budgetMax: Number(form.budgetMax),
        ...(optionalNum(form.minAreaSqFt) !== undefined ? { minAreaSqFt: optionalNum(form.minAreaSqFt) } : {}),
        ...(optionalNum(form.maxAreaSqFt) !== undefined ? { maxAreaSqFt: optionalNum(form.maxAreaSqFt) } : {}),
        ...(optionalNum(form.minBedrooms) !== undefined ? { minBedrooms: optionalNum(form.minBedrooms) } : {}),
        ...(form.preferredFacing ? { preferredFacing: form.preferredFacing as FacingDirection } : {}),
        ...(form.furnishingPreference
          ? { furnishingPreference: form.furnishingPreference as FurnishingStatus }
          : {}),
        ...(form.urgencyLabel.trim() ? { urgencyLabel: form.urgencyLabel.trim() } : {}),
        ...(form.additionalPreferences.trim()
          ? { additionalPreferences: form.additionalPreferences.trim() }
          : {}),
        ...(form.buyerClientName.trim() ? { buyerClientName: form.buyerClientName.trim() } : {}),
        ...(form.buyerClientPhone.trim() ? { buyerClientPhone: form.buyerClientPhone.trim() } : {}),
        ...(form.buyerClientEmail.trim() ? { buyerClientEmail: form.buyerClientEmail.trim() } : {}),
        ...(form.buyerFundingNote.trim() ? { buyerFundingNote: form.buyerFundingNote.trim() } : {}),
      };

      if (editingId) {
        return (await businessApi.core.requirements.update(editingId, payload)).data;
      }
      return (await businessApi.core.requirements.create(payload)).data;
    },
    onSuccess: () => {
      setErrorMessage(null);
      setStatusMessage(
        editingId
          ? 'Buyer requirement updated cleanly.'
          : 'Buyer requirement published for Clean Core B2B matching.',
      );
      setFormOpen(false);
      setEditingId(null);
      setForm(INITIAL_REQ_FORM);
      void queryClient.invalidateQueries({ queryKey: ['core-requirements-mine'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
    },
    onError: (err) => {
      setStatusMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save buyer requirement');
    },
  });

  const statusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: CoreRequirementStatus }) =>
      (await businessApi.core.requirements.updateStatus(id, { status })).data,
    onSuccess: () => {
      setErrorMessage(null);
      setStatusMessage('Buyer requirement status updated.');
      void queryClient.invalidateQueries({ queryKey: ['core-requirements-mine'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to change requirement status');
    },
  });

  const canOperate = dashboardQuery.data?.agent.canOperateInventoryAndRequirements ?? true;
  const items = requirementsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-[#DC2626]">
            Workspace / Buyer Hat · Clean Core
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#101010]">Buyer Requirements & Demand Briefs</h1>
          <p className="mt-1 text-xs text-[#525252]">
            Submit verified buyer search criteria from the same unified agent account. End-buyer client PII stays
            strictly isolated from matching partner agents.
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingId(null);
            setForm((prev) => ({
              ...INITIAL_REQ_FORM,
              cityId: prev.cityId,
              preferredLocalityIds: prev.preferredLocalityIds,
            }));
            setFormOpen((v) => !v);
          }}
        >
          {formOpen && !editingId ? (
            <>
              <X className="mr-1.5 h-4 w-4" />
              Close Form
            </>
          ) : (
            <>
              <Plus className="mr-1.5 h-4 w-4" />
              New Buyer Requirement
            </>
          )}
        </Button>
      </div>

      {!canOperate ? (
        <div
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-4 text-xs text-[#92400E]"
          role="status"
        >
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Your Clean Core agent profile awaits admin approval. Complete verification first before posting live
              buyer requirements.
            </span>
          </div>
          <Link href="/workspace/profile">
            <Button size="sm">Open Profile & Verification</Button>
          </Link>
        </div>
      ) : null}

      {statusMessage ? (
        <div className="mb-4 rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] p-3 text-xs text-[#15803D]" role="status">
          {statusMessage}
        </div>
      ) : null}

      {errorMessage ? (
        <div className="mb-4 rounded-lg border border-[#FECACA] bg-[#FEE2E2] p-3 text-xs text-[#991B1B]" role="alert">
          {errorMessage}
        </div>
      ) : null}

      {formOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#101010]/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="requirement-form-modal-title"
        >
          <Card className="max-h-[90vh] w-full max-w-4xl overflow-y-auto bg-white shadow-2xl">
            <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-[#E5E5E5] pb-4">
              <CardTitle id="requirement-form-modal-title">
                {editingId ? 'Edit Buyer Requirement' : 'Post Clean Core Buyer Requirement'}
              </CardTitle>
              <button
                type="button"
                aria-label="Close buyer requirement form"
                onClick={() => {
                  setFormOpen(false);
                  setEditingId(null);
                }}
                className="rounded-lg p-1.5 text-[#525252] hover:bg-[#F5F5F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveMutation.mutate();
              }}
              className="space-y-6"
            >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor="req-title">Requirement Headline</Label>
                <Input
                  id="req-title"
                  required
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Urgent 3 BHK Family Home Seekers in Whitefield"
                />
              </div>

              <div className="sm:col-span-2">
                <Label htmlFor="req-summary">Brief Summary (Shared in Discovery)</Label>
                <Textarea
                  id="req-summary"
                  rows={2}
                  required
                  value={form.summary}
                  onChange={(e) => setForm((p) => ({ ...p, summary: e.target.value }))}
                  placeholder="Pre-approved buyer seeking ready or near-possession apartment with east/north facing."
                />
              </div>

              <div>
                <Label htmlFor="req-category">Category</Label>
                <Select
                  id="req-category"
                  value={form.category}
                  onChange={(e) => setForm((p) => ({ ...p, category: e.target.value as PropertyCategory }))}
                >
                  {Object.values(PropertyCategory).map((val) => (
                    <option key={val} value={val}>
                      {formatEnumLabel(val)}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="req-type">Property Type</Label>
                <Select
                  id="req-type"
                  value={form.propertyType}
                  onChange={(e) => setForm((p) => ({ ...p, propertyType: e.target.value as PropertyTypeCode }))}
                >
                  {Object.values(PropertyTypeCode).map((val) => (
                    <option key={val} value={val}>
                      {formatEnumLabel(val)}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="req-purpose">Purpose</Label>
                <Select
                  id="req-purpose"
                  value={form.purpose}
                  onChange={(e) => setForm((p) => ({ ...p, purpose: e.target.value as ListingPurpose }))}
                >
                  {Object.values(ListingPurpose).map((val) => (
                    <option key={val} value={val}>
                      {formatEnumLabel(val)}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="req-state">State / Union Territory</Label>
                <Select
                  id="req-state"
                  required
                  value={form.stateId || selectedCity?.stateId || ''}
                  onChange={(e) => {
                    const nextStateId = e.target.value;
                    const matchingCities = nextStateId
                      ? cities.filter((c) => c.stateId === nextStateId)
                      : [];
                    const firstCity = matchingCities[0];
                    setForm((p) => ({
                      ...p,
                      stateId: nextStateId,
                      cityId: firstCity?.id ?? '',
                      preferredLocalityIds: firstCity?.localities[0]?.id ? [firstCity.localities[0].id] : [],
                    }));
                  }}
                >
                  <option value="">Select State / UT</option>
                  {states.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="req-city">Target City</Label>
                <Select
                  id="req-city"
                  required
                  disabled={!(form.stateId || selectedCity?.stateId)}
                  value={form.stateId || selectedCity?.stateId ? form.cityId : ''}
                  onChange={(e) => {
                    const nextCity = citiesById.get(e.target.value);
                    setForm((p) => ({
                      ...p,
                      stateId: nextCity?.stateId ?? p.stateId,
                      cityId: e.target.value,
                      preferredLocalityIds: nextCity?.localities[0]?.id ? [nextCity.localities[0].id] : [],
                    }));
                  }}
                >
                  <option value="">
                    {form.stateId || selectedCity?.stateId ? 'Select city' : 'Select a state first'}
                  </option>
                  {stateCities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="sm:col-span-2">
                <Label>Preferred Localities ({form.preferredLocalityIds.length} selected)</Label>
                <div className="mt-1 flex flex-wrap gap-2 rounded-lg border border-[#E6E6E6] bg-[#F7F7F8] p-3">
                  {localities.length === 0 ? (
                    <span className="text-xs text-[#616161]">Select a city to view localities.</span>
                  ) : (
                    localities.map((loc) => {
                      const checked = form.preferredLocalityIds.includes(loc.id);
                      return (
                        <label
                          key={loc.id}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${
                            checked
                              ? 'border-[#991B1B] bg-[#FEE2E2] font-semibold text-[#991B1B]'
                              : 'border-[#E6E6E6] bg-white text-[#181818]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleLocality(loc.id)}
                            className="accent-[#991B1B]"
                          />
                          {loc.name}
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div>
                <Label htmlFor="req-budget-min">Budget Min (INR)</Label>
                <Input
                  id="req-budget-min"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={form.budgetMin}
                  onChange={(e) => setForm((p) => ({ ...p, budgetMin: e.target.value }))}
                  required
                />
              </div>

              <div>
                <Label htmlFor="req-budget-max">Budget Max (INR)</Label>
                <Input
                  id="req-budget-max"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={form.budgetMax}
                  onChange={(e) => setForm((p) => ({ ...p, budgetMax: e.target.value }))}
                  required
                />
              </div>

              <div>
                <Label htmlFor="req-min-beds">Min Bedrooms</Label>
                <Input
                  id="req-min-beds"
                  type="number"
                  min={0}
                  value={form.minBedrooms}
                  onChange={(e) => setForm((p) => ({ ...p, minBedrooms: e.target.value }))}
                />
              </div>

              <div>
                <Label htmlFor="req-min-area">Min Area (sq.ft)</Label>
                <Input
                  id="req-min-area"
                  type="number"
                  min={1}
                  value={form.minAreaSqFt}
                  onChange={(e) => setForm((p) => ({ ...p, minAreaSqFt: e.target.value }))}
                />
              </div>

              <div>
                <Label htmlFor="req-facing">Preferred Facing</Label>
                <Select
                  id="req-facing"
                  value={form.preferredFacing}
                  onChange={(e) => setForm((p) => ({ ...p, preferredFacing: e.target.value }))}
                >
                  <option value="">Flexible</option>
                  {Object.values(FacingDirection).map((val) => (
                    <option key={val} value={val}>
                      {formatEnumLabel(val)}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="req-furnishing">Furnishing Preference</Label>
                <Select
                  id="req-furnishing"
                  value={form.furnishingPreference}
                  onChange={(e) => setForm((p) => ({ ...p, furnishingPreference: e.target.value }))}
                >
                  <option value="">Flexible</option>
                  {Object.values(FurnishingStatus).map((val) => (
                    <option key={val} value={val}>
                      {formatEnumLabel(val)}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="req-urgency">Urgency Timeline</Label>
                <Input
                  id="req-urgency"
                  value={form.urgencyLabel}
                  onChange={(e) => setForm((p) => ({ ...p, urgencyLabel: e.target.value }))}
                />
              </div>

              <div>
                <Label htmlFor="req-notes">Additional Buyer Preferences</Label>
                <Input
                  id="req-notes"
                  value={form.additionalPreferences}
                  onChange={(e) => setForm((p) => ({ ...p, additionalPreferences: e.target.value }))}
                />
              </div>
            </div>

            <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-[#991B1B]" />
                  <p className="text-xs font-bold uppercase tracking-wide text-[#991B1B]">
                    Confidential End-Buyer Identity (Locked From Partners)
                  </p>
                </div>
                <Badge tone="red">Strictly Redacted</Badge>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="req-buyer-name">Buyer Client Name</Label>
                  <Input
                    id="req-buyer-name"
                    value={form.buyerClientName}
                    onChange={(e) => setForm((p) => ({ ...p, buyerClientName: e.target.value }))}
                    placeholder="Suresh Menon"
                  />
                </div>
                <div>
                  <Label htmlFor="req-buyer-phone">Buyer Client Phone</Label>
                  <Input
                    id="req-buyer-phone"
                    value={form.buyerClientPhone}
                    onChange={(e) => setForm((p) => ({ ...p, buyerClientPhone: e.target.value }))}
                    placeholder="+919845500991"
                  />
                </div>
                <div>
                  <Label htmlFor="req-buyer-email">Buyer Client Email</Label>
                  <Input
                    id="req-buyer-email"
                    type="email"
                    value={form.buyerClientEmail}
                    onChange={(e) => setForm((p) => ({ ...p, buyerClientEmail: e.target.value }))}
                    placeholder="buyer@private.in"
                  />
                </div>
                <div>
                  <Label htmlFor="req-buyer-funding">Buyer Funding Verification Note</Label>
                  <Input
                    id="req-buyer-funding"
                    value={form.buyerFundingNote}
                    onChange={(e) => setForm((p) => ({ ...p, buyerFundingNote: e.target.value }))}
                    placeholder="Self-funded + HDFC sanction letter"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending
                  ? 'Saving Requirement...'
                  : editingId
                    ? 'Save Requirement Changes'
                    : 'Publish Buyer Requirement'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setFormOpen(false);
                  setEditingId(null);
                }}
              >
                Cancel
              </Button>
            </div>
            </form>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {requirementsQuery.isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-36 w-full" />
          ))}
        </div>
      ) : requirementsQuery.error ? (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEE2E2] p-4 text-xs text-[#991B1B]" role="alert">
          {requirementsQuery.error instanceof Error
            ? requirementsQuery.error.message
            : 'Unable to load buyer requirements'}
        </div>
      ) : items.length === 0 ? (
        formOpen ? null : (
          <EmptyState
            icon={<FileSearch className="h-8 w-8 text-[#991B1B]" />}
            title="No Buyer Requirements Yet"
            description="Submit your buyer demand brief so partner agents with verified matching mandates can collaborate."
            action={
              <Button size="sm" onClick={() => setFormOpen(true)}>
                New Buyer Requirement
              </Button>
            }
          />
        )
      ) : (
        <div className="space-y-4">
          {items.map((req) => (
            <Card key={req.id}>
              <CardContent className="space-y-4 p-5">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-[#181818]">{req.title}</h2>
                      <Badge tone={statusBadgeTone(req.status)}>{formatEnumLabel(req.status)}</Badge>
                    </div>
                    <p className="text-xs text-[#616161]">
                      {req.city?.name || 'City'} ·{' '}
                      {(req.preferredLocalities ?? []).map((pl) => pl.locality.name).join(', ')} ·{' '}
                      {formatEnumLabel(req.propertyType)} ({formatEnumLabel(req.purpose)})
                    </p>
                    <p className="text-xs text-[#616161]">{req.summary}</p>
                  </div>
                  <div className="text-left sm:text-right shrink-0">
                    <p className="text-sm font-bold text-[#181818]">
                      {formatCurrencyAmount(req.budgetMin, req.currency)} –{' '}
                      {formatCurrencyAmount(req.budgetMax, req.currency)}
                    </p>
                    {req.minBedrooms != null ? (
                      <p className="text-xs text-[#616161]">
                        {req.minBedrooms}+ BHK · {req.minAreaSqFt ?? '--'}+ sq.ft
                      </p>
                    ) : null}
                  </div>
                </div>

                {req.confidentialDetail &&
                (req.confidentialDetail.buyerClientName || req.confidentialDetail.buyerClientPhone) ? (
                  <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#7F1D1D]">
                    <span className="inline-flex items-center gap-1 font-semibold text-[#991B1B]">
                      <Lock className="h-3.5 w-3.5" /> Buyer Client (Private to You):
                    </span>{' '}
                    {req.confidentialDetail.buyerClientName || 'N/A'}{' '}
                    {req.confidentialDetail.buyerClientPhone ? `(${req.confidentialDetail.buyerClientPhone})` : ''}
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E6E6E6] pt-3">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditingId(req.id);
                        setForm(formFromRequirement(req));
                        setFormOpen(true);
                      }}
                    >
                      <Pencil className="mr-1 h-3.5 w-3.5" /> Edit
                    </Button>
                    <Link href={`/workspace/matches?requirementId=${req.id}`}>
                      <Button size="sm" variant="outline">
                        <GitCompare className="mr-1 h-3.5 w-3.5" /> Discover Matching Properties
                      </Button>
                    </Link>
                  </div>

                  <div className="flex items-center gap-2">
                    <Label htmlFor={`req-status-${req.id}`} className="mb-0 text-[11px]">
                      Status
                    </Label>
                    <Select
                      id={`req-status-${req.id}`}
                      value={req.status}
                      disabled={statusMutation.isPending}
                      onChange={(e) =>
                        statusMutation.mutate({
                          id: req.id,
                          status: e.target.value as CoreRequirementStatus,
                        })
                      }
                      className="h-8 w-44 text-xs"
                    >
                      <option value="OPEN_FOR_MATCHING">Open For Matching</option>
                      <option value="PAUSED">Paused</option>
                      <option value="FULFILLED">Fulfilled</option>
                      <option value="CLOSED">Closed</option>
                      <option value="INACTIVE">Inactive</option>
                      <option value="ARCHIVED">Archived</option>
                    </Select>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
