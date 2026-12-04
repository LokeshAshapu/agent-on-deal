'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { KeyRound } from 'lucide-react';
import { BrandLogo, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label, Skeleton } from '@aod/ui';
import { apiClient } from '@/lib/store';

function ResetPasswordInner() {
  const params = useSearchParams();
  const [token, setToken] = React.useState(params.get('token') || '');
  const [newPassword, setNewPassword] = React.useState('');
  const [state, setState] = React.useState<{ ok?: string; err?: string; loading?: boolean }>({});

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState({ loading: true });
    try {
      await apiClient.post('/auth/reset-password', { token: token.trim(), newPassword });
      setState({ ok: 'Password reset succeeded! All previous sessions were revoked. Sign in with your new password.' });
      setNewPassword('');
    } catch (err) {
      setState({ err: err instanceof Error ? err.message : 'Unable to reset password' });
    }
  };

  return (
    <main className="mx-auto flex min-h-[70vh] max-w-md items-center px-4 py-12">
      <Card className="w-full">
        <CardHeader className="space-y-2">
          <BrandLogo subtitle="Account Recovery" />
          <CardTitle className="flex items-center gap-2 pt-2 text-xl">
            <KeyRound className="h-5 w-5 text-[#DC2626]" />
            Set New Password
          </CardTitle>
          <CardDescription>
            Enter the reset token sent to your email via Nodemailer and choose a strong password (8+ chars, upper, lower, and digit).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={onSubmit} className="space-y-3">
            <div>
              <Label htmlFor="rp-token">Reset Token</Label>
              <Input id="rp-token" required value={token} onChange={(e) => setToken(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="rp-pass">New Password</Label>
              <Input
                id="rp-pass"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            {state.ok && (
              <div className="rounded-md border border-[#BBF7D0] bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">
                {state.ok}
              </div>
            )}
            {state.err && (
              <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">
                {state.err}
              </div>
            )}
            <Button type="submit" variant="primary" className="w-full" loading={state.loading}>
              Update Password
            </Button>
          </form>
          <Link href="/auth/login" className="block text-center text-xs font-bold text-[#991B1B] hover:underline">
            Return to Sign In
          </Link>
        </CardContent>
      </Card>
    </main>
  );
}

export default function ResetPasswordPage() {
  return (
    <React.Suspense fallback={<div className="mx-auto max-w-md p-10"><Skeleton className="h-64 w-full" /></div>}>
      <ResetPasswordInner />
    </React.Suspense>
  );
}
