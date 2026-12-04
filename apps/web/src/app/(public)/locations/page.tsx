'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { MapPin } from 'lucide-react';
import { formatCurrencyAmount } from '@aod/design-system';
import { Card, CardContent, Skeleton } from '@aod/ui';
import { apiClient } from '@/lib/store';

export default function LocationsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['popular-locations'],
    queryFn: async () =>
      (
        await apiClient.get<{
          cities: Array<{ id: string; slug: string; name: string; guideSummary?: string | null; state: { name: string } }>;
          localities: Array<{ id: string; slug: string; name: string; avgPriceSqFt?: string | number | null; guideContent?: string | null; city: { name: string } }>;
        }>('/locations/popular')
      ).data,
  });

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-10">
      <div className="border-b border-[#E5E5E5] pb-5">
        <h1 className="text-3xl font-extrabold text-[#101010]">Explore Cities & Locality Guides</h1>
        <p className="mt-1 text-sm text-[#525252]">Micro-market context, indicative price per sq.ft benchmarks, and live inventory.</p>
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <section className="space-y-4">
            <h2 className="text-xl font-bold">Major Cities</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              {(data?.cities || []).map((c) => (
                <Link key={c.id} href={`/locations/${c.slug}`}>
                  <Card className="h-full hover:border-[#101010]">
                    <CardContent className="p-5">
                      <h3 className="font-bold text-[#101010]">{c.name}</h3>
                      <p className="text-xs text-[#525252]">{c.state.name}</p>
                      <p className="mt-2 text-xs text-[#525252] line-clamp-3">{c.guideSummary}</p>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-bold">Key Localities</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {(data?.localities || []).map((l) => (
                <Link key={l.id} href={`/locations/${l.slug}`}>
                  <Card className="h-full hover:border-[#991B1B]">
                    <CardContent className="p-5">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 font-bold text-[#101010]">
                          <MapPin className="h-4 w-4 text-[#DC2626]" />
                          {l.name}
                        </span>
                        <span className="text-xs font-bold text-[#991B1B] tabular-nums">
                          {l.avgPriceSqFt ? `${formatCurrencyAmount(Number(l.avgPriceSqFt), 'INR')}/sq.ft` : ''}
                        </span>
                      </div>
                      <p className="text-xs text-[#525252] mt-1">{l.city.name}</p>
                      <p className="mt-2 text-xs text-[#525252] line-clamp-2">{l.guideContent}</p>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
