import { CompareTrayDock, MarketplaceFooter, MarketplaceHeader } from '@/components/marketplace-chrome';

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-white">
      <MarketplaceHeader />
      <div className="flex-1">{children}</div>
      <CompareTrayDock />
      <MarketplaceFooter />
    </div>
  );
}
