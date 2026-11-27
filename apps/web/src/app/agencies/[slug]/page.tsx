'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import type { PropertySummaryDto } from '@aod/types';
import { Badge, Card, CardContent, EmptyState, PropertyCard, Skeleton } from '@aod/ui';
import { apiClient } from '@/lib/store';

export default function AgencyProfilePage() {
  const { slug } = useParams<{ slug: string }>();
  const { data, isLoading } = useQuery({
    queryKey: ['agency-detail', slug],
    queryFn: async () =>
      (
        await apiClient.get<{
          agency: {
            name: string;
            description?: string | null;
            reraNumber?: string | null;
            verificationStatus: string;
            branches: Array<{ id: string; name: string; addressLine?: string | null }>;
          };
          listings: PropertySummaryDto[];
        }>(`/agencies/${slug}`)
      ).data,
  });

  if (isLoading) return <div className="mx-auto max-w-7xl p-8"><Skeleton className="h-64 w-full" /></div>;
  if (!data) return <div className="mx-auto max-w-4xl p-12"><EmptyState title="Agency not found" description="Check the URL." /></div>;

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      <Card>
        <CardContent className="p-6 sm:p-8 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-3xl font-extrabold text-[#101010]">{data.agency.name}</h1>
            {data.agency.verificationStatus === 'VERIFIED' && (
              <Badge tone="success"><CheckCircle2 className="h-3 w-3" /> Verified Brokerage</Badge>
            )}
          </div>
          <p className="text-sm text-[#525252]">{data.agency.description}</p>
          {data.agency.reraNumber && <p className="text-xs font-bold">RERA Registration: {data.agency.reraNumber}</p>}
          {data.agency.branches.length > 0 && (
            <div className="pt-2 flex flex-wrap gap-2">
              {data.agency.branches.map((b) => (
                <Badge key={b.id} tone="neutral">{b.name}</Badge>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <section>
        <h2 className="text-xl font-extrabold mb-4">Agency Inventory ({data.listings.length})</h2>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {data.listings.map((p) => (
            <PropertyCard
              key={p.id}
              property={p}
              renderLink={(href, children, className) => <Link href={href} className={className}>{children}</Link>}
            />
          ))}
        </div>
      </section>
    </main>
  );
}
