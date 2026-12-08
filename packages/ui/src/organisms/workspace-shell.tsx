'use client';

import * as React from 'react';
import { Menu, X } from 'lucide-react';
import { BrandLogo } from '../atoms/brand';
import { cn } from '../lib/cn';

export interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: React.ReactNode;
  badge?: string | number;
}

export function WorkspaceSidebarShell({
  portalSubtitle,
  navItems,
  activeHref,
  renderNavLink,
  topRightActions,
  sidebarFooter,
  workspaceSwitcherCard,
  sidebarSectionLabel,
  headerBreadcrumb,
  children,
}: {
  portalSubtitle: string;
  navItems: NavItem[];
  activeHref: string;
  renderNavLink?: (item: NavItem, isActive: boolean, onNavigate?: () => void) => React.ReactNode;
  topRightActions?: React.ReactNode;
  sidebarFooter?: React.ReactNode;
  workspaceSwitcherCard?: React.ReactNode;
  sidebarSectionLabel?: string;
  headerBreadcrumb?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const renderItem = (item: NavItem) => {
    const isActive =
      activeHref === item.href ||
      (!['/', '/workspace', '/admin'].includes(item.href) && activeHref.startsWith(item.href));
    if (renderNavLink) {
      return renderNavLink(item, isActive, () => setMobileOpen(false));
    }
    return (
      <a
        key={item.id}
        href={item.href}
        onClick={() => setMobileOpen(false)}
        className={cn(
          'flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-medium transition-colors',
          isActive
            ? 'bg-[#DC2626] text-white font-semibold'
            : 'text-[#D4D4D8] hover:bg-[#1C1C1C] hover:text-white',
        )}
      >
        <span className="flex items-center gap-2.5">
          {item.icon}
          <span>{item.label}</span>
        </span>
        {item.badge !== undefined && (
          <span className="rounded-full bg-[#1C1C1C] px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">
            {item.badge}
          </span>
        )}
      </a>
    );
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#101010] grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)]">
      {/* Desktop Dark Sidebar (#111111 Reference Shell) */}
      <aside className="hidden lg:flex flex-col justify-between bg-[#111111] border-r border-[#262626] p-5 text-[#D4D4D8] sticky top-0 h-screen overflow-y-auto">
        <div>
          <div className="pb-4 border-b border-[#262626]">
            <BrandLogo variant="dark" compact subtitle={portalSubtitle} />
          </div>

          {workspaceSwitcherCard && <div className="mt-4">{workspaceSwitcherCard}</div>}

          <nav aria-label="Workspace navigation" className="mt-4 flex flex-col gap-1">
            {sidebarSectionLabel && (
              <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-[#A3A3A3]">
                {sidebarSectionLabel}
              </p>
            )}
            {navItems.map(renderItem)}
          </nav>
        </div>
        {sidebarFooter && <div className="mt-6 border-t border-[#262626] pt-4">{sidebarFooter}</div>}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-[#101010]/60" onClick={() => setMobileOpen(false)} aria-hidden="true" />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col justify-between bg-[#111111] p-5 text-[#D4D4D8] overflow-y-auto">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-[#262626]">
                <BrandLogo variant="dark" compact subtitle={portalSubtitle} />
                <button
                  type="button"
                  aria-label="Close navigation"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg p-1.5 text-white hover:bg-[#1C1C1C]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {workspaceSwitcherCard && <div className="mt-4">{workspaceSwitcherCard}</div>}
              <nav className="mt-4 flex flex-col gap-1">
                {sidebarSectionLabel && (
                  <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-[#A3A3A3]">
                    {sidebarSectionLabel}
                  </p>
                )}
                {navItems.map(renderItem)}
              </nav>
            </div>
            {sidebarFooter && <div className="mt-6 border-t border-[#262626] pt-4">{sidebarFooter}</div>}
          </aside>
        </div>
      )}

      {/* Main Workspace Area */}
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 sm:gap-4 border-b border-[#E5E5E5] bg-white px-4 sm:px-8">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="shrink-0 rounded-xl border border-[#E5E5E5] p-2 text-[#101010] hover:bg-[#FAFAFA] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="shrink-0 lg:hidden">
              <BrandLogo compact />
            </div>
            {headerBreadcrumb ? (
              <div className="hidden sm:flex items-center gap-2 min-w-0 text-xs text-[#525252] truncate">
                {headerBreadcrumb}
              </div>
            ) : null}
          </div>
          <div className="flex items-center gap-2.5 ml-auto shrink-0">{topRightActions}</div>
        </header>

        <main className="flex-1 p-5 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
