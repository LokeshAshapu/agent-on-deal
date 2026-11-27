'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Star, UserCheck } from 'lucide-react';
import { Badge, Card, CardContent, EmptyState, Skeleton } from '@aod/ui';
import { apiClient } from '@/lib/store';

interface AgentDirectoryItem {
  id: string;
  fullName: string;
  slug: string;
  profile?: {
    experienceYears?: number | null;
    specialisations: string[];
    languages: string[];
    verificationStatus: string;
    ratingAvg: number;
    reviewCount: number;
    city?: { name: string } | null;
  } | null;
  _count: { ownedListings: number };
}

export default function AgentsDirectoryPage() {
  const { data: agents, isLoading } = useQuery({
    queryKey: ['public-agents'],
    queryFn: async () => (await apiClient.get<AgentDirectoryItem[]>('/agents')).data,
  });

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
      <div className="border-b border-[#E5E5E5] pb-5">
        <h1 className="text-3xl font-extrabold tracking-tight text-[#101010]">Real Estate Agents & Consultants</h1>
        <p className="mt-1 text-sm text-[#525252]">Connect with verified independent consultants and agency advisors.</p>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : !agents || agents.length === 0 ? (
        <EmptyState title="No agents listed yet" description="Registered agents will appear here once active." />
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {agents.map((a) => (
            <Link key={a.id} href={`/agents/${a.slug}`}>
              <Card className="h-full hover:border-[#101010] transition-colors">
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#181818] text-white font-bold">
                        {a.fullName.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <h2 className="text-base font-bold text-[#101010]">{a.fullName}</h2>
                        <p className="text-xs text-[#525252]">
                          {a.profile?.city?.name || 'Multi-City'} • {a.profile?.experienceYears ?? 0} yrs exp
                        </p>
                      </div>
                    </div>
                    {a.profile?.verificationStatus === 'VERIFIED' && (
                      <Badge tone="success">
                        <CheckCircle2 className="h-3 w-3" /> Verified
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(a.profile?.specialisations || []).slice(0, 3).map((sp) => (
                      <Badge key={sp} tone="neutral">
                        {sp}
                      </Badge>
                    ))}
                  </div>
                  <div className="flex items-center justify-between border-t border-[#E5E5E5] pt-3 text-xs text-[#525252]">
                    <span className="inline-flex items-center gap-1 font-semibold text-[#101010]">
                      <Star className="h-3.5 w-3.5 text-[#F59E0B] fill-[#F59E0B]" />
                      {a.profile?.ratingAvg?.toFixed(1) || 'New'} ({a.profile?.reviewCount || 0})
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <UserCheck className="h-3.5 w-3.5 text-[#991B1B]" />
                      {a._count.ownedListings} active listings
                    </span>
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
