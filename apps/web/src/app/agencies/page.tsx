'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Building2, CheckCircle2 } from 'lucide-react';
import { Badge, Card, CardContent, EmptyState, Skeleton } from '@aod/ui';
import { apiClient } from '@/lib/store';

export default function AgenciesDirectoryPage() {
  const { data: agencies, isLoading } = useQuery({
    queryKey: ['public-agencies'],
    queryFn: async () =>
      (
        await apiClient.get<
          Array<{
            id: string;
            slug: string;
            name: string;
            tagline?: string | null;
            reraNumber?: string | null;
            verificationStatus: string;
            city?: { name: string } | null;
            _count: { members: number; listings: number };
          }>
        >('/agencies')
      ).data,
  });

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
      <div className="border-b border-[#E5E5E5] pb-5">
        <h1 className="text-3xl font-extrabold text-[#101010]">Partner Brokerages & Agencies</h1>
        <p className="mt-1 text-sm text-[#525252]">Browse RERA-compliant real estate agencies with verified team rosters.</p>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2"><Skeleton className="h-44 w-full" /><Skeleton className="h-44 w-full" /></div>
      ) : !agencies || agencies.length === 0 ? (
        <EmptyState title="No agencies registered" description="Partner brokerages will appear here." />
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {agencies.map((ag) => (
            <Link key={ag.id} href={`/agencies/${ag.slug}`}>
              <Card className="h-full hover:border-[#101010] transition-colors">
                <CardContent className="p-6 space-y-3">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#101010] text-white">
                        <Building2 className="h-5 w-5" />
                      </div>
                      <div>
                        <h2 className="text-lg font-bold text-[#101010]">{ag.name}</h2>
                        <p className="text-xs text-[#525252]">{ag.city?.name || 'Multi-City'}</p>
                      </div>
                    </div>
                    {ag.verificationStatus === 'VERIFIED' && (
                      <Badge tone="success"><CheckCircle2 className="h-3 w-3" /> Verified</Badge>
                    )}
                  </div>
                  <p className="text-sm text-[#525252]">{ag.tagline}</p>
                  <div className="flex items-center justify-between border-t border-[#E5E5E5] pt-3 text-xs font-semibold text-[#525252]">
                    <span>{ag._count.members} team members</span>
                    <span>{ag._count.listings} properties</span>
                    {ag.reraNumber && <span>RERA: {ag.reraNumber}</span>}
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
