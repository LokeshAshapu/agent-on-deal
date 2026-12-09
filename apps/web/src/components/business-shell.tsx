'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MutationCache, QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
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
  MessageSquare,
  Settings,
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
  FloatingToast,
  Select,
  WorkspaceSidebarShell,
  buttonVariants,
  type FloatingToastState,
  type NavItem,
} from '@aod/ui';
import { businessApi, useBusinessStore } from '@/lib/business-store';
import { clearSessionHandoff, readSessionHandoff, saveSessionHandoff } from '@/lib/session-handoff';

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
  const queryClient = useQueryClient();
  const { user, accessToken, activeOrganisationId, setSession, setActiveOrganisationId } = useBusinessStore();
  const [authChecked, setAuthChecked] = React.useState(false);
  const [liveToast, setLiveToast] = React.useState<string | null>(null);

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

  React.useEffect(() => {
    if (!accessToken) return;
    const socket = createRealtimeSocket(accessToken, process.env.NEXT_PUBLIC_SOCKET_URL);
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
    socket.on('notification:created', (n: { title?: string }) => {
      if (n?.title) setLiveToast(n.title);
      void queryClient.invalidateQueries({ queryKey: ['core-notifications-unread-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['core-notifications-list'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
    });
    socket.on('core:match:requested', () => {
      setLiveToast('New Clean Core collaboration request received.');
      void queryClient.invalidateQueries({ queryKey: ['core-collaborations-mine'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
    });
    socket.on('core:match:responded', () => {
      setLiveToast('Collaboration match status updated.');
      void queryClient.invalidateQueries({ queryKey: ['core-collaborations-mine'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
    });
    socket.on('core:stage3:requested', () => {
      setLiveToast('Partner agent requested confidential property access.');
      void queryClient.invalidateQueries({ queryKey: ['core-collaboration-disclosure'] });
    });
    socket.on('core:stage3:decided', () => {
      setLiveToast('Confidential property access decision updated.');
      void queryClient.invalidateQueries({ queryKey: ['core-collaboration-disclosure'] });
    });
    socket.on('core:message:created', () => {
      void queryClient.invalidateQueries({ queryKey: ['core-messaging-conversations'] });
      void queryClient.invalidateQueries({ queryKey: ['core-collaboration-messages'] });
    });
    return () => {
      socket.disconnect();
    };
  }, [accessToken, queryClient]);

  if (!authChecked || !user) {
    return (
      <div className="min-h-screen bg-[#111111] flex items-center justify-center p-6 text-xs font-semibold text-white/80">
        Verifying session...
      </div>
    );
  }

  if (!user.roles.some((r) => B2B_ALLOWED_ROLES.includes(r as SystemRole))) {
    return (
      <div className="min-h-screen bg-[#111111] flex items-center justify-center p-4 sm:p-6">
        <Card className="w-full max-w-md border-[#E5E5E5] bg-white">
          <CardHeader className="space-y-2">
            <BrandLogo subtitle="Agent-to-Agent B2B Workspace" />
            <CardTitle className="pt-2 text-xl font-bold tracking-tight">Access Restricted (RBAC)</CardTitle>
            <CardDescription>
              Your account does not have Agent Workspace permissions.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Button variant="primary" onClick={() => { window.location.href = '/'; }}>
              Return Home
            </Button>
            <Button
              variant="outline"
              onClick={async () => {
                await businessApi.post('/auth/logout').catch(() => undefined);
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
    { id: 'overview', label: 'Overview', href: '/workspace', icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'profile', label: 'My Profile & Verification', href: '/workspace/profile', icon: <ClipboardCheck className="h-4 w-4" /> },
    { id: 'onboarding', label: 'Onboarding & RERA', href: '/workspace/onboarding', icon: <GraduationCap className="h-4 w-4" /> },
    { id: 'directory', label: 'Partner Directory', href: '/workspace/directory', icon: <Users className="h-4 w-4" /> },
    { id: 'inventory', label: 'Sell Inventory', href: '/workspace/inventory', icon: <Building2 className="h-4 w-4" /> },
    { id: 'requirements', label: 'Buyer Requirements', href: '/workspace/requirements', icon: <FileSearch className="h-4 w-4" /> },
    { id: 'matches', label: 'Agent Matches', href: '/workspace/matches', icon: <GitCompare className="h-4 w-4" /> },
    { id: 'messages', label: 'Messages', href: '/workspace/messages', icon: <MessageSquare className="h-4 w-4" /> },
    { id: 'notifications', label: 'Notifications', href: '/workspace/notifications', icon: <Inbox className="h-4 w-4" /> },
    { id: 'settings', label: 'Settings', href: '/workspace/settings', icon: <Settings className="h-4 w-4" /> },
  ];

  const activeNav = navItems.find(
    (item) => pathname === item.href || (!['/', '/workspace'].includes(item.href) && pathname.startsWith(item.href)),
  );

  return (
    <WorkspaceSidebarShell
      portalSubtitle="Agent Workspace"
      navItems={navItems}
      activeHref={pathname}
      sidebarSectionLabel="Workspace"
      headerBreadcrumb={
        <div className="flex items-center gap-1.5">
          <span className="text-[#525252]">Workspace</span>
          <span className="text-[#A3A3A3]">/</span>
          <span className="font-semibold text-[#101010]">
            {pathname.startsWith('/workspace/collaborations') ? 'Collaboration Disclosure' : activeNav?.label || 'Overview'}
          </span>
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
        <div className="flex items-center gap-1.5 sm:gap-2.5">
          {user.organisations.length > 0 && (
            <Select
              aria-label="Active organisation context"
              value={activeOrganisationId || ''}
              onChange={(e) => setActiveOrganisationId(e.target.value || null)}
              className="h-9 min-w-0 max-w-[130px] sm:max-w-[210px] truncate text-xs font-semibold"
            >
              <option value="">Personal / Independent Mode</option>
              {user.organisations.map((org) => (
                <option key={org.organisationId} value={org.organisationId}>
                  {org.name} ({org.type})
                </option>
              ))}
            </Select>
          )}
          <Link
            href="/workspace/notifications"
            className={buttonVariants({ size: 'sm', variant: 'outline', className: 'hidden sm:inline-flex' })}
          >
            Notifications
          </Link>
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
              clearSessionHandoff();
              setSession(null, null);
              window.location.href = '/auth/login';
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
      <BusinessAuthGate>{children}</BusinessAuthGate>
      <FloatingToast toast={toast} onDismiss={() => setToast(null)} />
    </QueryClientProvider>
  );
}
