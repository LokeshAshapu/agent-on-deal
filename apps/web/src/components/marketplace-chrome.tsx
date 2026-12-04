'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Calculator,
  ChevronDown,
  Compass,
  Heart,
  LogOut,
  Menu,
  PlusCircle,
  Scale,
  UserCircle2,
  X,
} from 'lucide-react';
import { BrandLogo, Button, buttonVariants } from '@aod/ui';
import { apiClient, useMarketplaceStore } from '@/lib/store';

const NAV_LINKS = [
  { id: 'overview', href: '/', label: 'Overview' },
  { id: 'tracks', href: '/#tracks', label: 'Onboarding Tracks' },
  { id: 'workflow', href: '/#workflow', label: 'Deal Workflow' },
] as const;

type NavSectionId = (typeof NAV_LINKS)[number]['id'];

const EXPLORE_ITEMS = [
  { label: 'Financial Calculators', sub: 'EMI, stamp duty, and rental yield estimation tools', href: '/tools' },
  { label: 'Market & Compliance Insights', sub: 'RERA guides and progressive disclosure best practices', href: '/insights' },
];

export function MarketplaceHeader() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [exploreOpen, setExploreOpen] = React.useState(false);
  const [activeSection, setActiveSection] = React.useState<NavSectionId>('overview');
  const { user, setSession } = useMarketplaceStore();
  const businessUrl = '/workspace';
  const isAdminUser = Boolean(
    user?.roles?.some((r) =>
      ['SUPER_ADMIN', 'MODERATION_STAFF', 'SUPPORT_ADMIN'].includes(r),
    ),
  );

  React.useEffect(() => {
    if (pathname !== '/') return;

    const syncFromHash = () => {
      const hash = window.location.hash.replace('#', '');
      if (hash === 'tracks' || hash === 'workflow') {
        setActiveSection(hash);
      } else if (window.scrollY < 160) {
        setActiveSection('overview');
      }
    };

    const syncFromScroll = () => {
      const tracksEl = document.getElementById('tracks');
      const workflowEl = document.getElementById('workflow');
      const threshold = 180;
      if (tracksEl && tracksEl.getBoundingClientRect().top <= threshold) {
        setActiveSection('tracks');
      } else if (workflowEl && workflowEl.getBoundingClientRect().top <= threshold) {
        setActiveSection('workflow');
      } else {
        setActiveSection('overview');
      }
    };

    syncFromHash();
    syncFromScroll();
    window.addEventListener('hashchange', syncFromHash);
    window.addEventListener('scroll', syncFromScroll, { passive: true });
    return () => {
      window.removeEventListener('hashchange', syncFromHash);
      window.removeEventListener('scroll', syncFromScroll);
    };
  }, [pathname]);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExploreOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleLogout = async () => {
    await apiClient.post('/auth/logout').catch(() => undefined);
    setSession(null, null);
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[#E5E5E5]/90 bg-white/95 backdrop-blur-md shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
        <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="shrink-0" aria-label="AGENT ON DEAL Home">
            <BrandLogo />
          </Link>

          <nav aria-label="Primary agent network navigation" className="hidden lg:flex items-center gap-1.5">
            {NAV_LINKS.map((link) => {
              const active = pathname === '/' && activeSection === link.id;
              return (
                <Link
                  key={link.label}
                  href={link.href}
                  onClick={() => setActiveSection(link.id)}
                  className={`rounded-lg px-3 py-2 text-[14px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#FEF2F2] text-[#991B1B] font-semibold'
                      : 'text-[#101010] hover:bg-[#F5F5F5] hover:text-[#991B1B]'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
            <div className="relative">
              <button
                type="button"
                onClick={() => setExploreOpen((v) => !v)}
                aria-expanded={exploreOpen}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors whitespace-nowrap ${
                  exploreOpen ? 'bg-[#F5F5F5] text-[#DC2626]' : 'text-[#101010] hover:bg-[#F5F5F5] hover:text-[#DC2626]'
                }`}
              >
                <span>Explore</span>
                <ChevronDown className={`h-4 w-4 transition-transform ${exploreOpen ? 'rotate-180' : ''}`} />
              </button>

              {exploreOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setExploreOpen(false)}
                    aria-hidden="true"
                  />
                  <div
                    role="menu"
                    aria-label="Explore AGENT ON DEAL"
                    className="absolute left-0 top-full z-50 mt-3 w-[380px] rounded-xl border border-[#E5E5E5] bg-white p-3 shadow-xl"
                  >
                    <p className="px-2.5 pb-1.5 text-[10px] font-bold uppercase tracking-widest text-[#DC2626]">
                      Agent On Deal / Explore
                    </p>
                    <div className="divide-y divide-[#F5F5F5]">
                      {EXPLORE_ITEMS.map((item) => (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => setExploreOpen(false)}
                          className="flex items-center justify-between gap-3 rounded-lg px-2.5 py-2.5 hover:bg-[#FAFAFA] transition-colors"
                        >
                          <div>
                            <p className="text-sm font-semibold text-[#101010]">{item.label}</p>
                            <p className="text-xs text-[#525252]">{item.sub}</p>
                          </div>
                          <span className="shrink-0 text-xs font-semibold text-[#DC2626]">Open →</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {user ? (
              <div className="flex items-center gap-1.5">
                <a href={isAdminUser ? '/admin' : `${businessUrl}/profile`} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
                  <UserCircle2 className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />
                  <span className="hidden sm:inline">{user.fullName.split(' ')[0]}</span>
                </a>
                <Button size="icon" variant="ghost" aria-label="Sign out" onClick={handleLogout}>
                  <LogOut className="h-4 w-4 text-[#525252]" />
                </Button>
              </div>
            ) : (
              <>
                <Link
                  href="/auth/login"
                  className="hidden sm:inline-flex text-[14px] font-medium text-[#101010] hover:text-[#DC2626] px-2.5 py-2 transition-colors"
                >
                  Agent Login
                </Link>
                <Link
                  href="/auth/register"
                  className={buttonVariants({
                    size: 'sm',
                    variant: 'primary',
                    className: 'hidden sm:inline-flex rounded-[6px] px-5 py-2.5',
                  })}
                >
                  <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  Agent Registration
                </Link>
              </>
            )}

            <button
              type="button"
              aria-label="Toggle mobile menu"
              onClick={() => setMobileOpen((v) => !v)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E5E5E5] lg:hidden"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="border-t border-[#E5E5E5] bg-white px-4 py-4 lg:hidden">
            <div className="grid grid-cols-2 gap-2">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.label}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl px-3 py-2 text-sm font-medium text-[#101010] hover:bg-[#FAFAFA]"
                >
                  {link.label}
                </Link>
              ))}
              <Link
                href="/tools"
                onClick={() => setMobileOpen(false)}
                className="rounded-xl px-3 py-2 text-sm font-medium text-[#101010] hover:bg-[#FAFAFA]"
              >
                Financial Calculators
              </Link>
              {!user ? (
                <>
                  <Link
                    href="/auth/register"
                    onClick={() => setMobileOpen(false)}
                    className="rounded-xl bg-[#DC2626] px-3 py-2 text-sm font-semibold text-white text-center"
                  >
                    Agent Registration
                  </Link>
                  <Link
                    href="/auth/login"
                    onClick={() => setMobileOpen(false)}
                    className="col-span-2 rounded-xl bg-[#111111] px-3 py-2.5 text-sm font-semibold text-white text-center"
                  >
                    Sign In
                  </Link>
                </>
              ) : (
                <a
                  href={isAdminUser ? '/admin' : businessUrl}
                  onClick={() => setMobileOpen(false)}
                  className="col-span-2 rounded-xl bg-[#111111] px-3 py-2.5 text-sm font-semibold text-white text-center"
                >
                  Open Workspace ({user.fullName.split(' ')[0]})
                </a>
              )}
            </div>
          </div>
        )}
      </header>
    </>
  );
}

export function CompareTrayDock() {
  const { compareList, toggleCompare, clearCompare } = useMarketplaceStore();
  if (compareList.length === 0) return null;

  return (
    <div className="fixed bottom-4 left-1/2 z-40 w-[94vw] max-w-2xl -translate-x-1/2 rounded-2xl border border-[#262626] bg-[#111111] px-4 py-3 text-white shadow-2xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <Scale className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />
          <span>{compareList.length} properties selected for comparison</span>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghostDark" onClick={clearCompare}>
            Clear
          </Button>
          <Link href="/tools?tab=compare" className={buttonVariants({ size: 'sm', variant: 'primary' })}>
            Compare Side-by-Side
          </Link>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {compareList.map((item) => (
          <span
            key={item.id}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1C1C1C] px-2.5 py-1 text-[11px] font-medium"
          >
            <span className="max-w-[140px] truncate">{item.title}</span>
            <button
              type="button"
              aria-label={`Remove ${item.title} from compare`}
              onClick={() => toggleCompare(item)}
              className="text-white/70 hover:text-white cursor-pointer"
            >
              ×
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

export function MarketplaceFooter() {
  const pathname = usePathname();
  const isLandingPage = pathname === '/';
  const businessUrl = '/workspace';
  const adminUrl = '/admin';

  return (
    <footer className="mt-12 bg-[#111111] text-[#D4D4D8]">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-8 px-4 py-14 md:grid-cols-6 sm:px-6 lg:px-8">
        <div className="col-span-2 space-y-3">
          <BrandLogo variant="dark" compact />
          <p className="text-xs font-semibold text-white">Verified collaboration. Protected mandates.</p>
          <p className="text-xs leading-relaxed text-[#A3A3A3] max-w-xs">
            AGENT ON DEAL unites RERA-registered consultants and brokerages in one B2B matching and progressive
            disclosure workspace.
          </p>
        </div>

        <div className="space-y-2.5">
          <h4 className="text-xs font-semibold text-white">Onboarding</h4>
          <ul className="space-y-2 text-xs text-[#A3A3A3]">
            <li><Link href="/#tracks" className="hover:text-white transition-colors">Onboarding Tracks</Link></li>
            <li><Link href="/auth/register" className="hover:text-white transition-colors">Register as an Agent</Link></li>
            <li><Link href="/auth/login" className="hover:text-white transition-colors">Agent Sign In</Link></li>
            <li><Link href="/#workflow" className="hover:text-white transition-colors">Deal Workflow</Link></li>
          </ul>
        </div>

        <div className="space-y-2.5">
          <h4 className="text-xs font-semibold text-white">Resources</h4>
          <ul className="space-y-2 text-xs text-[#A3A3A3]">
            <li><Link href="/tools" className="hover:text-white transition-colors inline-flex items-center gap-1"><Calculator className="h-3 w-3" /> Calculators</Link></li>
            <li><Link href="/insights" className="hover:text-white transition-colors inline-flex items-center gap-1"><Compass className="h-3 w-3" /> Insights</Link></li>
            <li><Link href="/auth/login" className="hover:text-white transition-colors">Partner Directory (Sign In)</Link></li>
          </ul>
        </div>

        <div className="space-y-2.5 col-span-2 md:col-span-2">
          <h4 className="text-xs font-semibold text-white">Workspace &amp; Access</h4>
          <ul className="space-y-2 text-xs text-[#A3A3A3]">
            <li><Link href="/auth/login" className="hover:text-white transition-colors">Sign In (Single Portal)</Link></li>
            <li><a href={businessUrl} className="hover:text-white transition-colors inline-flex items-center gap-1"><Heart className="h-3 w-3" /> Agent Workspace</a></li>
            <li><a href={`${businessUrl}/profile`} className="hover:text-white transition-colors">Profile &amp; RERA Verification</a></li>
            <li className="pt-1 text-[11px] text-[#A3A3A3]">
              Network Notice: Access to property mandates, buyer briefs, and matching is restricted to approved agents.
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-[#262626] px-4 py-5 text-xs text-[#A3A3A3]">
        {isLandingPage ? (
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 sm:flex-row sm:px-2">
            <p className="text-center sm:text-left">
              © {new Date().getFullYear()} AGENT ON DEAL. Verified Agent-to-Agent Real Estate Collaboration Ecosystem.
            </p>
            <div className="inline-flex items-center gap-2.5 text-xs text-[#D4D4D8]">
              <span className="font-medium text-[#A3A3A3]">Developed by</span>
              <span className="inline-flex items-center rounded-lg bg-white px-2.5 py-1 shadow-sm">
                <img
                  src="/images/hrx-tech-solutions.png"
                  alt="HRX TECH SOLUTIONS"
                  className="h-6 w-auto object-contain"
                />
              </span>
            </div>
          </div>
        ) : (
          <div className="text-center">
            © {new Date().getFullYear()} AGENT ON DEAL. Verified Agent-to-Agent Real Estate Collaboration Ecosystem.
          </div>
        )}
      </div>
    </footer>
  );
}
