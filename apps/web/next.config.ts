import path from 'node:path';
import type { NextConfig } from 'next';
import { loadRootEnv } from '@aod/config/load-env';

loadRootEnv({ appDir: __dirname });

const nextConfig: NextConfig = {
  output: process.env.NEXT_OUTPUT_STANDALONE === 'true' || process.platform !== 'win32' ? 'standalone' : undefined,
  outputFileTracingRoot: path.join(__dirname, '../../'),
  transpilePackages: ['@aod/ui', '@aod/design-system', '@aod/types', '@aod/validation', '@aod/api-client'],
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: '**.r2.cloudflarestorage.com' },
    ],
  },
  async rewrites() {
    const businessOrigin = (process.env.NEXT_PUBLIC_BUSINESS_ORIGIN || 'http://127.0.0.1:3001').replace(/\/$/, '');
    const adminOrigin = (process.env.NEXT_PUBLIC_ADMIN_ORIGIN || 'http://127.0.0.1:3002').replace(/\/$/, '');
    return [
      { source: '/workspace', destination: `${businessOrigin}/workspace` },
      { source: '/workspace/:path*', destination: `${businessOrigin}/workspace/:path*` },
      { source: '/admin', destination: `${adminOrigin}/admin` },
      { source: '/admin/:path*', destination: `${adminOrigin}/admin/:path*` },
    ];
  },
};

export default nextConfig;
