'use client';

import * as React from 'react';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, CheckCircle2, Layers, MapPin } from 'lucide-react';
import { formatArea, formatCurrencyAmount } from '@aod/design-system';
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
  Skeleton,
} from '@aod/ui';
import { apiClient, useMarketplaceStore } from '@/lib/store';

interface ProjectDetail {
  id: string;
  slug: string;
  name: string;
  description: string;
  addressLine: string;
  reraNumber?: string | null;
  constructionStatus: string;
  currency: string;
  highlights: string[];
  amenities: string[];
  paymentPlansJson?: Array<{ stage: string; pct: number }>;
  city: { name: string };
  locality: { name: string };
  developer: { organisation: { name: string; slug: string } };
  phases: Array<{
    id: string;
    name: string;
    phaseCode: string;
    buildings: Array<{
      id: string;
      name: string;
      code: string;
      floors: Array<{
        id: string;
        floorNumber: number;
        label: string;
        units: Array<{
          id: string;
          unitReference: string;
          unitNumber: string;
          facing?: string | null;
          price: number | string;
          status: 'AVAILABLE' | 'RESERVED' | 'UNDER_OFFER' | 'SOLD' | 'ON_HOLD';
          unitType: {
            name: string;
            bhkConfig: string;
            carpetAreaSqFt: number | string;
            builtUpAreaSqFt: number | string;
          };
        }>;
      }>;
    }>;
  }>;
}

