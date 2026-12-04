'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, EmptyState, Skeleton, buttonVariants } from '@aod/ui';
import { apiClient } from '@/lib/store';

export default function LocationGuideDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data, isLoading } = useQuery({
    queryKey: ['location-guide', slug],
    queryFn: async () =>
      (
        await apiClient.get<{
          kind: 'LOCALITY' | 'CITY';
          locality?: { id: string; name: string; guideContent?: string | null; avgPriceSqFt?: string | number | null; city: { name: string } };
          city?: { id: string; name: string; guideSummary?: string | null; localities: Array<{ id: string; slug: string; name: string }> };
          listingsCount?: number;
        }>(`/locations/guides/${slug}`)
      ).data,
  });

  if (isLoading) return <div className="mx-auto max-w-5xl p-8"><Skeleton className="h-64 w-full" /></div>;
  if (!data) return <div className="mx-auto max-w-4xl p-12"><EmptyState title="Location guide not found" description="Try another locality." /></div>;

  const title = data.kind === 'LOCALITY' ? `${data.locality!.name}, ${data.locality!.city.name}` : data.city!.name;
  const desc = data.kind === 'LOCALITY' ? data.locality!.guideContent : data.city!.guideSummary;
  const searchQuery = data.kind === 'LOCALITY' ? `localityId=${data.locality!.id}` : `cityId=${data.city!.id}`;

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
      <Card>
        <CardContent className="p-8 space-y-4">
          <h1 className="text-3xl font-extrabold text-[#101010]">{title}</h1>
          <p className="text-sm leading-relaxed text-[#525252]">{desc || 'Explore verified residential and commercial listings in this market.'}</p>
          <div className="pt-2">
            <Link href={`/search?${searchQuery}`} className={buttonVariants({ variant: 'primary' })}>
              Browse Listings in {title}
            </Link>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
