import type { Metadata } from 'next';
import { AppProviders } from '@/components/providers';
import { CompareTrayDock, MarketplaceFooter, MarketplaceHeader } from '@/components/marketplace-chrome';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'AGENT ON DEAL — Verified Real Estate Marketplace & Business Ecosystem',
    template: '%s | AGENT ON DEAL',
  },
  description:
    'Search verified residential & commercial properties, new developer projects, top agents, investment calculators, and owner tools on AGENT ON DEAL.',
  openGraph: {
    title: 'AGENT ON DEAL — Real Estate Marketplace',
    description: 'Buy, rent, launch projects, and manage real estate portfolios in one connected platform.',
    type: 'website',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F7F7F8] font-sans text-[#101010] antialiased flex flex-col">
        <AppProviders>
          <MarketplaceHeader />
          <div className="flex-1">{children}</div>
          <CompareTrayDock />
          <MarketplaceFooter />
        </AppProviders>
      </body>
    </html>
  );
}
