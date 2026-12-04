'use client';

import * as React from 'react';
import Link from 'next/link';
import { Lock, ShieldCheck } from 'lucide-react';
import { Card, CardContent, buttonVariants } from '@aod/ui';
import { useMarketplaceStore } from '@/lib/store';

export function ProtectedDirectoryGate({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  const { user } = useMarketplaceStore();

  return (
    <main className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
      <Card className="border-[#E5E5E5]">
        <CardContent className="p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FEF2F2] text-[#DC2626]">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#DC2626]">
              Clean Core Privacy Protection
            </p>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#101010]">{title}</h1>
            <p className="text-sm text-[#525252]">{description}</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {user ? (
              <Link href="/workspace/directory" className={buttonVariants({ size: 'md', variant: 'primary' })}>
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Open Authenticated Partner Directory
              </Link>
            ) : (
              <>
                <Link href="/auth/login" className={buttonVariants({ size: 'md', variant: 'primary' })}>
                  Sign In to View Directory
                </Link>
                <Link href="/auth/register" className={buttonVariants({ size: 'md', variant: 'outline' })}>
                  Register as an Agent
                </Link>
              </>
            )}
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
