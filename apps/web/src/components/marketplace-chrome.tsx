'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Building,
  Calculator,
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
  { href: '/', label: 'Overview' },
  { href: '/#tracks', label: 'Onboarding Tracks' },
  { href: '/#workflow', label: 'Deal Workflow' },
  { href: '/agents', label: 'Verified Agents' },
  { href: '/agencies', label: 'Partner Brokerages' },
];

export function MarketplaceHeader() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const { user, setSession } = useMarketplaceStore();
  const businessUrl = process.env.NEXT_PUBLIC_BUSINESS_URL || 'http://localhost:3001';

  const handleLogout = async () => {
    await apiClient.post('/auth/logout').catch(() => undefined);
    setSession(null, null);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#E5E5E5] bg-white/95 backdrop-blur-xs">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="shrink-0" aria-label="AGENT ON DEAL Home">
          <BrandLogo subtitle="Agent-to-Agent Network" />
        </Link>

        <nav aria-label="Primary agent network navigation" className="hidden xl:flex items-center gap-5">
          {NAV_LINKS.map((link) => {
            const active = pathname === link.href.split('#')[0] && !link.href.includes('#');
            return (
              <Link
                key={link.label}
                href={link.href}
                className={`text-xs font-semibold transition-colors whitespace-nowrap ${
                  active ? 'text-[#991B1B]' : 'text-[#101010] hover:text-[#991B1B]'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <a
            href={businessUrl}
            className="hidden md:inline-flex items-center gap-1.5 rounded-md border border-[#E5E5E5] bg-[#F7F7F8] px-3 py-1.5 text-xs font-semibold text-[#101010] hover:border-[#101010]"
          >
            <Building className="h-3.5 w-3.5 text-[#991B1B]" aria-hidden="true" />
            Agent Portal
          </a>

          <Link
            href="/auth/register"
            className={buttonVariants({ size: 'sm', variant: 'primary', className: 'hidden sm:inline-flex' })}
          >
            <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
            Agent Registration
          </Link>

          {user ? (
            <div className="flex items-center gap-1.5">
              <a href={`${businessUrl}/onboarding`} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
                <UserCircle2 className="h-4 w-4 text-[#991B1B]" aria-hidden="true" />
                <span className="hidden sm:inline">{user.fullName.split(' ')[0]}</span>
              </a>
              <Button size="icon" variant="ghost" aria-label="Sign out" onClick={handleLogout}>
                <LogOut className="h-4 w-4 text-[#525252]" />
              </Button>
            </div>
          ) : (
            <Link href="/auth/login" className={buttonVariants({ size: 'sm', variant: 'dark' })}>
              Agent Login
            </Link>
          )}

          <button
            type="button"
            aria-label="Toggle mobile menu"
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#E5E5E5] xl:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[#E5E5E5] bg-white px-4 py-4 xl:hidden">
          <div className="grid grid-cols-2 gap-2">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.label}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-md px-3 py-2 text-sm font-medium text-[#101010] hover:bg-[#F7F7F8]"
              >
                {link.label}
              </Link>
            ))}
            <a
              href={businessUrl}
              className="col-span-2 rounded-md bg-[#181818] px-3 py-2 text-sm font-semibold text-white text-center"
            >
              Agent Portal Sign In / Onboarding
            </a>
          </div>
        </div>
      )}
    </header>
  );
}

export function CompareTrayDock() {
  const { compareList, toggleCompare, clearCompare } = useMarketplaceStore();
  if (compareList.length === 0) return null;

  return (
    <div className="fixed bottom-4 left-1/2 z-40 w-[94vw] max-w-2xl -translate-x-1/2 rounded-xl border border-[#222222] bg-[#181818] px-4 py-3 text-white shadow-xl">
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
            className="inline-flex items-center gap-1.5 rounded-full bg-[#222222] px-2.5 py-1 text-[11px] font-medium"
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
  const businessUrl = process.env.NEXT_PUBLIC_BUSINESS_URL || 'http://localhost:3001';
  const adminUrl = process.env.NEXT_PUBLIC_ADMIN_URL || 'http://localhost:3002';

  return (
    <footer className="mt-16 border-t border-[#E5E5E5] bg-[#101010] text-white">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-12 sm:grid-cols-2 lg:grid-cols-4 sm:px-6 lg:px-8">
        <div>
          <BrandLogo variant="dark" subtitle="Agent-to-Agent Network" />
          <p className="mt-3 text-xs leading-relaxed text-white/75">
            AGENT ON DEAL Phase 1 is an exclusive Agent-to-Agent B2B platform uniting verified real-estate consultants,
            structured RERA onboarding, and transparent collaborative deal rooms.
          </p>
        </div>
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-white/80">Onboarding &amp; Qualification</h4>
          <ul className="mt-3 space-y-2 text-xs text-white/75">
            <li><Link href="/#tracks" className="hover:text-white">3 Agent Onboarding Tracks</Link></li>
            <li><Link href="/auth/register" className="hover:text-white">Register as an Agent</Link></li>
            <li><Link href="/auth/login" className="hover:text-white">Agent Sign In</Link></li>
            <li><Link href="/#workflow" className="hover:text-white">Training, RERA &amp; Mentorship</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-white/80">Agent Network</h4>
          <ul className="mt-3 space-y-2 text-xs text-white/75">
            <li><Link href="/agents" className="hover:text-white">Verified Agents Directory</Link></li>
            <li><Link href="/agencies" className="hover:text-white">Partner Brokerages</Link></li>
            <li><Link href="/tools" className="hover:text-white inline-flex items-center gap-1"><Calculator className="h-3 w-3" /> Financial Calculators</Link></li>
            <li><Link href="/insights" className="hover:text-white inline-flex items-center gap-1"><Compass className="h-3 w-3" /> Compliance Insights</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-white/80">Operating Portals</h4>
          <ul className="mt-3 space-y-2 text-xs text-white/75">
            <li><a href={businessUrl} className="hover:text-white inline-flex items-center gap-1"><Heart className="h-3 w-3" /> Agent Operating Portal</a></li>
            <li><a href={`${businessUrl}/onboarding`} className="hover:text-white">Training &amp; RERA Verification</a></li>
            <li><a href={adminUrl} className="hover:text-white">Super Admin Control Tower</a></li>
            <li className="pt-2 text-[11px] text-white/60">
              Phase 1 Notice: Access to deal rooms, mandates, and matching is restricted to verified AOD agents.
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-[#222222] px-4 py-4 text-center text-xs text-white/60">
        © {new Date().getFullYear()} AGENT ON DEAL. Multi-city India-first & global-ready real estate platform.
      </div>
    </footer>
  );
}
