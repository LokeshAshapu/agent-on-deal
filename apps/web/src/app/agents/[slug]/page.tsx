'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Mail, Phone } from 'lucide-react';
import type { PropertySummaryDto } from '@aod/types';
import { Badge, Card, CardContent, EmptyState, PropertyCard, Skeleton } from '@aod/ui';
import { apiClient } from '@/lib/store';

export default function AgentProfilePage() {
  const { slug } = useParams<{ slug: string }>();
  const { data, isLoading } = useQuery({
    queryKey: ['agent-profile', slug],
    queryFn: async () =>
      (
        await apiClient.get<{
          agent: {
            fullName: string;
            email: string;
            phone?: string | null;
            profile?: { bio?: string | null; experienceYears?: number | null; verificationStatus: string; specialisations: string[]; languages: string[]; reraAgentRegistration?: string | null };
            reviewsReceived: Array<{ id: string; rating: number; title: string; body: string }>;
          };
          activeListings: PropertySummaryDto[];
        }>(`/agents/${slug}`)
      ).data,
  });

  if (isLoading) return <div className="mx-auto max-w-7xl p-8"><Skeleton className="h-64 w-full" /></div>;
  if (!data) return <div className="mx-auto max-w-4xl p-12"><EmptyState title="Agent not found" description="Check the profile URL." /></div>;

  const { agent, activeListings } = data;
  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      <Card>
        <CardContent className="p-6 sm:p-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-extrabold text-[#101010]">{agent.fullName}</h1>
              {agent.profile?.verificationStatus === 'VERIFIED' && (
                <Badge tone="success"><CheckCircle2 className="h-3 w-3" /> Verified Agent</Badge>
              )}
            </div>
            <p className="mt-2 max-w-2xl text-sm text-[#525252]">{agent.profile?.bio || 'Real estate advisor on AGENT ON DEAL.'}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {(agent.profile?.specialisations || []).map((s) => (
                <Badge key={s} tone="neutral">{s}</Badge>
              ))}
            </div>
          </div>
          <div className="space-y-1.5 text-xs font-semibold text-[#101010]">
            {agent.email && <p className="flex items-center gap-1.5"><Mail className="h-3.5 w-3.5 text-[#991B1B]" /> {agent.email}</p>}
            {agent.phone && <p className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5 text-[#991B1B]" /> {agent.phone}</p>}
            {!agent.email && !agent.phone && (
              <p className="text-[#525252]">Collaborate securely via Agent Portal Deal Room</p>
            )}
            {agent.profile?.reraAgentRegistration && <p>RERA Reg: {agent.profile.reraAgentRegistration}</p>}
          </div>
        </CardContent>
      </Card>

      <section>
        <h2 className="text-xl font-extrabold mb-4">Active Listings ({activeListings.length})</h2>
        {activeListings.length === 0 ? (
          <EmptyState title="No active listings" description="This consultant currently has no published properties." />
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {activeListings.map((p) => (
              <PropertyCard
                key={p.id}
                property={p}
                renderLink={(href, children, className) => <Link href={href} className={className}>{children}</Link>}
              />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
