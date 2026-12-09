'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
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
  UserCog,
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
  FloatingToast,
  WorkspaceSidebarShell,
  buttonVariants,
  type FloatingToastState,
  type NavItem,
} from '@aod/ui';
import { adminApi, useAdminStore } from '@/lib/admin-store';
import { clearSessionHandoff, readSessionHandoff, saveSessionHandoff } from '@/lib/session-handoff';

const ADMIN_ALLOWED_ROLES = [
  SystemRole.SUPER_ADMIN,
  SystemRole.SUPPORT_ADMIN,
  SystemRole.MODERATION_STAFF,
];

function AdminAuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, setSession } = useAdminStore();
  const [authChecked, setAuthChecked] = React.useState(false);

  React.useEffect(() => {
    fetch(`${(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1').replace(/\/$/, '')}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    })
      .then(async (r) => {
        if (r.ok) {
          const json = (await r.json()) as { success: boolean; data?: { accessToken: string; user: AuthUserSession } };
          if (json.success && json.data) {
            setSession(json.data.accessToken, json.data.user);
            saveSessionHandoff(json.data.accessToken, json.data.user);
            return;
          }
        }
        const handoff = readSessionHandoff();
        if (handoff) {
          setSession(handoff.accessToken, handoff.user);
        }
      })
      .catch(() => {
        const handoff = readSessionHandoff();
        if (handoff) {
          setSession(handoff.accessToken, handoff.user);
        }
      })
      .finally(() => setAuthChecked(true));
  }, [setSession]);

  React.useEffect(() => {
    if (authChecked && !user) {
      window.location.replace('/auth/login');
    }
  }, [authChecked, user]);

  if (!authChecked || !user) {
    return (
      <div className="min-h-screen bg-[#111111] flex items-center justify-center p-6 text-xs font-semibold text-white/80">
        Verifying administrator session...
      </div>
    );
  }

  if (!user.roles.some((r) => ADMIN_ALLOWED_ROLES.includes(r as SystemRole))) {
    return (
      <div className="min-h-screen bg-[#111111] flex items-center justify-center p-4 sm:p-6">
        <Card className="w-full max-w-md border-[#E5E5E5] bg-white">
          <CardHeader className="space-y-2">
            <BrandLogo subtitle="Super Admin Operations" />
            <CardTitle className="pt-2 text-xl font-bold tracking-tight">Access Restricted (RBAC)</CardTitle>
            <CardDescription>
              This portal is restricted to platform Super Admin, Moderation, and Support roles.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Button variant="primary" onClick={() => { window.location.href = '/workspace'; }}>
              Go to Agent Workspace
            </Button>
            <Button
              variant="outline"
              onClick={async () => {
                await adminApi.post('/auth/logout').catch(() => undefined);
                clearSessionHandoff();
                setSession(null, null);
                window.location.href = '/auth/login';
              }}
            >
              Switch Account
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const navItems: NavItem[] = [
    { id: 'overview', label: 'Operations Overview', href: '/admin', icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'agents', label: 'Agents & Onboarding', href: '/admin/agents', icon: <BadgeCheck className="h-4 w-4" /> },
    { id: 'enquiries-review', label: 'Property Enquiries QC', href: '/admin/enquiries-review', icon: <FileText className="h-4 w-4" /> },
    { id: 'requirements-review', label: 'Buyer Reqs QC', href: '/admin/requirements-review', icon: <Users className="h-4 w-4" /> },
    { id: 'matching', label: 'Matching Config', href: '/admin/matching', icon: <SlidersHorizontal className="h-4 w-4" /> },
    { id: 'deals', label: 'Deals & Settlements', href: '/admin/deals', icon: <Handshake className="h-4 w-4" /> },
    { id: 'support', label: 'Support & Disputes', href: '/admin/support', icon: <LifeBuoy className="h-4 w-4" /> },
    ...(user.roles.includes(SystemRole.SUPER_ADMIN)
      ? [{ id: 'users', label: 'Users & Roles', href: '/admin/users', icon: <UserCog className="h-4 w-4" /> }]
      : []),
    { id: 'security', label: 'Audit & Integrations', href: '/admin/security', icon: <ShieldCheck className="h-4 w-4" /> },
  ];

  const activeNav = navItems.find(
    (item) => pathname === item.href || (!['/', '/admin'].includes(item.href) && pathname.startsWith(item.href)),
  );

  return (
    <WorkspaceSidebarShell
      portalSubtitle="Platform Administration"
      navItems={navItems}
      activeHref={pathname}
      sidebarSectionLabel="Platform Administration"
      workspaceSwitcherCard={
        <div className="rounded-xl border border-[#262626] bg-[#1C1C1C] p-3 text-xs">
          <p className="font-semibold text-white">Restricted Workspace</p>
          <p className="mt-0.5 text-[11px] text-[#A3A3A3]">Audited Clean Core Governance</p>
        </div>
      }
      headerBreadcrumb={
        <div className="flex items-center gap-1.5">
          <span className="font-bold text-[#101010]">Platform administration</span>
          <span className="text-[#A3A3A3]">/</span>
          <span className="text-[#525252]">{activeNav?.label || 'Overview'}</span>
        </div>
      }
      renderNavLink={(item, isActive, onNavigate) => (
        <Link
          key={item.id}
          href={item.href}
          onClick={onNavigate}
          className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-medium transition-colors ${
            isActive ? 'bg-[#DC2626] text-white font-semibold' : 'text-[#D4D4D8] hover:bg-[#1C1C1C] hover:text-white'
          }`}
        >
          <span className="flex items-center gap-2.5">
            {item.icon}
            <span>{item.label}</span>
          </span>
        </Link>
      )}
      topRightActions={
        <div className="flex items-center gap-2 sm:gap-3">
          <Badge tone="red" className="hidden sm:inline-flex">Audited Admin Session</Badge>
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label="Public Site"
            onClick={() => {
              window.location.href = '/';
            }}
          >
            <Home className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Public Site</span>
          </Button>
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
              window.location.href = '/auth/login';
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
  const [toast, setToast] = React.useState<FloatingToastState | null>(null);
  const [qc] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 25_000, retry: 1 } },
        mutationCache: new MutationCache({
          onMutate: () => {
            setToast({ id: Date.now(), tone: 'progress', message: 'Saving changes...' });
          },
          onSuccess: () => {
            setToast({ id: Date.now(), tone: 'success', message: 'Changes saved successfully.' });
          },
          onError: (err) => {
            setToast({
              id: Date.now(),
              tone: 'error',
              message: err instanceof Error ? err.message : 'Unable to save changes.',
            });
          },
        }),
      }),
  );
  return (
    <QueryClientProvider client={qc}>
      <AdminAuthGate>{children}</AdminAuthGate>
      <FloatingToast toast={toast} onDismiss={() => setToast(null)} />
    </QueryClientProvider>
  );
}
