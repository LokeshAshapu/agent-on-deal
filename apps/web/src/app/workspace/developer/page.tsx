'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UnitStatus } from '@aod/types';
import { formatCurrencyAmount } from '@aod/design-system';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Input, Label, Select, Textarea } from '@aod/ui';
import { businessApi, useBusinessStore } from '@/lib/business-store';

interface DevProjectRow {
  id: string;
  name: string;
  slug: string;
  reraNumber?: string | null;
  status: string;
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
        label: string;
        units: Array<{ id: string; unitReference: string; unitNumber: string; price: number | string; status: UnitStatus }>;
      }>;
    }>;
  }>;
}

export default function BusinessDeveloperPage() {
  const queryClient = useQueryClient();
  const { activeOrganisationId } = useBusinessStore();
  const [projName, setProjName] = React.useState('');
  const [projDesc, setProjDesc] = React.useState('');
  const [projRera, setProjRera] = React.useState('');
  const [msg, setMsg] = React.useState<{ ok?: string; err?: string }>({});

  const [phaseName, setPhaseName] = React.useState<Record<string, string>>({});
  const [buildingName, setBuildingName] = React.useState<Record<string, string>>({});
  const [unitFloorSpec, setUnitFloorSpec] = React.useState<Record<string, { floor: number; label: string; unitNums: string; basePrice: number }>>({});

  const { data: projects } = useQuery({
    queryKey: ['dev-projects', activeOrganisationId],
    queryFn: async () => (await businessApi.get<DevProjectRow[]>('/projects/manage/mine', undefined, activeOrganisationId)).data,
    enabled: Boolean(activeOrganisationId),
  });

  const { data: partners } = useQuery({
    queryKey: ['dev-partners', activeOrganisationId],
    queryFn: async () =>
      (
        await businessApi.get<Array<{ id: string; commissionPct: string | number; approvalStatus: string; agency: { name: string } }>>(
          '/projects/channel-partners/list',
          undefined,
          activeOrganisationId,
        )
      ).data,
    enabled: Boolean(activeOrganisationId),
  });

  const { data: hierarchy } = useQuery({
    queryKey: ['locations-hierarchy'],
    queryFn: async () =>
      (
        await businessApi.get<{
          countries: Array<{ states: Array<{ cities: Array<{ id: string; localities: Array<{ id: string }> }> }> }>;
        }>('/locations/hierarchy')
      ).data,
  });

  const defaultCity = hierarchy?.countries[0]?.states[0]?.cities[0];

  const createProjMut = useMutation({
    mutationFn: async () => {
      if (!defaultCity) throw new Error('Location hierarchy unavailable');
      return businessApi.post(
        '/projects',
        {
          name: projName,
          category: 'RESIDENTIAL',
          cityId: defaultCity.id,
          localityId: defaultCity.localities[0]?.id,
          addressLine: 'Main Project Corridor',
          description: projDesc,
          reraNumber: projRera || undefined,
        },
        activeOrganisationId,
      );
    },
    onSuccess: () => {
      setProjName('');
      setProjDesc('');
      setMsg({ ok: 'Developer project created as Draft. Add phases, buildings, and units below.' });
      void queryClient.invalidateQueries({ queryKey: ['dev-projects'] });
    },
    onError: (err) => setMsg({ err: err instanceof Error ? err.message : 'Unable to create project' }),
  });

  if (!activeOrganisationId) {
    return (
      <EmptyState
        title="Developer Organisation Context Required"
        description="Switch to a Builder / Developer organisation in the header to manage projects, phases, and unit matrices."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#101010]">Builder & Developer Inventory</h1>
        <p className="text-xs text-[#525252]">Manage Project → Phase → Building → Floor → Unit status transitions & channel partners.</p>
      </div>

      {msg.ok && <div className="rounded-lg bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">{msg.ok}</div>}
      {msg.err && <div className="rounded-lg bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">{msg.err}</div>}

      <Card>
        <CardHeader><CardTitle>Create New Development Project</CardTitle></CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createProjMut.mutate();
            }}
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
          >
            <div>
              <Label>Project Name</Label>
              <Input required value={projName} onChange={(e) => setProjName(e.target.value)} placeholder="e.g. Horizon Sky Towers" />
            </div>
            <div>
              <Label>RERA Registration ID</Label>
              <Input value={projRera} onChange={(e) => setProjRera(e.target.value)} placeholder="PRM/KA/RERA/..." />
            </div>
            <div className="sm:col-span-2">
              <Label>Project Description</Label>
              <Textarea required value={projDesc} onChange={(e) => setProjDesc(e.target.value)} />
            </div>
            <div>
              <Button type="submit" variant="primary" loading={createProjMut.isPending}>Create Project</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {(projects || []).map((proj) => (
        <Card key={proj.id}>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>{proj.name}</CardTitle>
                {proj.reraNumber && <p className="text-xs text-[#525252]">RERA: {proj.reraNumber}</p>}
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={proj.status === 'PUBLISHED' ? 'success' : 'dark'}>{proj.status}</Badge>
                {proj.status === 'DRAFT' && (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={async () => {
                      await businessApi.post(`/projects/${proj.id}/submit`, undefined, activeOrganisationId);
                      setMsg({ ok: `Submitted ${proj.name} to Super Admin moderation.` });
                      void queryClient.invalidateQueries({ queryKey: ['dev-projects'] });
                    }}
                  >
                    Submit for Moderation
                  </Button>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const name = (phaseName[proj.id] || '').trim();
                if (!name) return;
                await businessApi.post(
                  `/projects/${proj.id}/phases`,
                  { name, phaseCode: `PH${proj.phases.length + 1}` },
                  activeOrganisationId,
                );
                setPhaseName((prev) => ({ ...prev, [proj.id]: '' }));
                void queryClient.invalidateQueries({ queryKey: ['dev-projects'] });
              }}
              className="flex flex-wrap gap-2 rounded-lg border border-[#E5E5E5] bg-[#F7F7F8] p-3"
            >
              <Input
                value={phaseName[proj.id] || ''}
                onChange={(e) => setPhaseName((prev) => ({ ...prev, [proj.id]: e.target.value }))}
                placeholder="New Phase name (e.g. Phase 1 Tower Launch)"
                className="max-w-xs"
              />
              <Button type="submit" size="sm" variant="outline">Add Phase</Button>
            </form>

            {proj.phases.map((ph) => (
              <div key={ph.id} className="space-y-3 rounded-xl border border-[#E5E5E5] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[#101010]">{ph.name} ({ph.phaseCode})</span>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const bName = (buildingName[ph.id] || '').trim();
                      if (!bName) return;
                      await businessApi.post(
                        `/projects/phases/${ph.id}/buildings`,
                        { name: bName, code: `T${ph.buildings.length + 1}`, totalFloors: 12 },
                        activeOrganisationId,
                      );
                      setBuildingName((prev) => ({ ...prev, [ph.id]: '' }));
                      void queryClient.invalidateQueries({ queryKey: ['dev-projects'] });
                    }}
                    className="flex gap-2"
                  >
                    <Input
                      value={buildingName[ph.id] || ''}
                      onChange={(e) => setBuildingName((prev) => ({ ...prev, [ph.id]: e.target.value }))}
                      placeholder="Tower / Building name..."
                      className="h-8 w-44 text-xs"
                    />
                    <Button type="submit" size="sm" variant="outline">Add Building</Button>
                  </form>
                </div>

                {ph.buildings.map((b) => {
                  const spec = unitFloorSpec[b.id] || { floor: b.floors.length + 1, label: `Floor ${b.floors.length + 1}`, unitNums: '101,102,103', basePrice: 12500000 };
                  return (
                    <div key={b.id} className="space-y-3 rounded-lg border border-[#E5E5E5] bg-[#F7F7F8] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#101010]">{b.name} ({b.code})</span>
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const nums = spec.unitNums.split(',').map((s) => s.trim()).filter(Boolean);
                            if (nums.length === 0) return;
                            await businessApi.post(
                              `/projects/${proj.id}/buildings/${b.id}/units`,
                              {
                                floorNumber: spec.floor,
                                label: spec.label,
                                unitType: {
                                  name: '3 BHK Signature',
                                  bhkConfig: '3 BHK',
                                  bedrooms: 3,
                                  bathrooms: 3,
                                  carpetAreaSqFt: 1450,
                                  builtUpAreaSqFt: 1850,
                                  basePrice: spec.basePrice,
                                },
                                unitNumbers: nums,
                              },
                              activeOrganisationId,
                            );
                            void queryClient.invalidateQueries({ queryKey: ['dev-projects'] });
                          }}
                          className="flex flex-wrap items-center gap-2 text-xs"
                        >
                          <Input
                            type="number"
                            value={spec.floor}
                            onChange={(e) => setUnitFloorSpec((p) => ({ ...p, [b.id]: { ...spec, floor: Number(e.target.value) || 1, label: `Floor ${Number(e.target.value) || 1}` } }))}
                            className="h-8 w-20"
                            title="Floor number"
                          />
                          <Input
                            value={spec.unitNums}
                            onChange={(e) => setUnitFloorSpec((p) => ({ ...p, [b.id]: { ...spec, unitNums: e.target.value } }))}
                            className="h-8 w-36"
                            placeholder="101,102,103"
                          />
                          <Input
                            type="number"
                            value={spec.basePrice}
                            onChange={(e) => setUnitFloorSpec((p) => ({ ...p, [b.id]: { ...spec, basePrice: Number(e.target.value) || 5000000 } }))}
                            className="h-8 w-28"
                            placeholder="Price"
                          />
                          <Button type="submit" size="sm" variant="dark">Add Floor & Units</Button>
                        </form>
                      </div>

                      {b.floors.map((fl) => (
                        <div key={fl.id} className="space-y-2">
                          <div className="text-[11px] font-bold text-[#525252]">{fl.label}</div>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            {fl.units.map((u) => (
                              <div key={u.id} className="rounded-lg border border-[#E5E5E5] bg-white p-3 space-y-2 text-xs">
                                <div className="flex justify-between font-bold">
                                  <span>{u.unitReference}</span>
                                  <Badge tone={u.status === 'AVAILABLE' ? 'success' : 'warning'}>{u.status}</Badge>
                                </div>
                                <div className="font-bold text-[#991B1B] tabular-nums">{formatCurrencyAmount(Number(u.price), 'INR', true)}</div>
                                <Select
                                  aria-label={`Change status for ${u.unitReference}`}
                                  value={u.status}
                                  onChange={async (e) => {
                                    await businessApi.patch(
                                      `/units/${u.id}/status`,
                                      { toStatus: e.target.value, reason: 'Developer console update' },
                                      activeOrganisationId,
                                    );
                                    void queryClient.invalidateQueries({ queryKey: ['dev-projects'] });
                                  }}
                                  className="h-8 text-xs"
                                >
                                  {Object.values(UnitStatus).map((st) => (
                                    <option key={st} value={st}>{st}</option>
                                  ))}
                                </Select>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            ))}
          </CardContent>
        </Card>
      ))}

      <Card>
        <CardHeader><CardTitle>Approved Channel Partners ({(partners || []).length})</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {(partners || []).map((p) => (
            <div key={p.id} className="flex items-center justify-between rounded border border-[#E5E5E5] p-3 text-xs">
              <span className="font-bold">{p.agency.name}</span>
              <span>{String(p.commissionPct)}% commission • {p.approvalStatus}</span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
