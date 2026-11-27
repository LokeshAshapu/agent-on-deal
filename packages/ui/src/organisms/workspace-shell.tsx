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
  children,
}: {
  portalSubtitle: string;
  navItems: NavItem[];
  activeHref: string;
  renderNavLink?: (item: NavItem, isActive: boolean, onNavigate?: () => void) => React.ReactNode;
  topRightActions?: React.ReactNode;
  sidebarFooter?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const renderItem = (item: NavItem) => {
    const isActive = activeHref === item.href || (item.href !== '/' && activeHref.startsWith(item.href));
    if (renderNavLink) {
      return renderNavLink(item, isActive, () => setMobileOpen(false));
    }
    return (
      <a
        key={item.id}
        href={item.href}
        onClick={() => setMobileOpen(false)}
        className={cn(
          'flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
          isActive
            ? 'bg-[#DC2626] text-white font-semibold'
            : 'text-[#E5E5E5] hover:bg-[#222222] hover:text-white',
        )}
      >
        <span className="flex items-center gap-2.5">
          {item.icon}
          <span>{item.label}</span>
        </span>
        {item.badge !== undefined && (
          <span className="rounded-full bg-[#222222] px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">
            {item.badge}
          </span>
        )}
      </a>
    );
  };

  return (
    <div className="min-h-screen bg-[#F7F7F8] text-[#101010] grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)]">
      {/* Desktop Dark Sidebar */}
      <aside className="hidden lg:flex flex-col justify-between bg-[#181818] border-r border-[#222222] px-4 py-5 text-white sticky top-0 h-screen overflow-y-auto">
        <div>
          <div className="px-2 pb-5 border-b border-[#222222]">
            <BrandLogo variant="dark" subtitle={portalSubtitle} />
          </div>
          <nav aria-label="Workspace navigation" className="mt-5 flex flex-col gap-1">
            {navItems.map(renderItem)}
          </nav>
        </div>
        {sidebarFooter && <div className="mt-6 border-t border-[#222222] pt-4">{sidebarFooter}</div>}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-[#101010]/60" onClick={() => setMobileOpen(false)} aria-hidden="true" />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col justify-between bg-[#181818] px-4 py-5 text-white">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-[#222222]">
                <BrandLogo variant="dark" subtitle={portalSubtitle} />
                <button
                  type="button"
                  aria-label="Close navigation"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-md p-1.5 text-white hover:bg-[#222222]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="mt-4 flex flex-col gap-1">{navItems.map(renderItem)}</nav>
            </div>
            {sidebarFooter && <div className="mt-6 border-t border-[#222222] pt-4">{sidebarFooter}</div>}
          </aside>
        </div>
      )}

      {/* Main Workspace Area */}
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#E5E5E5] bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="rounded-md border border-[#E5E5E5] p-2 text-[#101010] hover:bg-[#F7F7F8] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-sm font-bold text-[#101010] lg:hidden">AGENT ON DEAL</span>
          </div>
          <div className="flex items-center gap-3 ml-auto">{topRightActions}</div>
        </header>
        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
