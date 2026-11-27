'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  BadgeCheck,
  CreditCard,
  FileText,
  Handshake,
  Home,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { SystemRole, type AuthUserSession } from '@aod/types';
import {
  Badge,
  BrandLogo,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  WorkspaceSidebarShell,
  buttonVariants,
  type NavItem,
} from '@aod/ui';
import { adminApi, useAdminStore } from '@/lib/store';

const ADMIN_ALLOWED_ROLES = [
  SystemRole.SUPER_ADMIN,
  SystemRole.SUPPORT_ADMIN,
  SystemRole.MODERATION_STAFF,
];

function AdminAuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, setSession } = useAdminStore();
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [totpCode, setTotpCode] = React.useState('');
  const [requiresTwoFactor, setRequiresTwoFactor] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    fetch(`${(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1').replace(/\/$/, '')}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    })
      .then(async (r) => {
        if (!r.ok) return;
        const json = (await r.json()) as { success: boolean; data?: { accessToken: string; user: AuthUserSession } };
        if (json.success && json.data) setSession(json.data.accessToken, json.data.user);
      })
      .catch(() => undefined);
  }, [setSession]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const payload: { email: string; password: string; totpCode?: string } = { email, password };
      if (totpCode.trim()) payload.totpCode = totpCode.trim();
      const res = await adminApi.post<{ accessToken: string; user: AuthUserSession }>('/auth/login', payload);
      const isAdmin = res.data.user.roles.some((r) => ADMIN_ALLOWED_ROLES.includes(r as SystemRole));
      if (!isAdmin) {
        await adminApi.post('/auth/logout').catch(() => undefined);
        setError('This portal is restricted to platform Super Admin, Moderation, and Support roles.');
        return;
      }
      setRequiresTwoFactor(false);
      setTotpCode('');
      setSession(res.data.accessToken, res.data.user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Admin authentication failed';
      if (/verification code|two-factor|totp/i.test(msg)) {
        setRequiresTwoFactor(true);
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  if (!user || !user.roles.some((r) => ADMIN_ALLOWED_ROLES.includes(r as SystemRole))) {
    return (
      <div className="min-h-screen bg-[#101010] flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <BrandLogo subtitle="Super Admin Operations" />
            <CardTitle className="pt-3 text-xl">Platform Administration Sign In</CardTitle>
            <CardDescription>Audited control center for moderation, verification, billing, CMS, and security.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleLogin} className="space-y-3">
              <div>
                <Label htmlFor="adm-email">Administrator Email</Label>
                <Input id="adm-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="adm-pass">Password</Label>
                <Input id="adm-pass" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              {requiresTwoFactor && (
                <div>
                  <Label htmlFor="adm-totp">6-Digit 2FA Authenticator Code</Label>
                  <Input
                    id="adm-totp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    placeholder="123456"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                  />
                </div>
              )}
              {error && <div className="rounded-md bg-[#FEF2F2] p-2.5 text-xs font-semibold text-[#991B1B]">{error}</div>}
              <Button type="submit" variant="primary" className="w-full" loading={loading}>
                Enter Super Admin Portal
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  const navItems: NavItem[] = [
    { id: 'overview', label: 'Operations Overview', href: '/', icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'agents', label: 'Agents & Onboarding', href: '/agents', icon: <BadgeCheck className="h-4 w-4" /> },
    { id: 'enquiries-review', label: 'Property Enquiries QC', href: '/enquiries-review', icon: <FileText className="h-4 w-4" /> },
    { id: 'requirements-review', label: 'Buyer Reqs QC', href: '/requirements-review', icon: <Users className="h-4 w-4" /> },
    { id: 'matching', label: 'Matching Config', href: '/matching', icon: <SlidersHorizontal className="h-4 w-4" /> },
    { id: 'deals', label: 'Deals & Settlements', href: '/deals', icon: <Handshake className="h-4 w-4" /> },
    { id: 'moderation', label: 'Listing Moderation', href: '/moderation', icon: <ShieldAlert className="h-4 w-4" /> },
    { id: 'verification', label: 'Verification Queue', href: '/verification', icon: <BadgeCheck className="h-4 w-4" /> },
    { id: 'users', label: 'Users & Orgs', href: '/users', icon: <Users className="h-4 w-4" /> },
    { id: 'cms', label: 'CMS & Insights', href: '/cms', icon: <FileText className="h-4 w-4" /> },
    { id: 'billing', label: 'Plans & Revenue', href: '/billing', icon: <CreditCard className="h-4 w-4" /> },
    { id: 'support', label: 'Support & Disputes', href: '/support', icon: <LifeBuoy className="h-4 w-4" /> },
    { id: 'security', label: 'Audit & Integrations', href: '/security', icon: <ShieldCheck className="h-4 w-4" /> },
  ];

  return (
    <WorkspaceSidebarShell
      portalSubtitle="Super Admin"
      navItems={navItems}
      activeHref={pathname}
      renderNavLink={(item, isActive, onNavigate) => (
        <Link
          key={item.id}
          href={item.href}
          onClick={onNavigate}
          className={`flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
            isActive ? 'bg-[#DC2626] text-white font-semibold' : 'text-[#E5E5E5] hover:bg-[#222222] hover:text-white'
          }`}
        >
          <span className="flex items-center gap-2.5">
            {item.icon}
            <span>{item.label}</span>
          </span>
        </Link>
      )}
      topRightActions={
        <div className="flex items-center gap-3">
          <Badge tone="red">Audited Admin Session</Badge>
          <a
            href={process.env.NEXT_PUBLIC_WEB_URL || 'http://localhost:3000'}
            className={buttonVariants({ size: 'sm', variant: 'outline' })}
          >
            <Home className="h-3.5 w-3.5" /> Public Site
          </a>
        </div>
      }
      sidebarFooter={
        <div className="space-y-3 text-xs">
          <div>
            <p className="font-bold text-white">{user.fullName}</p>
            <p className="text-white/60 truncate">{user.roles.join(', ')}</p>
          </div>
          <Button
            size="sm"
            variant="outlineDark"
            className="w-full"
            onClick={async () => {
              await adminApi.post('/auth/logout').catch(() => undefined);
              setSession(null, null);
            }}
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </Button>
        </div>
      }
    >
      {children}
    </WorkspaceSidebarShell>
  );
}

export function AdminProviders({ children }: { children: React.ReactNode }) {
  const [qc] = React.useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 25_000, retry: 1 } } }));
  return (
    <QueryClientProvider client={qc}>
      <AdminAuthGate>{children}</AdminAuthGate>
    </QueryClientProvider>
  );
}
