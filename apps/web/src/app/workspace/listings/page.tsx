'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import type { PropertySummaryDto } from '@aod/types';
import { formatCurrencyAmount } from '@aod/design-system';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DataTable,
  Input,
  Label,
  MediaUploadDropzone,
  Select,
  Textarea,
} from '@aod/ui';
import { businessApi, useBusinessStore } from '@/lib/business-store';

export default function BusinessListingsPage() {
  const queryClient = useQueryClient();
  const { activeOrganisationId } = useBusinessStore();
  const [showCreate, setShowCreate] = React.useState(false);
  const [uploadListingId, setUploadListingId] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<{ ok?: string; err?: string }>({});

  const orgUploadClient = React.useMemo(
    () => ({
      post: <T = unknown,>(path: string, body?: unknown) =>
        businessApi.post<T>(path, body, activeOrganisationId),
      get: <T = unknown,>(path: string) =>
        businessApi.get<T>(path, undefined, activeOrganisationId),
    }),
    [activeOrganisationId],
  );
  const [form, setForm] = React.useState({
    title: '',
    description: '',
    purpose: 'BUY',
    category: 'RESIDENTIAL',
    propertyType: 'APARTMENT',
    stateId: '',
    cityId: '',
    localityId: '',
    addressLine: '',
    postalCode: '',
    price: 15000000,
    bedrooms: 3,
    bathrooms: 3,
    builtUpAreaSqFt: 1850,
  });

  const { data: listings, isLoading } = useQuery({
    queryKey: ['biz-listings-table', activeOrganisationId],
    queryFn: async () =>
      (
        await businessApi.get<PropertySummaryDto[]>(
          `/properties/my-inventory?scope=${activeOrganisationId ? 'org' : 'mine'}`,
          undefined,
          activeOrganisationId,
        )
      ).data,
  });

  const { data: hierarchy } = useQuery({
    queryKey: ['locations-hierarchy'],
    queryFn: async () =>
      (
        await businessApi.get<{
          countries: Array<{
            states: Array<{
              id: string;
              name: string;
              cities: Array<{ id: string; name: string; localities: Array<{ id: string; name: string }> }>;
            }>;
          }>;
        }>('/locations/hierarchy')
      ).data,
  });

  const states = React.useMemo(() => hierarchy?.countries.flatMap((c) => c.states) || [], [hierarchy]);
  const cities = (states.find((s) => s.id === form.stateId) || states[0])?.cities || [];
  const localities = (cities.find((c) => c.id === form.cityId) || cities[0])?.localities || [];

  React.useEffect(() => {
    if (!form.stateId && states[0]) {
      const s = states[0];
      const c = s.cities[0];
      setForm((prev) => ({ ...prev, stateId: s.id, cityId: c?.id || '', localityId: c?.localities[0]?.id || '' }));
    }
  }, [states, form.stateId]);

  const createMut = useMutation({
    mutationFn: async () => {
      // Coalesce location IDs: if not yet set by async effect, derive from first available option
      const resolvedStateId = form.stateId || states[0]?.id || '';
      const resolvedCities = (states.find((s) => s.id === resolvedStateId) || states[0])?.cities || [];
      const resolvedCityId = form.cityId || resolvedCities[0]?.id || '';
      const resolvedLocalities = (resolvedCities.find((c) => c.id === resolvedCityId) || resolvedCities[0])?.localities || [];
      const resolvedLocalityId = form.localityId || resolvedLocalities[0]?.id || '';
      const res = await businessApi.post<PropertySummaryDto>(
        '/properties',
        {
          ...form,
          stateId: resolvedStateId,
          cityId: resolvedCityId,
          localityId: resolvedLocalityId,
          postedByType: activeOrganisationId ? 'AGENCY' : 'AGENT',
          organisationId: activeOrganisationId,
        },
        activeOrganisationId,
      );
      await businessApi.post(`/properties/${res.data.id}/submit`, undefined, activeOrganisationId);
      return res.data;
    },
    onSuccess: () => {
      setShowCreate(false);
      setNotice({ ok: 'Property created and submitted for moderation review.' });
      void queryClient.invalidateQueries({ queryKey: ['biz-listings-table'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Unable to create listing' }),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#101010]">Property Inventory</h1>
          <p className="text-xs text-[#525252]">Create, submit, pause, renew, and promote listings with duplicate checks.</p>
        </div>
        <Button variant="primary" onClick={() => setShowCreate((v) => !v)}>
          <Plus className="h-4 w-4" /> New Listing
        </Button>
      </div>

      {notice.ok && <div className="rounded-lg bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">{notice.ok}</div>}
      {notice.err && <div className="rounded-lg bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">{notice.err}</div>}

      {showCreate && (
        <Card>
          <CardHeader><CardTitle>Add Listing to Inventory</CardTitle></CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createMut.mutate();
              }}
              className="grid grid-cols-1 gap-4 sm:grid-cols-3"
            >
              <div className="sm:col-span-3">
                <Label>Title</Label>
                <Input required minLength={8} value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
              </div>
              <div>
                <Label>Purpose</Label>
                <Select value={form.purpose} onChange={(e) => setForm((f) => ({ ...f, purpose: e.target.value }))}>
                  <option value="BUY">Buy / Sale</option>
                  <option value="RENT">Rent</option>
                  <option value="LEASE">Lease</option>
                </Select>
              </div>
              <div>
                <Label>State</Label>
                <Select value={form.stateId} onChange={(e) => setForm((f) => ({ ...f, stateId: e.target.value }))}>
                  {states.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </div>
              <div>
                <Label>City</Label>
                <Select value={form.cityId} onChange={(e) => setForm((f) => ({ ...f, cityId: e.target.value }))}>
                  {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </div>
              <div>
                <Label>Locality</Label>
                <Select value={form.localityId} onChange={(e) => setForm((f) => ({ ...f, localityId: e.target.value }))}>
                  {localities.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </Select>
              </div>
              <div>
                <Label>Address</Label>
                <Input required value={form.addressLine} onChange={(e) => setForm((f) => ({ ...f, addressLine: e.target.value }))} />
              </div>
              <div>
                <Label>Postal Code</Label>
                <Input required value={form.postalCode} onChange={(e) => setForm((f) => ({ ...f, postalCode: e.target.value }))} />
              </div>
              <div>
                <Label>Asking Price (INR)</Label>
                <Input type="number" required value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: Number(e.target.value) || 0 }))} />
              </div>
              <div>
                <Label>Area (sq.ft)</Label>
                <Input type="number" value={form.builtUpAreaSqFt} onChange={(e) => setForm((f) => ({ ...f, builtUpAreaSqFt: Number(e.target.value) || 0 }))} />
              </div>
              <div className="sm:col-span-3">
                <Label>Description (30+ chars)</Label>
                <Textarea required minLength={30} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
              </div>
              <div className="sm:col-span-3 flex gap-2">
                <Button type="submit" variant="primary" loading={createMut.isPending}>Create & Submit</Button>
                <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <DataTable
        loading={isLoading}
        rows={listings || []}
        rowKey={(r) => r.id}
        columns={[
          { key: 'ref', header: 'Ref', render: (r) => <span className="font-mono text-xs font-bold">{r.referenceCode}</span> },
          {
            key: 'title',
            header: 'Property',
            render: (r) => (
              <div>
                <p className="font-bold text-sm">{r.title}</p>
                <p className="text-xs text-[#525252]">{r.localityName}, {r.cityName}</p>
              </div>
            ),
          },
          { key: 'price', header: 'Price', render: (r) => <span className="font-bold tabular-nums">{formatCurrencyAmount(r.price, r.currency, true)}</span> },
          { key: 'status', header: 'Status', render: (r) => <Badge tone={r.listingStatus === 'PUBLISHED' ? 'success' : 'warning'}>{r.listingStatus}</Badge> },
          {
            key: 'actions',
            header: 'Actions',
            render: (r) => (
              <div className="flex flex-wrap gap-1.5">
                {r.listingStatus === 'DRAFT' && (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={async () => {
                      await businessApi.post(`/properties/${r.id}/submit`, undefined, activeOrganisationId);
                      void queryClient.invalidateQueries({ queryKey: ['biz-listings-table'] });
                    }}
                  >
                    Submit
                  </Button>
                )}
                {r.listingStatus === 'PUBLISHED' && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      try {
                        await businessApi.post(`/promotions/listings/${r.id}`, { days: 14 }, activeOrganisationId);
                        setNotice({ ok: `Promoted ${r.referenceCode} as Featured/Sponsored.` });
                      } catch (err) {
                        setNotice({ err: err instanceof Error ? err.message : 'Unable to promote' });
                      }
                    }}
                  >
                    Promote
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    await businessApi.post(`/properties/${r.id}/renew`, undefined, activeOrganisationId);
                    void queryClient.invalidateQueries({ queryKey: ['biz-listings-table'] });
                  }}
                >
                  Renew
                </Button>
                <Button
                  size="sm"
                  variant="dark"
                  onClick={() => setUploadListingId((prev) => (prev === r.id ? null : r.id))}
                >
                  {uploadListingId === r.id ? 'Hide Uploads' : 'Media / Docs'}
                </Button>
              </div>
            ),
          },
        ]}
      />

      {uploadListingId && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Listing Media & Private Documents Uploader</CardTitle>
              <Button size="sm" variant="ghost" onClick={() => setUploadListingId(null)}>
                Close
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <MediaUploadDropzone
              listingId={uploadListingId}
              client={orgUploadClient}
              onUploaded={() => void queryClient.invalidateQueries({ queryKey: ['biz-listings-table'] })}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
