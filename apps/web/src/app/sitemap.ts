import type { MetadataRoute } from 'next';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const webBase = (process.env.NEXT_PUBLIC_WEB_URL || 'http://localhost:3000').replace(/\/$/, '');
  const apiBase = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1').replace(/\/$/, '');

  const staticRoutes: MetadataRoute.Sitemap = [
    '',
    '/search',
    '/projects',
    '/agents',
    '/agencies',
    '/locations',
    '/insights',
    '/services',
    '/tools',
  ].map((path) => ({
    url: `${webBase}${path}`,
    changeFrequency: 'daily',
    priority: path === '' ? 1 : 0.8,
  }));

  try {
    const res = await fetch(`${apiBase}/search/properties?limit=60`, { next: { revalidate: 300 } });
    if (!res.ok) return staticRoutes;
    const json = (await res.json()) as { success: boolean; data?: Array<{ slug: string }> };
    const propertyUrls: MetadataRoute.Sitemap = (json.data || []).map((p) => ({
      url: `${webBase}/properties/${p.slug}`,
      changeFrequency: 'daily',
      priority: 0.7,
    }));
    return [...staticRoutes, ...propertyUrls];
  } catch {
    return staticRoutes;
  }
}
