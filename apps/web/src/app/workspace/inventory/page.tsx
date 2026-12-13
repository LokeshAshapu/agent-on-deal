'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Download,
  GitCompare,
  ImagePlus,
  Lock,
  Pencil,
  Plus,
  ShieldAlert,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  FacingDirection,
  FurnishingStatus,
  ListingPurpose,
  PropertyCategory,
  PropertyTypeCode,
} from '@aod/types';
import type { CoreInventoryOwnerItem, CoreInventoryStatus, CreateCoreInventoryPayload } from '@aod/api-client';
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
import { formatEnumLabel, putSignedUpload, statusBadgeTone } from '@/components/core/status-helpers';
import { useLocationsHierarchy } from '@/components/core/use-locations-hierarchy';
import { businessApi, useBusinessStore } from '@/lib/business-store';

interface InventoryFormState {
  title: string;
  summary: string;
  category: PropertyCategory;
  propertyType: PropertyTypeCode;
  purpose: ListingPurpose;
  stateId: string;
  cityId: string;
  localityId: string;
  askingPrice: string;
  bedrooms: string;
  bathrooms: string;
  builtUpAreaSqFt: string;
  carpetAreaSqFt: string;
  plotAreaSqFt: string;
  facing: string;
  furnishing: string;
  possessionTimeline: string;
  commissionExpectationPct: string;
  connectivityHighlights: string;
  exactAddressLine: string;
  landmark: string;
  postalCode: string;
  unitNumberOrPlotCode: string;
  latitude: string;
  longitude: string;
  sellerReferenceLabel: string;
  sellerClientName: string;
  sellerClientPhone: string;
  sellerClientEmail: string;
  ownerAuthorizationNote: string;
}

const INITIAL_FORM: InventoryFormState = {
  title: '',
  summary: '',
  category: PropertyCategory.RESIDENTIAL,
  propertyType: PropertyTypeCode.APARTMENT,
  purpose: ListingPurpose.RESALE,
  stateId: '',
  cityId: '',
  localityId: '',
  askingPrice: '15000000',
  bedrooms: '3',
  bathrooms: '3',
  builtUpAreaSqFt: '1850',
  carpetAreaSqFt: '',
  plotAreaSqFt: '',
  facing: FacingDirection.EAST,
  furnishing: FurnishingStatus.SEMI_FURNISHED,
  possessionTimeline: 'Ready to Move',
  commissionExpectationPct: '1.5',
  connectivityHighlights: 'Metro proximity, Corner ventilation',
  exactAddressLine: '',
  landmark: '',
  postalCode: '',
  unitNumberOrPlotCode: '',
  latitude: '',
  longitude: '',
  sellerReferenceLabel: '',
  sellerClientName: '',
  sellerClientPhone: '',
  sellerClientEmail: '',
  ownerAuthorizationNote: '',
};

function formFromItem(item: CoreInventoryOwnerItem): InventoryFormState {
  const c = item.confidentialDetail;
  return {
    title: item.title,
    summary: item.summary,
    category: item.category,
    propertyType: item.propertyType,
    purpose: item.purpose,
    stateId: item.stateId,
    cityId: item.cityId,
    localityId: item.localityId,
    askingPrice: String(item.askingPrice),
    bedrooms: item.bedrooms != null ? String(item.bedrooms) : '',
    bathrooms: item.bathrooms != null ? String(item.bathrooms) : '',
    builtUpAreaSqFt: item.builtUpAreaSqFt != null ? String(item.builtUpAreaSqFt) : '',
    carpetAreaSqFt: item.carpetAreaSqFt != null ? String(item.carpetAreaSqFt) : '',
    plotAreaSqFt: item.plotAreaSqFt != null ? String(item.plotAreaSqFt) : '',
    facing: item.facing ?? '',
    furnishing: item.furnishing ?? '',
    possessionTimeline: item.possessionTimeline ?? '',
    commissionExpectationPct: item.commissionExpectationPct != null ? String(item.commissionExpectationPct) : '',
    connectivityHighlights: (item.connectivityHighlights ?? []).join(', '),
    exactAddressLine: c?.exactAddressLine ?? '',
    landmark: c?.landmark ?? '',
    postalCode: c?.postalCode ?? '',
    unitNumberOrPlotCode: c?.unitNumberOrPlotCode ?? '',
    latitude: c?.latitude != null ? String(c.latitude) : '',
    longitude: c?.longitude != null ? String(c.longitude) : '',
    sellerReferenceLabel: c?.sellerReferenceLabel ?? '',
    sellerClientName: c?.sellerClientName ?? '',
    sellerClientPhone: c?.sellerClientPhone ?? '',
    sellerClientEmail: c?.sellerClientEmail ?? '',
    ownerAuthorizationNote: c?.ownerAuthorizationNote ?? '',
  };
}

