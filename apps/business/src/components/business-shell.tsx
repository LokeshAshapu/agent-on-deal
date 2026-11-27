'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  Award,
  Building,
  Building2,
  ClipboardCheck,
  CreditCard,
  FileSearch,
  GitCompare,
  GraduationCap,
  Handshake,
  Home,
  Inbox,
  KeyRound,
  LayoutDashboard,
  LogOut,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { SystemRole, type AuthUserSession } from '@aod/types';
import { createRealtimeSocket } from '@aod/api-client';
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
  Select,
  WorkspaceSidebarShell,
  buttonVariants,
  type NavItem,
} from '@aod/ui';
import { businessApi, useBusinessStore } from '@/lib/store';

const B2B_ALLOWED_ROLES: SystemRole[] = [
  SystemRole.INDEPENDENT_AGENT,
  SystemRole.AGENCY_OWNER,
  SystemRole.AGENCY_MANAGER,
  SystemRole.AGENCY_AGENT,
  SystemRole.DEVELOPER,
  SystemRole.DEVELOPER_SALES_REP,
  SystemRole.PROPERTY_MANAGER_ORG,
  SystemRole.PROPERTY_MANAGER_STAFF,
  SystemRole.SUPER_ADMIN,
];

function BusinessAuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, accessToken, activeOrganisationId, setSession, setActiveOrganisationId } = useBusinessStore();
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [totpCode, setTotpCode] = React.useState('');
  const [requiresTwoFactor, setRequiresTwoFactor] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [liveToast, setLiveToast] = React.useState<string | null>(null);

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

  React.useEffect(() => {
    if (!accessToken) return;
    const socket = createRealtimeSocket(accessToken);
    socket.on('lead.created', (lead: { customerName?: string }) => {
      setLiveToast(`New lead received: ${lead.customerName || 'Prospective buyer'}`);
    });
    socket.on('lead.assigned', () => {
      setLiveToast('A lead has been assigned to you.');
    });
    socket.on('agent.track_updated', () => {
      setLiveToast('Agent onboarding & ranking qualification updated.');
    });
    socket.on('rera.verified', (p: { reraVerificationStatus?: string }) => {
      setLiveToast(`RERA verification status updated: ${p?.reraVerificationStatus || 'Reviewed'}`);
    });
    socket.on('intake.verified', () => {
      setLiveToast('Property Enquiry or Buyer Requirement verification status updated.');
    });
    socket.on('match.created', () => {
      setLiveToast('New Agent-to-Agent match discovered! Open Agent Matches to review.');
    });
    socket.on('collaboration.requested', () => {
      setLiveToast('Counterparty agent requested collaboration on a match.');
    });
    socket.on('collaboration.accepted', () => {
      setLiveToast('Collaboration accepted! Deal Room is now open.');
    });
    socket.on('deal.message', () => {
      setLiveToast('New Deal Room message received.');
    });
    socket.on('deal.stage_updated', () => {
      setLiveToast('Deal Room milestone or agreement updated.');
    });
    return () => {
      socket.disconnect();
    };
  }, [accessToken]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const payload: { email: string; password: string; totpCode?: string } = { email, password };
      if (totpCode.trim()) payload.totpCode = totpCode.trim();
      const res = await businessApi.post<{ accessToken: string; user: AuthUserSession }>('/auth/login', payload);
      const isB2B = res.data.user.roles.some((r) => B2B_ALLOWED_ROLES.includes(r as SystemRole));
      if (!isB2B) {
        await businessApi.post('/auth/logout').catch(() => undefined);
        setError('This portal is restricted to verified Agent and B2B accounts.');
        return;
      }
      setRequiresTwoFactor(false);
      setTotpCode('');
      setSession(res.data.accessToken, res.data.user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed';
      if (/verification code|two-factor|totp/i.test(msg)) {
        setRequiresTwoFactor(true);
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  if (!user || !user.roles.some((r) => B2B_ALLOWED_ROLES.includes(r as SystemRole))) {
    return (
      <div className="min-h-screen bg-[#181818] flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <BrandLogo subtitle="Agent-to-Agent B2B Workspace" />
            <CardTitle className="pt-3 text-xl">Agent Portal Sign In</CardTitle>
            <CardDescription>
              Sign in with your Agent, Mentor, or Brokerage credentials to manage enquiries, requirements, and deals.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleLogin} className="space-y-3">
              <div>
                <Label htmlFor="biz-email">Work Email</Label>
                <Input id="biz-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="biz-pass">Password</Label>
                <Input id="biz-pass" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              {requiresTwoFactor && (
                <div>
                  <Label htmlFor="biz-totp">6-Digit 2FA Authenticator Code</Label>
                  <Input
                    id="biz-totp"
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
                Access Agent Portal
              </Button>
            </form>
            <div className="border-t border-[#E5E5E5] pt-3 text-xs text-[#525252]">
              Need an agency or developer account?{' '}
              <a href={`${process.env.NEXT_PUBLIC_WEB_URL || 'http://localhost:3000'}/auth/register`} className="font-bold text-[#991B1B]">
                Register on Marketplace
              </a>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const navItems: NavItem[] = [
    { id: 'overview', label: 'Overview', href: '/', icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'onboarding', label: 'Onboarding & Training', href: '/onboarding', icon: <GraduationCap className="h-4 w-4" /> },
    { id: 'mentorship', label: 'Mentorship & Rank', href: '/mentorship', icon: <Award className="h-4 w-4" /> },
    { id: 'enquiries', label: 'Property Enquiries', href: '/enquiries', icon: <ClipboardCheck className="h-4 w-4" /> },
    { id: 'requirements', label: 'Buyer Requirements', href: '/requirements', icon: <FileSearch className="h-4 w-4" /> },
    { id: 'matches', label: 'Agent Matches', href: '/matches', icon: <GitCompare className="h-4 w-4" /> },
    { id: 'deals', label: 'Deal Rooms', href: '/deals', icon: <Handshake className="h-4 w-4" /> },
    { id: 'disputes', label: 'Agent Disputes', href: '/disputes', icon: <ShieldAlert className="h-4 w-4" /> },
    { id: 'listings', label: 'Inventory & Listings', href: '/listings', icon: <Building className="h-4 w-4" /> },
    { id: 'crm', label: 'CRM & Lead Pipeline', href: '/crm', icon: <Inbox className="h-4 w-4" /> },
    { id: 'agency', label: 'Agency & Teams', href: '/agency', icon: <Users className="h-4 w-4" /> },
    { id: 'developer', label: 'Developer Projects', href: '/developer', icon: <Building2 className="h-4 w-4" /> },
    { id: 'pm', label: 'Property Management', href: '/property-management', icon: <KeyRound className="h-4 w-4" /> },
    { id: 'billing', label: 'Plans & Billing', href: '/billing', icon: <CreditCard className="h-4 w-4" /> },
  ];

  return (
    <WorkspaceSidebarShell
      portalSubtitle="Business Workspace"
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
          {user.organisations.length > 0 && (
            <Select
              aria-label="Active organisation context"
              value={activeOrganisationId || ''}
              onChange={(e) => setActiveOrganisationId(e.target.value || null)}
              className="h-9 max-w-[220px] text-xs font-semibold"
            >
              <option value="">Personal / Independent Mode</option>
              {user.organisations.map((org) => (
                <option key={org.organisationId} value={org.organisationId}>
                  {org.name} ({org.type})
                </option>
              ))}
            </Select>
          )}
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
            <p className="text-white/60 truncate">{user.email}</p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {user.roles.slice(0, 2).map((r) => (
                <Badge key={r} tone="dark" className="border-white/20 text-[10px]">
                  {r}
                </Badge>
              ))}
            </div>
          </div>
          <Button
            size="sm"
            variant="outlineDark"
            className="w-full"
            onClick={async () => {
              await businessApi.post('/auth/logout').catch(() => undefined);
              setSession(null, null);
            }}
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </Button>
        </div>
      }
    >
      {liveToast && (
        <div className="mb-4 flex items-center justify-between rounded-lg border border-[#BBF7D0] bg-[#DCFCE7] px-4 py-2.5 text-xs font-semibold text-[#14532D]">
          <span>{liveToast}</span>
          <button type="button" onClick={() => setLiveToast(null)} className="font-bold cursor-pointer">×</button>
        </div>
      )}
      {children}
    </WorkspaceSidebarShell>
  );
}

export function BusinessProviders({ children }: { children: React.ReactNode }) {
  const [qc] = React.useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 25_000, retry: 1 } } }));
  return (
    <QueryClientProvider client={qc}>
      <BusinessAuthGate>{children}</BusinessAuthGate>
    </QueryClientProvider>
  );
}
