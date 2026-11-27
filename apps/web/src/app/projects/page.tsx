'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Building2, CheckCircle2, MapPin } from 'lucide-react';
import { formatCurrencyAmount } from '@aod/design-system';
import { Badge, Card, CardContent, EmptyState, Input, Skeleton } from '@aod/ui';
import { apiClient } from '@/lib/store';

interface ProjectListItem {
  id: string;
  slug: string;
  name: string;
  category: string;
  constructionStatus: string;
  verificationStatus: string;
  reraNumber?: string | null;
  minPrice?: number | string | null;
  maxPrice?: number | string | null;
  currency: string;
  description: string;
  city: { name: string };
  locality: { name: string };
  developer: { organisation: { name: string; verificationStatus: string } };
  phases: Array<{
    buildings: Array<{
      floors: Array<{ units: Array<{ id: string; status: string }> }>;
    }>;
  }>;
}

function ProjectsInner() {
  const params = useSearchParams();
  const [q, setQ] = React.useState(params.get('q') || '');

  const { data: projects, isLoading } = useQuery({
    queryKey: ['public-projects', q],
    queryFn: async () => (await apiClient.get<ProjectListItem[]>('/projects', { q: q || undefined })).data,
  });

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#E5E5E5] pb-6">
        <div>
          <Badge tone="red">Builder & Developer Inventory</Badge>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#101010]">New Projects & Developments</h1>
          <p className="mt-1 text-sm text-[#525252]">
            Explore live unit availability across phases, towers, floors, and RERA-registered projects.
          </p>
        </div>
        <div className="w-full sm:w-80">
          <Input
            placeholder="Filter projects by name..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : !projects || projects.length === 0 ? (
        <EmptyState title="No published projects matched" description="Try clearing the filter or browse resale properties." />
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {projects.map((proj) => {
            const units = proj.phases.flatMap((ph) => ph.buildings.flatMap((b) => b.floors.flatMap((f) => f.units)));
            const availCount = units.filter((u) => u.status === 'AVAILABLE').length;
            return (
              <Link key={proj.id} href={`/projects/${proj.slug}`}>
                <Card className="h-full hover:border-[#101010] transition-colors">
                  <CardContent className="p-6 flex flex-col justify-between h-full">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="dark">{proj.constructionStatus.replace(/_/g, ' ')}</Badge>
                        {proj.verificationStatus === 'VERIFIED' && (
                          <Badge tone="success">
                            <CheckCircle2 className="h-3 w-3" /> Verified Project
                          </Badge>
                        )}
                        {proj.reraNumber && <Badge tone="info">RERA: {proj.reraNumber}</Badge>}
                      </div>
                      <h2 className="mt-3 text-xl font-extrabold text-[#101010]">{proj.name}</h2>
                      <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-[#525252]">
                        <Building2 className="h-3.5 w-3.5" />
                        {proj.developer.organisation.name}
                        <span>•</span>
                        <MapPin className="h-3.5 w-3.5 text-[#DC2626]" />
                        {proj.locality.name}, {proj.city.name}
                      </p>
                      <p className="mt-3 line-clamp-2 text-sm text-[#525252]">{proj.description}</p>
                    </div>

                    <div className="mt-5 flex items-center justify-between border-t border-[#E5E5E5] pt-4">
                      <div>
                        <span className="text-xs text-[#525252]">Indicative Price Range</span>
                        <p className="text-base font-extrabold text-[#101010] tabular-nums">
                          {proj.minPrice ? formatCurrencyAmount(Number(proj.minPrice), proj.currency, true) : 'Price on request'}
                          {proj.maxPrice ? ` – ${formatCurrencyAmount(Number(proj.maxPrice), proj.currency, true)}` : ''}
                        </p>
                      </div>
                      <Badge tone={availCount > 0 ? 'success' : 'neutral'}>{availCount} Units Available</Badge>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </main>
  );
}

export default function ProjectsDirectoryPage() {
  return (
    <React.Suspense fallback={<div className="mx-auto max-w-7xl p-8"><Skeleton className="h-96 w-full" /></div>}>
      <ProjectsInner />
    </React.Suspense>
  );
}