export default function BusinessInventoryPage() {
  const { user, accessToken } = useBusinessStore();
  const queryClient = useQueryClient();
  const { states, cities, citiesById } = useLocationsHierarchy();

  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [formOpen, setFormOpen] = React.useState(false);
  const [form, setForm] = React.useState<InventoryFormState>(INITIAL_FORM);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [uploadingForId, setUploadingForId] = React.useState<string | null>(null);
  const [pendingMediaFiles, setPendingMediaFiles] = React.useState<File[]>([]);
  const [pendingDocFiles, setPendingDocFiles] = React.useState<File[]>([]);

  const dashboardQuery = useQuery({
    queryKey: ['core-agent-dashboard', user?.id],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.agents.getDashboard()).data,
  });

  const inventoryQuery = useQuery({
    queryKey: ['core-inventory-mine', user?.id],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.inventory.listMine()).data,
  });

  React.useEffect(() => {
    const firstCity = cities[0];
    if (!form.cityId && firstCity) {
      setForm((prev) => ({
        ...prev,
        stateId: prev.stateId || firstCity.stateId,
        cityId: firstCity.id,
        localityId: firstCity.localities[0]?.id ?? '',
      }));
    }
  }, [cities, form.cityId]);

  const stateCities = React.useMemo(
    () => (form.stateId ? cities.filter((c) => c.stateId === form.stateId) : cities),
    [cities, form.stateId],
  );
  const selectedCity = citiesById.get(form.cityId);
  const localities = selectedCity?.localities ?? [];

  const uploadAttachmentForInventory = async (
    inventoryId: string,
    kind: 'MEDIA' | 'DOCUMENT',
    file: File,
  ) => {
    const presign = (
      await businessApi.core.inventory.presignUpload(inventoryId, {
        kind,
        fileName: file.name,
        contentType: file.type || (kind === 'MEDIA' ? 'image/jpeg' : 'application/pdf'),
        sizeBytes: Math.max(1, file.size),
      })
    ).data;

    let uploadedUrl = await putSignedUpload(presign, file);
    if (kind === 'MEDIA' && !presign.configured && file.type.startsWith('image/')) {
      uploadedUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : uploadedUrl);
        reader.onerror = () => resolve(uploadedUrl);
        reader.readAsDataURL(file);
      });
    }
    if (kind === 'MEDIA') {
      await businessApi.core.inventory.attachMedia(inventoryId, {
        mediaType: 'IMAGE',
        objectKey: presign.objectKey,
        url: uploadedUrl,
        caption: file.name,
        isRedactedForStage1: false,
      });
    } else {
      await businessApi.core.inventory.attachDocument(inventoryId, {
        documentType: 'OWNERSHIP_PROOF',
        fileName: file.name,
        objectKey: presign.objectKey,
        contentType: file.type || 'application/pdf',
        sizeBytes: Math.max(1, file.size),
      });
    }
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const city = citiesById.get(form.cityId);
      if (!city || !form.localityId) {
        throw new Error('Please choose a valid operating city and locality.');
      }
      const askingPriceNum = Number(form.askingPrice);
      if (!Number.isFinite(askingPriceNum) || askingPriceNum <= 0) {
        throw new Error('Please enter a valid positive Asking Price (INR).');
      }
      const optionalNum = (val: string): number | undefined => {
        const trimmed = val.trim();
        if (!trimmed) return undefined;
        const parsed = Number(trimmed);
        return Number.isFinite(parsed) ? parsed : undefined;
      };
      const highlights = form.connectivityHighlights
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const payload: CreateCoreInventoryPayload = {
        title: form.title.trim(),
        summary: form.summary.trim(),
        category: form.category,
        propertyType: form.propertyType,
        purpose: form.purpose,
        stateId: city.stateId,
        cityId: city.id,
        localityId: form.localityId,
        askingPrice: Number(form.askingPrice),
        ...(optionalNum(form.bedrooms) !== undefined ? { bedrooms: optionalNum(form.bedrooms) } : {}),
        ...(optionalNum(form.bathrooms) !== undefined ? { bathrooms: optionalNum(form.bathrooms) } : {}),
        ...(optionalNum(form.builtUpAreaSqFt) !== undefined
          ? { builtUpAreaSqFt: optionalNum(form.builtUpAreaSqFt) }
          : {}),
        ...(optionalNum(form.carpetAreaSqFt) !== undefined
          ? { carpetAreaSqFt: optionalNum(form.carpetAreaSqFt) }
          : {}),
        ...(optionalNum(form.plotAreaSqFt) !== undefined ? { plotAreaSqFt: optionalNum(form.plotAreaSqFt) } : {}),
        ...(form.facing ? { facing: form.facing as FacingDirection } : {}),
        ...(form.furnishing ? { furnishing: form.furnishing as FurnishingStatus } : {}),
        ...(form.possessionTimeline.trim() ? { possessionTimeline: form.possessionTimeline.trim() } : {}),
        ...(optionalNum(form.commissionExpectationPct) !== undefined
          ? { commissionExpectationPct: optionalNum(form.commissionExpectationPct) }
          : {}),
        ...(highlights.length > 0 ? { connectivityHighlights: highlights } : {}),
        exactAddressLine: form.exactAddressLine.trim(),
        ...(form.landmark.trim() ? { landmark: form.landmark.trim() } : {}),
        ...(form.postalCode.trim() ? { postalCode: form.postalCode.trim() } : {}),
        ...(form.unitNumberOrPlotCode.trim() ? { unitNumberOrPlotCode: form.unitNumberOrPlotCode.trim() } : {}),
        ...(optionalNum(form.latitude) !== undefined ? { latitude: optionalNum(form.latitude) } : {}),
        ...(optionalNum(form.longitude) !== undefined ? { longitude: optionalNum(form.longitude) } : {}),
        ...(form.sellerReferenceLabel.trim() ? { sellerReferenceLabel: form.sellerReferenceLabel.trim() } : {}),
        ...(form.sellerClientName.trim() ? { sellerClientName: form.sellerClientName.trim() } : {}),
        ...(form.sellerClientPhone.trim() ? { sellerClientPhone: form.sellerClientPhone.trim() } : {}),
        ...(form.sellerClientEmail.trim() ? { sellerClientEmail: form.sellerClientEmail.trim() } : {}),
        ...(form.ownerAuthorizationNote.trim()
          ? { ownerAuthorizationNote: form.ownerAuthorizationNote.trim() }
          : {}),
      };

      const savedItem = editingId
        ? (await businessApi.core.inventory.update(editingId, payload)).data
        : (await businessApi.core.inventory.create(payload)).data;

      for (const file of pendingMediaFiles) {
        await uploadAttachmentForInventory(savedItem.id, 'MEDIA', file);
      }
      for (const file of pendingDocFiles) {
        await uploadAttachmentForInventory(savedItem.id, 'DOCUMENT', file);
      }

      return savedItem;
    },
    onSuccess: () => {
      setErrorMessage(null);
      setStatusMessage(
        editingId
          ? 'Sell inventory mandate and attachments updated cleanly.'
          : 'Sell inventory created cleanly with photos, documents, and confidential isolation.',
      );
      setFormOpen(false);
      setEditingId(null);
      setForm(INITIAL_FORM);
      setPendingMediaFiles([]);
      setPendingDocFiles([]);
      void queryClient.invalidateQueries({ queryKey: ['core-inventory-mine'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
    },
    onError: (err) => {
      setStatusMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save inventory');
    },
  });

  const statusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: CoreInventoryStatus }) =>
      (await businessApi.core.inventory.updateStatus(id, { status })).data,
    onSuccess: () => {
      setErrorMessage(null);
      setStatusMessage('Inventory status updated.');
      void queryClient.invalidateQueries({ queryKey: ['core-inventory-mine'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to change status');
    },
  });

  const handleUploadAttachment = async (
    inventoryId: string,
    kind: 'MEDIA' | 'DOCUMENT',
    file: File | null,
  ) => {
    if (!file) return;
    setUploadingForId(inventoryId);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await uploadAttachmentForInventory(inventoryId, kind, file);
      setStatusMessage(`${file.name} attached to inventory cleanly.`);
      void queryClient.invalidateQueries({ queryKey: ['core-inventory-mine'] });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingForId(null);
    }
  };

  const canOperate = dashboardQuery.data?.agent.canOperateInventoryAndRequirements ?? true;
  const items = inventoryQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-[#DC2626]">
            Workspace / Seller Hat · Clean Core
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#101010]">Sell Inventory & Confidential Mandates</h1>
          <p className="mt-1 text-xs text-[#525252]">
            Commercial attributes participate in B2B matching. Exact unit numbers, street addresses, GPS
            pins, and seller client identity remain confidential and isolated.
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingId(null);
            setForm((prev) => ({ ...INITIAL_FORM, cityId: prev.cityId, localityId: prev.localityId }));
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
              Add Sell Inventory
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
              Your Clean Core agent profile is not yet approved for live matching. Complete verification first—new
              inventory submissions will be blocked by the backend until approved.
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
          aria-labelledby="inventory-form-modal-title"
        >
          <Card className="max-h-[90vh] w-full max-w-4xl overflow-y-auto bg-white shadow-2xl">
            <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-[#E5E5E5] pb-4">
              <CardTitle id="inventory-form-modal-title">
                {editingId ? 'Edit Clean Core Inventory' : 'Create Clean Core Inventory'}
              </CardTitle>
              <button
                type="button"
                aria-label="Close inventory form"
                onClick={() => {
                  setFormOpen(false);
                  setEditingId(null);
                  setPendingMediaFiles([]);
                  setPendingDocFiles([]);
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
            <div className="space-y-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#181818]">
                Section 1 · Shareable Property Specs
              </p>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Label htmlFor="inv-title">Mandate Title (No Exact Unit / Door No.)</Label>
                  <Input
                    id="inv-title"
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Corner 3 BHK East-Facing High-Rise Mandate in Whitefield"
                    required
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="inv-summary">Agent Summary (Anonymized for Discovery)</Label>
                  <Textarea
                    id="inv-summary"
                    rows={2}
                    value={form.summary}
                    onChange={(e) => setForm((p) => ({ ...p, summary: e.target.value }))}
                    placeholder="Direct seller mandate, ready for immediate inspection via partner scheduling."
                    required
                  />
                </div>

                <div>
                  <Label htmlFor="inv-category">Category</Label>
                  <Select
                    id="inv-category"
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
                  <Label htmlFor="inv-type">Property Type</Label>
                  <Select
                    id="inv-type"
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
                  <Label htmlFor="inv-purpose">Transaction Purpose</Label>
                  <Select
                    id="inv-purpose"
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
                  <Label htmlFor="inv-price">Asking Price (INR)</Label>
                  <Input
                    id="inv-price"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={form.askingPrice}
                    onChange={(e) => setForm((p) => ({ ...p, askingPrice: e.target.value }))}
                    required
                  />
                </div>

                <div>
                  <Label htmlFor="inv-state">State / Union Territory</Label>
                  <Select
                    id="inv-state"
                    required
                    value={form.stateId}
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
                        localityId: firstCity?.localities[0]?.id ?? '',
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
                  <Label htmlFor="inv-city">City</Label>
                  <Select
                    id="inv-city"
                    required
                    disabled={!form.stateId}
                    value={form.stateId ? form.cityId : ''}
                    onChange={(e) => {
                      const nextCity = citiesById.get(e.target.value);
                      setForm((p) => ({
                        ...p,
                        stateId: nextCity?.stateId ?? p.stateId,
                        cityId: e.target.value,
                        localityId: nextCity?.localities[0]?.id ?? '',
                      }));
                    }}
                  >
                    <option value="">{form.stateId ? 'Select city' : 'Select a state first'}</option>
                    {stateCities.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <Label htmlFor="inv-locality">Approximate Area / Locality (Publicly Disclosed)</Label>
                  <Select
                    id="inv-locality"
                    value={form.localityId}
                    onChange={(e) => setForm((p) => ({ ...p, localityId: e.target.value }))}
                  >
                    <option value="">Select locality</option>
                    {localities.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <Label htmlFor="inv-bedrooms">Bedrooms</Label>
                  <Input
                    id="inv-bedrooms"
                    type="number"
                    min={0}
                    value={form.bedrooms}
                    onChange={(e) => setForm((p) => ({ ...p, bedrooms: e.target.value }))}
                  />
                </div>

                <div>
                  <Label htmlFor="inv-area">Built-up Area (sq.ft)</Label>
                  <Input
                    id="inv-area"
                    type="number"
                    min={1}
                    value={form.builtUpAreaSqFt}
                    onChange={(e) => setForm((p) => ({ ...p, builtUpAreaSqFt: e.target.value }))}
                  />
                </div>

                <div>
                  <Label htmlFor="inv-facing">Facing</Label>
                  <Select
                    id="inv-facing"
                    value={form.facing}
                    onChange={(e) => setForm((p) => ({ ...p, facing: e.target.value }))}
                  >
                    <option value="">Unspecified</option>
                    {Object.values(FacingDirection).map((val) => (
                      <option key={val} value={val}>
                        {formatEnumLabel(val)}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <Label htmlFor="inv-furnishing">Furnishing</Label>
                  <Select
                    id="inv-furnishing"
                    value={form.furnishing}
                    onChange={(e) => setForm((p) => ({ ...p, furnishing: e.target.value }))}
                  >
                    <option value="">Unspecified</option>
                    {Object.values(FurnishingStatus).map((val) => (
                      <option key={val} value={val}>
                        {formatEnumLabel(val)}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <Label htmlFor="inv-commission">Commission Share (%) — Disclosed on Match</Label>
                  <Input
                    id="inv-commission"
                    type="number"
                    step="0.1"
                    min={0}
                    max={25}
                    value={form.commissionExpectationPct}
                    onChange={(e) => setForm((p) => ({ ...p, commissionExpectationPct: e.target.value }))}
                  />
                </div>

                <div>
                  <Label htmlFor="inv-possession">Possession Timeline</Label>
                  <Input
                    id="inv-possession"
                    value={form.possessionTimeline}
                    onChange={(e) => setForm((p) => ({ ...p, possessionTimeline: e.target.value }))}
                  />
                </div>

                <div className="sm:col-span-2">
                  <Label htmlFor="inv-highlights">Connectivity Highlights (comma-separated)</Label>
                  <Input
                    id="inv-highlights"
                    value={form.connectivityHighlights}
                    onChange={(e) => setForm((p) => ({ ...p, connectivityHighlights: e.target.value }))}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-4 rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] p-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#181818]">
                  Section 2 · Property Photos &amp; Confidential Documents
                </p>
                <p className="mt-0.5 text-[11px] text-[#525252]">
                  Attach property images and confidential ownership/mandate documents directly while saving this listing.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Property Photos (PNG / JPG / WEBP)</Label>
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#D4D4D4] bg-white px-4 py-3 text-xs font-semibold text-[#181818] hover:border-[#991B1B]">
                    <ImagePlus className="h-4 w-4 text-[#991B1B]" />
                    <span>Select Property Images</span>
                    <input
                      type="file"
                      multiple
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      onChange={(e) => {
                        const files = Array.from(e.target.files ?? []);
                        if (files.length > 0) {
                          setPendingMediaFiles((prev) => [...prev, ...files]);
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {pendingMediaFiles.length > 0 ? (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {pendingMediaFiles.map((file, idx) => (
                        <div
                          key={`${file.name}-${idx}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-2.5 py-1 text-[11px] font-medium text-[#181818]"
                        >
                          <span className="max-w-[160px] truncate">{file.name}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${file.name}`}
                            onClick={() =>
                              setPendingMediaFiles((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-[#991B1B] hover:text-[#7F1D1D]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <Label>Confidential Documents (Private Vault — PDF / Image)</Label>
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#FECACA] bg-white px-4 py-3 text-xs font-semibold text-[#181818] hover:border-[#991B1B]">
                    <UploadCloud className="h-4 w-4 text-[#991B1B]" />
                    <span>Select Ownership / Mandate Docs</span>
                    <input
                      type="file"
                      multiple
                      accept=".pdf,.png,.jpg,.jpeg"
                      className="sr-only"
                      onChange={(e) => {
                        const files = Array.from(e.target.files ?? []);
                        if (files.length > 0) {
                          setPendingDocFiles((prev) => [...prev, ...files]);
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {pendingDocFiles.length > 0 ? (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {pendingDocFiles.map((file, idx) => (
                        <div
                          key={`${file.name}-${idx}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#FECACA] bg-white px-2.5 py-1 text-[11px] font-medium text-[#7F1D1D]"
                        >
                          <span className="max-w-[160px] truncate">{file.name}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${file.name}`}
                            onClick={() =>
                              setPendingDocFiles((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-[#991B1B] hover:text-[#7F1D1D]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-[#991B1B]" />
                  <p className="text-xs font-bold uppercase tracking-wide text-[#991B1B]">
                    Section 3 · Confidential Isolation (Strictly Locked From Partners)
                  </p>
                </div>
                <Badge tone="red">Confidential Locked</Badge>
              </div>
              <p className="text-xs text-[#7F1D1D]">
                Stored in isolated confidential tables. Never returned in discovery or collaboration
                APIs until client policy explicitly approves full disclosure.
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Label htmlFor="inv-exact-address">Exact Street / Society Address Line</Label>
                  <Input
                    id="inv-exact-address"
                    required
                    value={form.exactAddressLine}
                    onChange={(e) => setForm((p) => ({ ...p, exactAddressLine: e.target.value }))}
                    placeholder="Tower B, Flat 1204, Prestige Shantiniketan, Whitefield Main Rd"
                  />
                </div>
                <div>
                  <Label htmlFor="inv-unit-code">Unit / Villa / Plot Code</Label>
                  <Input
                    id="inv-unit-code"
                    value={form.unitNumberOrPlotCode}
                    onChange={(e) => setForm((p) => ({ ...p, unitNumberOrPlotCode: e.target.value }))}
                    placeholder="B-1204"
                  />
                </div>
                <div>
                  <Label htmlFor="inv-postal">Postal / PIN Code</Label>
                  <Input
                    id="inv-postal"
                    value={form.postalCode}
                    onChange={(e) => setForm((p) => ({ ...p, postalCode: e.target.value }))}
                    placeholder="560048"
                  />
                </div>
                <div>
                  <Label htmlFor="inv-lat">Exact Latitude (Protected)</Label>
                  <Input
                    id="inv-lat"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={form.latitude}
                    onChange={(e) => setForm((p) => ({ ...p, latitude: e.target.value }))}
                    placeholder="12.989912"
                  />
                </div>
                <div>
                  <Label htmlFor="inv-lng">Exact Longitude (Protected)</Label>
                  <Input
                    id="inv-lng"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={form.longitude}
                    onChange={(e) => setForm((p) => ({ ...p, longitude: e.target.value }))}
                    placeholder="77.728145"
                  />
                </div>
                <div>
                  <Label htmlFor="inv-seller-name">Seller Client Name (Confidential)</Label>
                  <Input
                    id="inv-seller-name"
                    value={form.sellerClientName}
                    onChange={(e) => setForm((p) => ({ ...p, sellerClientName: e.target.value }))}
                    placeholder="Ramesh Kulkarni"
                  />
                </div>
                <div>
                  <Label htmlFor="inv-seller-phone">Seller Client Phone (Confidential)</Label>
                  <Input
                    id="inv-seller-phone"
                    value={form.sellerClientPhone}
                    onChange={(e) => setForm((p) => ({ ...p, sellerClientPhone: e.target.value }))}
                    placeholder="+919900011223"
                  />
                </div>
                <div>
                  <Label htmlFor="inv-seller-ref">Anonymized Seller Reference Label</Label>
                  <Input
                    id="inv-seller-ref"
                    value={form.sellerReferenceLabel}
                    onChange={(e) => setForm((p) => ({ ...p, sellerReferenceLabel: e.target.value }))}
                    placeholder="Exclusive Mandate #KA-WFD-01"
                  />
                </div>
                <div>
                  <Label htmlFor="inv-auth-note">Owner Authorization Reference</Label>
                  <Input
                    id="inv-auth-note"
                    value={form.ownerAuthorizationNote}
                    onChange={(e) => setForm((p) => ({ ...p, ownerAuthorizationNote: e.target.value }))}
                    placeholder="Signed mandate letter on file"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending
                  ? 'Saving Clean Core Inventory...'
                  : editingId
                    ? 'Save Inventory Changes'
                    : 'Create Inventory Mandate'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setFormOpen(false);
                  setEditingId(null);
                  setPendingMediaFiles([]);
                  setPendingDocFiles([]);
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

      {inventoryQuery.isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-36 w-full" />
          ))}
        </div>
      ) : inventoryQuery.error ? (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEE2E2] p-4 text-xs text-[#991B1B]" role="alert">
          {inventoryQuery.error instanceof Error ? inventoryQuery.error.message : 'Unable to load inventory'}
        </div>
      ) : items.length === 0 ? (
        formOpen ? null : (
          <EmptyState
            icon={<Building2 className="h-8 w-8 text-[#991B1B]" />}
            title="No Clean Core Sell Inventory Yet"
            description="Submit your first verified property mandate. Only approximate area and non-identifying specs are shared in discovery."
            action={
              <Button size="sm" onClick={() => setFormOpen(true)}>
                Add Sell Inventory
              </Button>
            }
          />
        )
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <Card key={item.id}>
              <CardContent className="space-y-4 p-5">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                  <div className="flex flex-col sm:flex-row items-start gap-3.5 sm:gap-4 min-w-0 flex-1 w-full">
                    {item.media?.[0]?.url ? (
                      <img
                        src={item.media[0].url}
                        alt={item.media[0].caption || item.title}
                        className="h-40 w-full sm:h-20 sm:w-24 shrink-0 rounded-xl border border-[#E6E6E6] object-cover bg-[#F7F7F8]"
                      />
                    ) : (
                      <div className="flex h-36 w-full sm:h-20 sm:w-24 shrink-0 flex-col items-center justify-center rounded-xl border border-dashed border-[#D4D4D4] bg-[#F7F7F8] text-[#737373]">
                        <Building2 className="h-6 w-6" />
                        <span className="mt-1 text-[10px] font-medium">No Photo</span>
                      </div>
                    )}
                    <div className="space-y-1 min-w-0 w-full">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-bold text-[#181818]">{item.title}</h2>
                        <Badge tone={statusBadgeTone(item.status)}>{formatEnumLabel(item.status)}</Badge>
                      </div>
                      <p className="text-xs text-[#616161]">
                        {item.approxAreaLabel} · {formatEnumLabel(item.category)} · {formatEnumLabel(item.propertyType)}{' '}
                        · {formatEnumLabel(item.purpose)}
                      </p>
                      <p className="text-xs text-[#616161]">{item.summary}</p>
                    </div>
                  </div>
                  <div className="text-left sm:text-right shrink-0">
                    <p className="text-lg font-bold text-[#181818]">
                      {formatCurrencyAmount(item.askingPrice, item.currency)}
                    </p>
                    {item.bedrooms != null ? (
                      <p className="text-xs text-[#616161]">
                        {item.bedrooms} BHK · {item.builtUpAreaSqFt ?? '--'} sq.ft
                      </p>
                    ) : null}
                  </div>
                </div>

                {item.confidentialDetail ? (
                  <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#7F1D1D]">
                    <div className="flex items-center gap-1.5 font-semibold text-[#991B1B]">
                      <Lock className="h-3.5 w-3.5" /> Owner-Only Confidential View (Never Shared With Partners)
                    </div>
                    <p className="mt-1">
                      <strong>Exact Address:</strong> {item.confidentialDetail.exactAddressLine}
                      {item.confidentialDetail.unitNumberOrPlotCode
                        ? ` · Unit ${item.confidentialDetail.unitNumberOrPlotCode}`
                        : ''}
                    </p>
                    {item.confidentialDetail.sellerClientName || item.confidentialDetail.sellerClientPhone ? (
                      <p className="mt-0.5">
                        <strong>Seller Client:</strong> {item.confidentialDetail.sellerClientName || 'Hidden'}{' '}
                        {item.confidentialDetail.sellerClientPhone
                          ? `(${item.confidentialDetail.sellerClientPhone})`
                          : ''}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E6E6E6] pt-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditingId(item.id);
                        setForm(formFromItem(item));
                        setFormOpen(true);
                      }}
                    >
                      <Pencil className="mr-1 h-3.5 w-3.5" /> Edit
                    </Button>
                    <Link href={`/workspace/matches?inventoryId=${item.id}`}>
                      <Button size="sm" variant="outline">
                        <GitCompare className="mr-1 h-3.5 w-3.5" /> Find Matching Buyers
                      </Button>
                    </Link>

                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#E6E6E6] px-2.5 py-1.5 text-xs font-medium text-[#181818] hover:border-[#991B1B]">
                      <ImagePlus className="h-3.5 w-3.5 text-[#991B1B]" />
                      {uploadingForId === item.id ? 'Uploading...' : 'Add Property Photo'}
                      <input
                        type="file"
                        className="sr-only"
                        accept="image/png,image/jpeg,image/webp"
                        disabled={uploadingForId === item.id}
                        onChange={(e) =>
                          void handleUploadAttachment(item.id, 'MEDIA', e.target.files?.[0] ?? null)
                        }
                      />
                    </label>

                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#E6E6E6] px-2.5 py-1.5 text-xs font-medium text-[#181818] hover:border-[#991B1B]">
                      <UploadCloud className="h-3.5 w-3.5 text-[#991B1B]" />
                      {uploadingForId === item.id ? 'Uploading...' : 'Attach Confidential Doc'}
                      <input
                        type="file"
                        className="sr-only"
                        accept=".pdf,.png,.jpg,.jpeg"
                        disabled={uploadingForId === item.id}
                        onChange={(e) =>
                          void handleUploadAttachment(item.id, 'DOCUMENT', e.target.files?.[0] ?? null)
                        }
                      />
                    </label>
                  </div>

                  <div className="flex items-center gap-2">
                    <Label htmlFor={`inv-status-${item.id}`} className="mb-0 text-[11px]">
                      Status
                    </Label>
                    <Select
                      id={`inv-status-${item.id}`}
                      value={item.status}
                      disabled={statusMutation.isPending}
                      onChange={(e) =>
                        statusMutation.mutate({
                          id: item.id,
                          status: e.target.value as CoreInventoryStatus,
                        })
                      }
                      className="h-8 w-44 text-xs"
                    >
                      <option value="PENDING_REVIEW" disabled>Pending Admin Review</option>
                      <option value="OPEN_FOR_MATCHING">Open For Matching</option>
                      <option value="PAUSED">Paused</option>
                      <option value="SOLD">Sold</option>
                      <option value="INACTIVE">Inactive</option>
                      <option value="ARCHIVED">Archived</option>
                    </Select>
                  </div>
                </div>

                {(item.media?.length ?? 0) > 1 ? (
                  <div className="flex flex-wrap gap-2">
                    {item.media?.map((m) => (
                      <img
                        key={m.id}
                        src={m.url}
                        alt={m.caption || item.title}
                        className="h-14 w-20 rounded-lg border border-[#E6E6E6] object-cover"
                      />
                    ))}
                  </div>
                ) : null}

                {(item.documents?.length ?? 0) > 0 ? (
                  <div className="flex flex-wrap gap-2 text-xs">
                    {item.documents?.map((doc) => (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={async () => {
                          const res = (await businessApi.core.inventory.downloadDocument(item.id, doc.id)).data;
                          if (res.configured && res.downloadUrl) {
                            window.open(res.downloadUrl, '_blank', 'noopener,noreferrer');
                          } else {
                            setStatusMessage(res.message || `Document URL: ${res.downloadUrl}`);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-[#E6E6E6] bg-[#F7F7F8] px-2.5 py-1 text-[11px] font-medium text-[#181818] hover:border-[#991B1B]"
                      >
                        <Download className="h-3 w-3 text-[#991B1B]" />
                        {doc.fileName} (Confidential)
                      </button>
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
