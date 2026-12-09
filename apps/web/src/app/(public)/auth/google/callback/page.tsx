'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BrandLogo, Button } from '@aod/ui';
import type { AuthUserSession } from '@aod/types';
import { apiClient, useMarketplaceStore } from '@/lib/store';
import { getPostSignInDestination } from '@/lib/auth-routing';
import { saveSessionHandoff } from '@/lib/session-handoff';

export default function GoogleCallbackPage() {
  const router = useRouter();
  const setSession = useMarketplaceStore((s) => s.setSession);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;

    async function completeGoogleSignIn() {
      try {
        const refreshRes = await apiClient.post<{
          accessToken: string;
          user: AuthUserSession;
        }>('/auth/refresh');

        if (!active) return;

        setSession(refreshRes.data.accessToken, refreshRes.data.user);
        saveSessionHandoff(refreshRes.data.accessToken, refreshRes.data.user);
        const target = getPostSignInDestination(refreshRes.data.user);
        if (target.fullReload) {
          window.location.href = target.path;
        } else {
          router.replace(target.path);
        }
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to complete Google sign-in. Please try again.',
        );
      }
    }

    completeGoogleSignIn();
    return () => {
      active = false;
    };
  }, [router, setSession]);

  return (
    <main className="min-h-[calc(100vh-5rem)] bg-[#FAFAFA] flex items-center justify-center px-5 py-12">
      <div className="w-full max-w-md rounded-2xl border border-[#E5E5E5] bg-white p-8 text-center shadow-sm space-y-5">
        <div className="flex justify-center">
          <BrandLogo variant="light" compact />
        </div>

        {!error ? (
          <div className="space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#DC2626]">
              Google Sign-In
            </p>
            <h1 className="text-xl font-bold tracking-tight text-[#101010]">
              Completing your secure sign-in…
            </h1>
            <p className="text-xs text-[#525252]">
              Verifying your agent session and preparing your workspace.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div
              role="alert"
              className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs font-medium text-[#991B1B]"
            >
              {error}
            </div>
            <Link href="/auth/login" className="block">
              <Button variant="primary" className="w-full">
                Back to Sign In
              </Button>
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
