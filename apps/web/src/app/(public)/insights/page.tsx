'use client';

import { useQuery } from '@tanstack/react-query';
import { Badge, Card, CardContent, EmptyState, Skeleton } from '@aod/ui';
import { apiClient } from '@/lib/store';

export default function InsightsPage() {
  const { data: posts, isLoading } = useQuery({
    queryKey: ['public-insights'],
    queryFn: async () =>
      (
        await apiClient.get<
          Array<{ id: string; slug: string; title: string; excerpt: string; body: string; category: string; publishedAt?: string | null }>
        >('/cms/insights')
      ).data,
  });

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
      <div className="border-b border-[#E5E5E5] pb-5">
        <h1 className="text-3xl font-extrabold text-[#101010]">Property Guides & Market Insights</h1>
        <p className="mt-1 text-sm text-[#525252]">Due diligence checklists, RERA guidance, and neighbourhood research curated via CMS.</p>
      </div>
      {isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : !posts || posts.length === 0 ? (
        <EmptyState title="No published guides yet" description="Articles published by the editorial team appear here." />
      ) : (
        <div className="space-y-4">
          {posts.map((p) => (
            <Card key={p.id}>
              <CardContent className="p-6 space-y-2">
                <Badge tone="neutral">{p.category.replace(/_/g, ' ')}</Badge>
                <h2 className="text-xl font-bold text-[#101010]">{p.title}</h2>
                <p className="text-sm font-medium text-[#525252]">{p.excerpt}</p>
                <p className="pt-2 text-sm leading-relaxed text-[#101010]">{p.body}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </main>
  );
}
