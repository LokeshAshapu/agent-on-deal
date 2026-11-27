'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type LoginInput } from '@aod/validation';
import { SystemRole, type AuthUserSession } from '@aod/types';
import { BrandLogo, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label, SegmentedTabs } from '@aod/ui';
import { EmailOtpForm } from '@/components/email-otp-form';
import { Msg91OtpWidgetPanel } from '@/components/msg91-otp-widget';
import { apiClient, useMarketplaceStore } from '@/lib/store';

export default function LoginPage() {
  const router = useRouter();
  const setSession = useMarketplaceStore((s) => s.setSession);
  const [authMode, setAuthMode] = React.useState<'password' | 'email_otp' | 'mobile_otp'>('password');
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [googleStatusMsg, setGoogleStatusMsg] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
  });

  const routeAfterSignIn = (user: AuthUserSession) => {
    const businessUrl = (process.env.NEXT_PUBLIC_BUSINESS_URL || 'http://localhost:3001').replace(/\/$/, '');
    const adminUrl = (process.env.NEXT_PUBLIC_ADMIN_URL || 'http://localhost:3002').replace(/\/$/, '');
    if (user.roles.some((r) => [SystemRole.SUPER_ADMIN, SystemRole.MODERATION_STAFF, SystemRole.SUPPORT_ADMIN].includes(r as SystemRole))) {
      window.location.href = adminUrl;
      return;
    }
    if (
      user.roles.some((r) =>
        [
          SystemRole.INDEPENDENT_AGENT,
          SystemRole.AGENCY_OWNER,
          SystemRole.AGENCY_MANAGER,
          SystemRole.AGENCY_AGENT,
          SystemRole.DEVELOPER,
          SystemRole.PROPERTY_MANAGER_ORG,
        ].includes(r as SystemRole),
      )
    ) {
      window.location.href = `${businessUrl}/onboarding`;
      return;
    }
    router.push('/dashboard');
  };

  const onSubmit = async (values: LoginInput) => {
    setServerError(null);
    try {
      const res = await apiClient.post<{ accessToken: string; user: AuthUserSession }>('/auth/login', values);
      setSession(res.data.accessToken, res.data.user);
      routeAfterSignIn(res.data.user);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to sign in');
    }
  };

  const handleGoogleSignIn = async () => {
    setGoogleStatusMsg(null);
    try {
      const res = await apiClient.get<{ redirectUrl: string }>('/auth/google');
      window.location.href = res.data.redirectUrl;
    } catch (err) {
      setGoogleStatusMsg(
        err instanceof Error ? err.message : 'Google Sign-In is unconfigured until OAuth keys are added.',
      );
    }
  };

  return (
    <main className="mx-auto flex min-h-[75vh] max-w-md items-center px-4 py-12">
      <Card className="w-full">
        <CardHeader className="space-y-2">
          <BrandLogo subtitle="Agent Network Sign In" />
          <CardTitle className="pt-2 text-xl">Agent Sign In</CardTitle>
          <CardDescription>Sign in to enter onboarding, training assessments, requirements, matching, and Deal Rooms.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <SegmentedTabs
            size="sm"
            tone="dark"
            value={authMode}
            onChange={(val) => setAuthMode(val as 'password' | 'email_otp' | 'mobile_otp')}
            items={[
              { id: 'password', label: 'Password' },
              { id: 'email_otp', label: 'Email OTP' },
              { id: 'mobile_otp', label: 'Mobile OTP' },
            ]}
          />

          {authMode === 'password' && (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div>
                <Label htmlFor="email">Email Address</Label>
                <Input id="email" type="email" autoComplete="email" {...register('email')} error={errors.email?.message} />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  <Link href="/auth/forgot-password" className="text-xs font-semibold text-[#991B1B] hover:underline">
                    Forgot password?
                  </Link>
                </div>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  {...register('password')}
                  error={errors.password?.message}
                />
              </div>

              {serverError && (
                <div className="rounded-md bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">{serverError}</div>
              )}

              <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
                Sign In
              </Button>
            </form>
          )}

          {authMode === 'email_otp' && (
            <EmailOtpForm
              purpose="LOGIN"
              onVerified={(res) => {
                if (res.accessToken && res.user) {
                  setSession(res.accessToken, res.user);
                  routeAfterSignIn(res.user);
                }
              }}
            />
          )}

          {authMode === 'mobile_otp' && (
            <Msg91OtpWidgetPanel
              purpose="LOGIN"
              onVerified={(res) => {
                if (res.accessToken && res.user) {
                  setSession(res.accessToken, res.user);
                  routeAfterSignIn(res.user);
                }
              }}
            />
          )}

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-[#E5E5E5]" />
            <span className="mx-3 text-[11px] font-semibold uppercase text-[#525252]">or</span>
            <div className="flex-grow border-t border-[#E5E5E5]" />
          </div>

          <Button type="button" variant="outline" className="w-full" onClick={handleGoogleSignIn}>
            Continue with Google
          </Button>
          {googleStatusMsg && (
            <p className="rounded-md bg-[#FEF3C7] p-2.5 text-xs text-[#101010]">{googleStatusMsg}</p>
          )}

          <p className="text-center text-xs text-[#525252]">
            New to AGENT ON DEAL?{' '}
            <Link href="/auth/register" className="font-bold text-[#991B1B] hover:underline">
              Create an account
            </Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
