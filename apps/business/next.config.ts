import path from 'node:path';
import type { NextConfig } from 'next';
import { loadRootEnv } from '@aod/config/load-env';

loadRootEnv({ appDir: __dirname });

const nextConfig: NextConfig = {
  basePath: '/workspace',
  output: process.env.NEXT_OUTPUT_STANDALONE === 'true' || process.platform !== 'win32' ? 'standalone' : undefined,
  outputFileTracingRoot: path.join(__dirname, '../../'),
  transpilePackages: ['@aod/ui', '@aod/design-system', '@aod/types', '@aod/validation', '@aod/api-client'],
};

export default nextConfig;
