'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type LoginInput } from '@aod/validation';
import type { AuthUserSession } from '@aod/types';
import { BrandLogo, Button, Input, Label, SegmentedTabs } from '@aod/ui';
import { EmailOtpForm } from '@/components/email-otp-form';
import { GoogleAuthButton } from '@/components/google-auth-button';
import { Msg91OtpWidgetPanel } from '@/components/msg91-otp-widget';
import { getPostSignInDestination } from '@/lib/auth-routing';
import { saveSessionHandoff } from '@/lib/session-handoff';
import { apiClient, useMarketplaceStore } from '@/lib/store';

export default function LoginPage() {
  const router = useRouter();
  const setSession = useMarketplaceStore((s) => s.setSession);
  const [authMode, setAuthMode] = React.useState<'password' | 'email_otp' | 'mobile_otp'>('password');
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [googleError, setGoogleError] = React.useState<string | null>(null);
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
    const params = new URLSearchParams(window.location.search);
    const err = params.get('google_error');
    if (err) {
      setGoogleError(err);
    }
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
  });

  const routeAfterSignIn = (user: AuthUserSession) => {
    const target = getPostSignInDestination(user);
    if (target.fullReload) {
      window.location.href = target.path;
      return;
    }
    router.push(target.path);
  };

  const onSubmit = async (values: LoginInput) => {
    setServerError(null);
    try {
      const res = await apiClient.post<{ accessToken: string; user: AuthUserSession }>('/auth/login', values);
      setSession(res.data.accessToken, res.data.user);
      saveSessionHandoff(res.data.accessToken, res.data.user);
      routeAfterSignIn(res.data.user);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to sign in');
    }
  };

  return (
    <main className="min-h-[calc(100vh-5rem)] bg-white grid grid-cols-1 lg:grid-cols-12">
      {/* Reference Split-Screen Left Architectural Photo Card */}
      <div className="hidden lg:flex lg:col-span-6 p-6">
        <div className="relative flex w-full min-h-[540px] flex-col justify-between overflow-hidden rounded-2xl bg-[#111111] p-8 text-white">
          <img
            src="/images/hero-villa.jpg"
            alt="Architectural residence representing verified real-estate advisors"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/30" />
          <div className="relative z-10 flex items-center justify-between gap-3">
            <BrandLogo variant="dark" compact />
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/90">
              Agent On Deal · B2B Network
            </span>
          </div>
          <div className="relative z-10 max-w-md space-y-3">
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight">
              Welcome back to verified collaboration.
            </h2>
            <p className="text-xs sm:text-sm leading-relaxed text-white/85">
              Access your Sell Inventory mandates, Buyer Requirements, partner matches, and protected Deal
              Rooms from one workspace.
            </p>
            <p className="pt-2 text-[11px] text-white/75">
              One unified account. Dual-role flexibility. Strict progressive disclosure.
            </p>
          </div>
        </div>
      </div>

      {/* Reference Split-Screen Right Form Panel */}
      <div className="flex items-center justify-center px-5 py-10 sm:px-8 lg:col-span-6">
        <div className="w-full max-w-md space-y-5">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#DC2626]">Agent Network Access</p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#101010]">Agent Sign In</h1>
            <p className="mt-1 text-xs text-[#525252]">
              Sign in to enter Clean Core verification, inventory, requirements, matching, and partner messaging.
            </p>
          </div>

          {!mounted ? (
            <div className="space-y-4 py-2" aria-hidden="true">
              <div className="h-10 w-full rounded-xl bg-[#F3F4F6] animate-pulse" />
              <div className="h-10 w-full rounded-xl bg-[#F3F4F6] animate-pulse" />
              <div className="h-44 w-full rounded-2xl bg-[#F8F8F8] animate-pulse" />
            </div>
          ) : (
            <>
              <GoogleAuthButton label="Continue with Google" initialError={googleError} />

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-[#E5E5E5]" />
                <span className="mx-3 text-[11px] font-medium text-[#525252]">or sign in with credentials</span>
                <div className="flex-grow border-t border-[#E5E5E5]" />
              </div>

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
                      <Link href="/auth/forgot-password" className="text-xs font-semibold text-[#DC2626] hover:underline">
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
                    <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">
                      {serverError}
                    </div>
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
            </>
          )}

          <p className="text-center text-xs text-[#525252]">
            New to AGENT ON DEAL?{' '}
            <Link href="/auth/register" className="font-bold text-[#DC2626] hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