export default function ProjectDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const queryClient = useQueryClient();
  const { user } = useMarketplaceStore();
  const [selectedUnit, setSelectedUnit] = React.useState<{
    id: string;
    unitReference: string;
    price: number;
  } | null>(null);
  const [buyerName, setBuyerName] = React.useState(user?.fullName || '');
  const [buyerEmail, setBuyerEmail] = React.useState(user?.email || '');
  const [buyerPhone, setBuyerPhone] = React.useState(user?.phone || '+919800000000');
  const [tokenAmount, setTokenAmount] = React.useState(100000);
  const [reserveNotice, setReserveNotice] = React.useState<{ ok?: string; err?: string }>({});

  React.useEffect(() => {
    if (user) {
      setBuyerName((prev) => prev || user.fullName || '');
      setBuyerEmail((prev) => prev || user.email || '');
      setBuyerPhone((prev) => (prev && prev !== '+919800000000' ? prev : user.phone || '+919800000000'));
    }
  }, [user]);

  const { data: project, isLoading } = useQuery({
    queryKey: ['project-detail', slug],
    queryFn: async () => (await apiClient.get<ProjectDetail>(`/projects/${slug}`)).data,
  });

  const reserveMutation = useMutation({
    mutationFn: async () => {
      if (!selectedUnit) return;
      return apiClient.post('/units/reserve', {
        unitId: selectedUnit.id,
        buyerName,
        buyerEmail,
        buyerPhone,
        tokenAmount,
      });
    },
    onSuccess: () => {
      setReserveNotice({ ok: `Unit ${selectedUnit?.unitReference} reserved atomically! Availability updated.` });
      setSelectedUnit(null);
      void queryClient.invalidateQueries({ queryKey: ['project-detail', slug] });
    },
    onError: (err) => {
      setReserveNotice({ err: err instanceof Error ? err.message : 'Reservation failed' });
    },
  });

  if (isLoading) {
    return (
      <div className="mx-auto max-w-7xl p-8 space-y-6">
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="mx-auto max-w-4xl p-12">
        <EmptyState title="Project not found" description="This developer project does not exist or is archived." />
      </div>
    );
  }

  const statusTone = (status: string) =>
    status === 'AVAILABLE'
      ? 'success'
      : status === 'RESERVED' || status === 'UNDER_OFFER'
        ? 'warning'
        : status === 'SOLD'
          ? 'red'
          : 'neutral';

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      <Card>
        <CardContent className="p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="dark">{project.constructionStatus.replace(/_/g, ' ')}</Badge>
            {project.reraNumber && <Badge tone="info">RERA: {project.reraNumber}</Badge>}
            <Badge tone="success">
              <CheckCircle2 className="h-3 w-3" /> {project.developer.organisation.name}
            </Badge>
          </div>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-[#101010]">{project.name}</h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-[#525252]">
            <MapPin className="h-4 w-4 text-[#DC2626]" />
            {project.addressLine} • {project.locality.name}, {project.city.name}
          </p>
          <p className="mt-4 max-w-3xl text-sm leading-relaxed text-[#525252]">{project.description}</p>

          {project.highlights.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-2">
              {project.highlights.map((h) => (
                <Badge key={h} tone="neutral">
                  {h}
                </Badge>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {reserveNotice.ok && (
        <div className="rounded-xl border border-[#BBF7D0] bg-[#DCFCE7] p-4 text-sm font-semibold text-[#14532D]">
          {reserveNotice.ok}
        </div>
      )}
      {reserveNotice.err && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-sm font-semibold text-[#991B1B]">
          {reserveNotice.err}
        </div>
      )}

      {/* Developer -> Phase -> Building -> Floor -> Unit Inventory Explorer */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-extrabold text-[#101010]">Live Unit Inventory Matrix</h2>
            <p className="text-xs text-[#525252]">
              Select any available unit to place a concurrency-protected booking reservation.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <Badge tone="success">Available</Badge>
            <Badge tone="warning">Reserved / Under Offer</Badge>
            <Badge tone="red">Sold</Badge>
          </div>
        </div>

        {project.phases.map((phase) => (
          <Card key={phase.id}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-[#DC2626]" />
                {phase.name} ({phase.phaseCode})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              {phase.buildings.map((bld) => (
                <div key={bld.id} className="space-y-3">
                  <h3 className="text-sm font-bold text-[#101010] flex items-center gap-2">
                    <Building2 className="h-4 w-4" />
                    {bld.name}
                  </h3>
                  {bld.floors.map((floor) => (
                    <div key={floor.id} className="rounded-xl border border-[#E5E5E5] bg-[#F7F7F8] p-4">
                      <div className="mb-3 text-xs font-bold uppercase tracking-wider text-[#525252]">
                        {floor.label}
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        {floor.units.map((u) => (
                          <div
                            key={u.id}
                            className="rounded-lg border border-[#E5E5E5] bg-white p-3.5 flex flex-col justify-between gap-3"
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-xs font-bold text-[#101010]">{u.unitReference}</span>
                                <Badge tone={statusTone(u.status)}>{u.status}</Badge>
                              </div>
                              <p className="mt-1.5 text-sm font-bold text-[#101010]">
                                Unit {u.unitNumber} • {u.unitType.bhkConfig}
                              </p>
                              <p className="text-xs text-[#525252]">
                                Carpet {formatArea(Number(u.unitType.carpetAreaSqFt))} • Built-up{' '}
                                {formatArea(Number(u.unitType.builtUpAreaSqFt))}
                              </p>
                              <p className="mt-2 text-sm font-extrabold text-[#991B1B] tabular-nums">
                                {formatCurrencyAmount(Number(u.price), project.currency, true)}
                              </p>
                            </div>
                            {u.status === 'AVAILABLE' && (
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={() =>
                                  setSelectedUnit({
                                    id: u.id,
                                    unitReference: u.unitReference,
                                    price: Number(u.price),
                                  })
                                }
                              >
                                Reserve Unit
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </CardContent>
          </Card>
        ))}
      </section>

      {selectedUnit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#101010]/60 p-4">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle>Reserve Unit {selectedUnit.unitReference}</CardTitle>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  reserveMutation.mutate();
                }}
                className="space-y-3"
              >
                <div>
                  <Label htmlFor="res-name">Buyer Full Name</Label>
                  <Input id="res-name" required value={buyerName} onChange={(e) => setBuyerName(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="res-email">Email</Label>
                  <Input id="res-email" type="email" required value={buyerEmail} onChange={(e) => setBuyerEmail(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="res-phone">Phone (E.164)</Label>
                  <Input id="res-phone" required value={buyerPhone} onChange={(e) => setBuyerPhone(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="res-token">Token Amount ({project.currency})</Label>
                  <Input
                    id="res-token"
                    type="number"
                    min={0}
                    value={tokenAmount}
                    onChange={(e) => setTokenAmount(Number(e.target.value) || 0)}
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" onClick={() => setSelectedUnit(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" loading={reserveMutation.isPending}>
                    Confirm Atomic Reservation
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {Array.isArray(project.paymentPlansJson) && project.paymentPlansJson.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Construction-Linked Payment Schedule</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            {project.paymentPlansJson.map((stage) => (
              <div key={stage.stage} className="rounded-lg border border-[#E5E5E5] bg-[#F7F7F8] p-4">
                <div className="text-xl font-extrabold text-[#991B1B] tabular-nums">{stage.pct}%</div>
                <div className="mt-1 text-xs font-semibold text-[#101010]">{stage.stage}</div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </main>
  );
}
