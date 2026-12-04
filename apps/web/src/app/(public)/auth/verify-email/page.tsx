'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, MailCheck } from 'lucide-react';
import type { AuthUserSession } from '@aod/types';
import {
  BrandLogo,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  SegmentedTabs,
  Skeleton,
} from '@aod/ui';
import { EmailOtpForm } from '@/components/email-otp-form';
import { apiClient, useMarketplaceStore } from '@/lib/store';

function VerifyEmailInner() {
  const params = useSearchParams();
  const initialToken = params.get('token') || '';
  const { user, accessToken, setSession } = useMarketplaceStore();
  const [method, setMethod] = React.useState<'otp' | 'token'>(initialToken ? 'token' : 'otp');
  const [token, setToken] = React.useState(initialToken);
  const [state, setState] = React.useState<{ ok?: string; err?: string; loading?: boolean }>({});
  const autoTriedRef = React.useRef(false);

  const syncVerifiedSession = React.useCallback(async () => {
    if (!accessToken) return;
    try {
      const me = await apiClient.get<AuthUserSession>('/auth/me');
      setSession(accessToken, me.data);
    } catch {
      // Ignore silent sync error when unauthenticated
    }
  }, [accessToken, setSession]);

  const verifyToken = React.useCallback(async (tok: string) => {
    if (!tok.trim()) return;
    setState({ loading: true });
    try {
      await apiClient.post('/auth/verify-email', { token: tok.trim() });
      await syncVerifiedSession();
      setState({ ok: 'Email verified successfully! Your account is now confirmed.' });
    } catch (err) {
      setState({ err: err instanceof Error ? err.message : 'Unable to verify token' });
    }
  }, [syncVerifiedSession]);

  React.useEffect(() => {
    if (initialToken && !autoTriedRef.current) {
      autoTriedRef.current = true;
      void verifyToken(initialToken);
    }
  }, [initialToken, verifyToken]);

  return (
    <main className="mx-auto flex min-h-[70vh] max-w-md items-center px-4 py-12">
      <Card className="w-full">
        <CardHeader className="space-y-2">
          <BrandLogo subtitle="Email Address Verification" />
          <CardTitle className="flex items-center gap-2 pt-2 text-xl">
            <MailCheck className="h-5 w-5 text-[#DC2626]" />
            Verify Your Email
          </CardTitle>
          <CardDescription>
            Verify with a 6-digit Email OTP sent via Nodemailer or paste the verification token from your email.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <SegmentedTabs
            size="sm"
            tone="dark"
            value={method}
            onChange={(val) => setMethod(val as 'otp' | 'token')}
            items={[
              { id: 'otp', label: '6-Digit Email OTP' },
              { id: 'token', label: 'Verification Token' },
            ]}
          />

          {method === 'otp' ? (
            <EmailOtpForm
              purpose="EMAIL_VERIFICATION"
              defaultEmail={user?.email || ''}
              onVerified={() => void syncVerifiedSession()}
            />
          ) : (
            <>
              {state.ok && (
                <div className="flex items-start gap-2 rounded-md border border-[#BBF7D0] bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{state.ok}</span>
                </div>
              )}
              {state.err && (
                <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">
                  {state.err}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void verifyToken(token);
                }}
                className="space-y-3"
              >
                <div>
                  <Label htmlFor="verify-token">Verification Token</Label>
                  <Input
                    id="verify-token"
                    required
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="Paste hex token from email..."
                  />
                </div>
                <Button type="submit" variant="primary" className="w-full" loading={state.loading}>
                  Confirm Verification Token
                </Button>
              </form>
            </>
          )}

          <div className="flex justify-between text-xs font-bold">
            <Link href="/dashboard" className="text-[#101010] hover:underline">Go to Dashboard</Link>
            <Link href="/auth/login" className="text-[#991B1B] hover:underline">Sign In</Link>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}

export default function VerifyEmailPage() {
  return (
    <React.Suspense fallback={<div className="mx-auto max-w-md p-10"><Skeleton className="h-64 w-full" /></div>}>
      <VerifyEmailInner />
    </React.Suspense>
  );
}
