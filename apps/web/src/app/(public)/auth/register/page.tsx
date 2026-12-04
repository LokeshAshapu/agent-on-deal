'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { BrandLogo, Button, Input, Label, Select } from '@aod/ui';
import { GoogleAuthButton } from '@/components/google-auth-button';
import { TagPillInput } from '@/components/tag-pill-input';
import { apiClient, useMarketplaceStore } from '@/lib/store';

interface HierarchyCityOption {
  id: string;
  name: string;
  stateName: string;
}

interface HierarchyPayload {
  countries: Array<{
    states: Array<{
      name: string;
      cities: Array<{ id: string; name: string }>;
    }>;
  }>;
}

function parseCommaList(raw: string): string[] {
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

const INDIAN_STATES_AND_UTS: Array<{ code: string; name: string }> = [
  { code: 'AN', name: 'Andaman & Nicobar Islands' },
  { code: 'AP', name: 'Andhra Pradesh' },
  { code: 'AR', name: 'Arunachal Pradesh' },
  { code: 'AS', name: 'Assam' },
  { code: 'BR', name: 'Bihar' },
  { code: 'CH', name: 'Chandigarh' },
  { code: 'CG', name: 'Chhattisgarh' },
  { code: 'DN', name: 'Dadra & Nagar Haveli and Daman & Diu' },
  { code: 'DL', name: 'Delhi (NCT)' },
  { code: 'GA', name: 'Goa' },
  { code: 'GJ', name: 'Gujarat' },
  { code: 'HR', name: 'Haryana' },
  { code: 'HP', name: 'Himachal Pradesh' },
  { code: 'JK', name: 'Jammu & Kashmir' },
  { code: 'JH', name: 'Jharkhand' },
  { code: 'KA', name: 'Karnataka' },
  { code: 'KL', name: 'Kerala' },
  { code: 'LA', name: 'Ladakh' },
  { code: 'LD', name: 'Lakshadweep' },
  { code: 'MP', name: 'Madhya Pradesh' },
  { code: 'MH', name: 'Maharashtra' },
  { code: 'MN', name: 'Manipur' },
  { code: 'ML', name: 'Meghalaya' },
  { code: 'MZ', name: 'Mizoram' },
  { code: 'NL', name: 'Nagaland' },
  { code: 'OD', name: 'Odisha' },
  { code: 'PY', name: 'Puducherry' },
  { code: 'PB', name: 'Punjab' },
  { code: 'RJ', name: 'Rajasthan' },
  { code: 'SK', name: 'Sikkim' },
  { code: 'TN', name: 'Tamil Nadu' },
  { code: 'TS', name: 'Telangana' },
  { code: 'TR', name: 'Tripura' },
  { code: 'UP', name: 'Uttar Pradesh' },
  { code: 'UK', name: 'Uttarakhand' },
  { code: 'WB', name: 'West Bengal' },
];

export default function RegisterPage() {
  const { setSession } = useMarketplaceStore();
  const [fullName, setFullName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [primaryCityId, setPrimaryCityId] = React.useState('');
  const [experienceYears, setExperienceYears] = React.useState(2);
  const [reraRegistrationNumber, setReraRegistrationNumber] = React.useState('');
  const [reraStateCode, setReraStateCode] = React.useState('KA');
  const [specialisations, setSpecialisations] = React.useState<string[]>([
    'Residential Resale',
    'Luxury Apartments',
  ]);
  const [languagesText, setLanguagesText] = React.useState('English, Hindi');
  const [err, setErr] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const citiesQuery = useQuery({
    queryKey: ['public-locations-hierarchy-cities'],
    queryFn: async () => {
      const res = await apiClient.get<HierarchyPayload>('/locations/hierarchy');
      const options: HierarchyCityOption[] = [];
      for (const country of res.data.countries ?? []) {
        for (const state of country.states ?? []) {
          for (const city of state.cities ?? []) {
            options.push({ id: city.id, name: city.name, stateName: state.name });
          }
        }
      }
      return options;
    },
    staleTime: 5 * 60 * 1000,
    retry: 3,
    retryDelay: 500,
  });

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);

    if (fullName.trim().length < 2) {
      setErr('Full name must be at least 2 characters.');
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setErr('Password must be at least 8 characters and include both a letter and a number.');
      return;
    }
    if (reraRegistrationNumber.trim() && reraRegistrationNumber.trim().length < 3) {
      setErr('RERA Registration Number must be at least 3 characters.');
      return;
    }

    setLoading(true);
    try {
      const trimmedPhone = phone.trim();
      const languages = parseCommaList(languagesText);

      const res = await apiClient.core.agents.register({
        fullName: fullName.trim(),
        email: email.trim(),
        ...(trimmedPhone.length >= 8 ? { phone: trimmedPhone } : {}),
        password,
        ...(primaryCityId ? { primaryCityId } : {}),
        experienceYears: Number.isFinite(experienceYears) ? Math.max(0, Math.min(60, experienceYears)) : 0,
        ...(reraRegistrationNumber.trim()
          ? {
              reraRegistrationNumber: reraRegistrationNumber.trim(),
              reraStateCode: (reraStateCode.trim() || 'KA').toUpperCase(),
            }
          : {}),
        ...(specialisations.length > 0 ? { specialisations } : {}),
        ...(languages.length > 0 ? { languages } : {}),
      });

      setSession(res.data.accessToken, res.data.user);
      window.location.href = '/workspace/profile';
    } catch (error) {
      const apiErr = error as { message?: string; details?: { fieldErrors?: Record<string, string[]> } };
      const fieldErrors = apiErr?.details?.fieldErrors;
      if (fieldErrors && typeof fieldErrors === 'object') {
        const firstMsg = Object.entries(fieldErrors)
          .flatMap(([field, msgs]) => (Array.isArray(msgs) ? msgs.map((m) => `${field}: ${m}`) : []))
          .slice(0, 2)
          .join(' · ');
        if (firstMsg) {
          setErr(firstMsg);
          setLoading(false);
          return;
        }
      }
      setErr(error instanceof Error ? error.message : 'Registration failed');
      setLoading(false);
    }
  };

  return (
    <main className="min-h-[calc(100vh-5rem)] bg-white grid grid-cols-1 lg:grid-cols-12">
      {/* Reference Split-Screen Left Architectural Photo Card */}
      <div className="hidden lg:flex lg:col-span-5 p-6">
        <div className="relative flex w-full min-h-[620px] flex-col justify-between overflow-hidden rounded-2xl bg-[#111111] p-8 text-white">
          <img
            src="/images/hero-villa.png"
            alt="Architectural residence representing AOD B2B agent network"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/30" />
          <div className="relative z-10 flex items-center justify-between gap-3">
            <BrandLogo variant="dark" compact />
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/90">
              Unified Agent Network
            </span>
          </div>
          <div className="relative z-10 max-w-md space-y-3">
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight">
              Your next partnership starts here.
            </h2>
            <p className="text-xs sm:text-sm leading-relaxed text-white/85">
              One verified agent identity empowers you to upload Sell Inventory mandates and submit Buyer Requirements
              across city markets.
            </p>
            <p className="pt-2 text-[11px] text-white/75">
              Direct contacts &amp; confidential property details remain protected until authorized.
            </p>
          </div>
        </div>
      </div>

      {/* Reference Split-Screen Right Unified Agent Registration Form */}
      <div className="flex items-center justify-center px-5 py-10 sm:px-8 lg:col-span-7">
        <div className="w-full max-w-xl space-y-5">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#DC2626]">
              Unified B2B Agent-to-Agent Network
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#101010]">
              Create Your Clean Core Agent Account
            </h1>
            <p className="mt-1 text-xs text-[#525252]">
              One unified Individual Agent account lets you handle both Seller Inventory mandates and Buyer
              Requirements with partner agents—no duplicate accounts required.
            </p>
          </div>

          {!mounted ? (
            <div className="space-y-4 py-4" aria-hidden="true">
              <div className="h-10 w-full rounded-xl bg-[#F3F4F6] animate-pulse" />
              <div className="h-10 w-full rounded-xl bg-[#F3F4F6] animate-pulse" />
              <div className="h-48 w-full rounded-2xl bg-[#F8F8F8] animate-pulse" />
            </div>
          ) : (
            <>
              <GoogleAuthButton label="Continue with Google" />

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-[#E5E5E5]" />
                <span className="mx-3 text-[11px] font-medium text-[#525252]">or register with work email</span>
                <div className="flex-grow border-t border-[#E5E5E5]" />
              </div>

              <form onSubmit={onSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor="reg-name">Full Name</Label>
                <Input
                  id="reg-name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Vikram Desai"
                />
              </div>
              <div>
                <Label htmlFor="reg-email">Work Email</Label>
                <Input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="vikram@agency.in"
                />
              </div>
              <div>
                <Label htmlFor="reg-phone">Mobile Phone (private)</Label>
                <Input
                  id="reg-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+919845001122"
                />
                <p className="mt-1 text-[11px] text-[#525252]">Kept confidential until match acceptance.</p>
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="reg-pass">Password</Label>
                <Input
                  id="reg-pass"
                  type="password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters (letter + number)"
                />
                <p className="mt-1 text-[11px] text-[#525252]">Use at least 8 characters with 1 letter and 1 number (e.g. Password123!).</p>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E5E5E5] bg-[#F8F8F8] p-4 sm:p-5 space-y-3.5">
              <p className="text-[10px] font-bold uppercase tracking-widest text-[#525252]">
                Practice &amp; Primary Market
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <Label>Account Type</Label>
                  <div className="flex h-10 items-center rounded-xl border border-[#E5E5E5] bg-white px-3 text-xs font-semibold text-[#101010]">
                    Individual Agent
                  </div>
                </div>

                <div>
                  <Label htmlFor="reg-exp">Years of Experience</Label>
                  <Input
                    id="reg-exp"
                    type="number"
                    min={0}
                    max={60}
                    value={experienceYears}
                    onChange={(e) => setExperienceYears(Number(e.target.value) || 0)}
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="reg-city">Primary Operating City</Label>
                <Select
                  id="reg-city"
                  value={primaryCityId}
                  onChange={(e) => setPrimaryCityId(e.target.value)}
                >
                  <option value="">Select primary city (optional now)</option>
                  {(citiesQuery.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.stateName})
                    </option>
                  ))}
                </Select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <Label htmlFor="reg-rera">RERA Registration No. (Optional)</Label>
                  <Input
                    id="reg-rera"
                    value={reraRegistrationNumber}
                    onChange={(e) => setReraRegistrationNumber(e.target.value)}
                    placeholder="PRM/KA/RERA/1251/446/AG/..."
                  />
                </div>
                <div>
                  <Label htmlFor="reg-rera-state">RERA State / UT</Label>
                  <Select
                    id="reg-rera-state"
                    value={reraStateCode}
                    onChange={(e) => setReraStateCode(e.target.value)}
                  >
                    {INDIAN_STATES_AND_UTS.map((st) => (
                      <option key={st.code} value={st.code}>
                        {st.name} ({st.code})
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="space-y-3.5">
                <div>
                  <Label htmlFor="reg-specs">Specialisations</Label>
                  <TagPillInput
                    id="reg-specs"
                    values={specialisations}
                    onChange={setSpecialisations}
                    placeholder="Type a specialisation and press Enter…"
                    suggestions={[
                      'Residential Resale',
                      'Luxury Apartments',
                      'Commercial Leasing',
                      'Plots & Land',
                      'New Projects',
                      'Villas & Bungalows',
                    ]}
                  />
                </div>
                <div>
                  <Label htmlFor="reg-langs">Languages (comma-separated)</Label>
                  <Input
                    id="reg-langs"
                    value={languagesText}
                    onChange={(e) => setLanguagesText(e.target.value)}
                    placeholder="English, Hindi"
                  />
                </div>
              </div>
            </div>

            {err ? (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs font-medium text-[#991B1B]" role="alert">
                {err}
              </div>
            ) : null}

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? 'Provisioning unified agent workspace...' : 'Complete Unified Agent Registration'}
            </Button>
          </form>
            </>
          )}

          <p className="text-center text-xs text-[#525252]">
            Already registered?{' '}
            <Link href="/auth/login" className="font-semibold text-[#DC2626] hover:underline">
              Sign in here
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
