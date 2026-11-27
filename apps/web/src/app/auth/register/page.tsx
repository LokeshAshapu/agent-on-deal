'use client';

import * as React from 'react';
import Link from 'next/link';
import { AgentOnboardingTrack, SystemRole, type AuthUserSession } from '@aod/types';
import { Badge, BrandLogo, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label, Select } from '@aod/ui';
import { apiClient, useMarketplaceStore } from '@/lib/store';

export default function RegisterPage() {
  const setSession = useMarketplaceStore((s) => s.setSession);
  const [fullName, setFullName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [phone, setPhone] = React.useState('+91');
  const [password, setPassword] = React.useState('');
  const [accountType, setAccountType] = React.useState<'INDEPENDENT_AGENT' | 'AGENCY_OWNER'>(
    SystemRole.INDEPENDENT_AGENT,
  );
  const [onboardingTrack, setOnboardingTrack] = React.useState<AgentOnboardingTrack>(
    AgentOnboardingTrack.NEW_NO_RERA,
  );
  const [yearsExperienceDeclared, setYearsExperienceDeclared] = React.useState<number>(0);
  const [reraRegistrationNumber, setReraRegistrationNumber] = React.useState('');
  const [reraStateCode, setReraStateCode] = React.useState('KA');
  const [requiresReraRegistration, setRequiresReraRegistration] = React.useState(true);
  const [organisationName, setOrganisationName] = React.useState('');
  const [err, setErr] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  const isAgencyOwner = accountType === SystemRole.AGENCY_OWNER;
  const businessUrl = process.env.NEXT_PUBLIC_BUSINESS_URL || 'http://localhost:3001';

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setLoading(true);
    try {
      const regRes = await apiClient.post<{ accessToken: string; user: AuthUserSession }>('/auth/register', {
        fullName,
        email,
        phone: phone.trim().length > 4 ? phone.trim() : '',
        password,
        initialRoles: [accountType],
        ...(isAgencyOwner && organisationName ? { organisationName, organisationType: 'AGENCY' } : {}),
      });
      setSession(regRes.data.accessToken, regRes.data.user);

      await apiClient.post('/agent-onboarding/track', {
        track: onboardingTrack,
        requiresReraRegistration,
        yearsExperienceDeclared:
          onboardingTrack === AgentOnboardingTrack.NEW_NO_RERA ? 0 : Math.max(1, yearsExperienceDeclared || 1),
        ...(onboardingTrack === AgentOnboardingTrack.EXPERIENCED_RERA && reraRegistrationNumber.trim()
          ? {
              reraRegistrationNumber: reraRegistrationNumber.trim(),
              reraStateCode: reraStateCode.trim() || 'KA',
            }
          : {}),
      });

      window.location.href = `${businessUrl.replace(/\/$/, '')}/onboarding`;
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Agent registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-[82vh] max-w-xl items-center px-4 py-12">
      <Card className="w-full">
        <CardHeader className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <BrandLogo subtitle="Agent Onboarding Gateway" />
            <Badge tone="red">Phase 1: Agent-to-Agent B2B</Badge>
          </div>
          <CardTitle className="pt-2 text-xl">Register as an AGENT ON DEAL Consultant</CardTitle>
          <CardDescription>
            Select your onboarding track below. Training modules, assessments, RERA verification, and senior mentorship are managed cleanly inside your Agent Portal.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="reg-name">Full Name</Label>
                <Input id="reg-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="reg-role">Account Practice Type</Label>
                <Select
                  id="reg-role"
                  value={accountType}
                  onChange={(e) => setAccountType(e.target.value as 'INDEPENDENT_AGENT' | 'AGENCY_OWNER')}
                >
                  <option value={SystemRole.INDEPENDENT_AGENT}>Independent Agent / Consultant</option>
                  <option value={SystemRole.AGENCY_OWNER}>Brokerage / Agency Principal</option>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="reg-email">Work Email</Label>
                <Input id="reg-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="reg-phone">Phone / WhatsApp (E.164)</Label>
                <Input id="reg-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+919876543210" />
              </div>
            </div>

            <div>
              <Label htmlFor="reg-track">Mandatory Agent Onboarding Track</Label>
              <Select
                id="reg-track"
                value={onboardingTrack}
                onChange={(e) => setOnboardingTrack(e.target.value as AgentOnboardingTrack)}
              >
                <option value={AgentOnboardingTrack.NEW_NO_RERA}>
                  Track 1 — New Agent (No Experience, Without RERA)
                </option>
                <option value={AgentOnboardingTrack.EXPERIENCED_NO_RERA}>
                  Track 2 — Experienced Agent (Without RERA Yet)
                </option>
                <option value={AgentOnboardingTrack.EXPERIENCED_RERA}>
                  Track 3 — Experienced Agent (With Valid RERA Registration)
                </option>
              </Select>
              <p className="mt-1 text-[11px] text-[#525252]">
                {onboardingTrack === AgentOnboardingTrack.EXPERIENCED_RERA
                  ? 'Upload your RERA certificate after sign-in and pass training assessments to unlock independent deals.'
                  : 'Complete training modules, pass assessments, practice under a Senior Mentor (5 assisted deals milestone), and verify required RERA registration.'}
              </p>
            </div>

            {onboardingTrack !== AgentOnboardingTrack.NEW_NO_RERA && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="reg-exp">Declared Years of Experience</Label>
                  <Input
                    id="reg-exp"
                    type="number"
                    min={1}
                    max={60}
                    value={yearsExperienceDeclared}
                    onChange={(e) => setYearsExperienceDeclared(Number(e.target.value) || 0)}
                  />
                </div>
                {onboardingTrack === AgentOnboardingTrack.EXPERIENCED_RERA && (
                  <div>
                    <Label htmlFor="reg-rera">RERA Registration Number</Label>
                    <Input
                      id="reg-rera"
                      required
                      value={reraRegistrationNumber}
                      onChange={(e) => setReraRegistrationNumber(e.target.value)}
                      placeholder="PRM/KA/RERA/1251/..."
                    />
                  </div>
                )}
              </div>
            )}

            {onboardingTrack === AgentOnboardingTrack.EXPERIENCED_RERA && (
              <div>
                <Label htmlFor="reg-rera-state">RERA State / Jurisdiction Code</Label>
                <Input
                  id="reg-rera-state"
                  value={reraStateCode}
                  onChange={(e) => setReraStateCode(e.target.value.toUpperCase())}
                  placeholder="KA, MH, DL, TN..."
                />
              </div>
            )}

            <label className="flex items-start gap-2.5 rounded-lg border border-[#E5E5E5] bg-[#F7F7F8] p-3 text-xs text-[#101010] cursor-pointer">
              <input
                type="checkbox"
                checked={requiresReraRegistration}
                onChange={(e) => setRequiresReraRegistration(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#991B1B]"
              />
              <span>
                Applicable jurisdiction requires statutory RERA registration for independent property representation (5 mentored assisted deals remain a mentorship milestone, not a legal substitute for RERA).
              </span>
            </label>

            {isAgencyOwner && (
              <div>
                <Label htmlFor="reg-org">Brokerage / Agency Name</Label>
                <Input
                  id="reg-org"
                  required
                  value={organisationName}
                  onChange={(e) => setOrganisationName(e.target.value)}
                  placeholder="e.g. Horizon Realty Advisors"
                />
              </div>
            )}

            <div>
              <Label htmlFor="reg-pass">Password (8+ chars, uppercase, lowercase &amp; digit)</Label>
              <Input
                id="reg-pass"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {err && <div className="rounded-md bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">{err}</div>}

            <Button type="submit" variant="primary" className="w-full" loading={loading}>
              Complete Agent Registration &amp; Enter Onboarding
            </Button>
          </form>

          <p className="mt-4 text-center text-xs text-[#525252]">
            Already onboarded?{' '}
            <Link href="/auth/login" className="font-bold text-[#991B1B] hover:underline">
              Agent Login
            </Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
