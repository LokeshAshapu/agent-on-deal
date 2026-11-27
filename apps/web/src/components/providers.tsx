'use client';

import * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { apiClient, useMarketplaceStore } from '@/lib/store';
import type { AuthUserSession } from '@aod/types';

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  const setSession = useMarketplaceStore((s) => s.setSession);

  React.useEffect(() => {
    let active = true;
    // Restore session silently via HttpOnly refresh cookie if user is logged in
    fetch(`${(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1').replace(/\/$/, '')}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    })
      .then(async (r) => {
        if (!r.ok || !active) return;
        const json = (await r.json()) as { success: boolean; data?: { accessToken: string; user: AuthUserSession } };
        if (json.success && json.data) {
          setSession(json.data.accessToken, json.data.user);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [setSession]);

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

export { apiClient };
