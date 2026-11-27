import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const webBase = (process.env.NEXT_PUBLIC_WEB_URL || 'http://localhost:3000').replace(/\/$/, '');
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/search', '/properties/', '/projects/', '/agents/', '/agencies/', '/locations/', '/insights/', '/services', '/tools'],
        disallow: ['/dashboard', '/auth/'],
      },
    ],
    sitemap: `${webBase}/sitemap.xml`,
  };
}
