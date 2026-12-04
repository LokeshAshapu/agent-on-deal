'use client';

import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Scale } from 'lucide-react';
import { formatArea, formatCurrencyAmount } from '@aod/design-system';
import { Button, Card, CardContent, EmptyState, InvestmentCalculatorsSuite, SegmentedTabs, Skeleton, buttonVariants } from '@aod/ui';
import { useMarketplaceStore } from '@/lib/store';

function ToolsInner() {
  const params = useSearchParams();
  const initialTab = params.get('tab') === 'compare' ? 'compare' : 'calculators';
  const [section, setSection] = React.useState<'calculators' | 'compare'>(initialTab);
  const { compareList, toggleCompare, clearCompare } = useMarketplaceStore();

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E5E5] pb-5">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-[#101010]">
            Investment Calculators & Property Comparison
          </h1>
          <p className="mt-1 text-sm text-[#525252]">
            Compare shortlisted properties side-by-side and model EMI, affordability, rental yield, ROI, and buy-vs-rent scenarios.
          </p>
        </div>
        <SegmentedTabs
          variant="container"
          size="sm"
          tone="dark"
          value={section}
          onChange={setSection}
          items={[
            { id: 'calculators', label: 'Financial Calculators' },
            { id: 'compare', label: `Property Comparison (${compareList.length})` },
          ]}
        />
      </div>

      {section === 'calculators' ? (
        <InvestmentCalculatorsSuite currency="INR" />
      ) : compareList.length === 0 ? (
        <EmptyState
          icon={<Scale className="h-6 w-6" />}
          title="No properties selected for comparison"
          description="Use the scale icon on any property card in Search to add up to 4 listings to compare side-by-side."
          action={
            <Link href="/search" className={buttonVariants({ variant: 'primary' })}>
              Browse Properties
            </Link>
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] px-5 py-3">
              <span className="text-sm font-bold">Comparing {compareList.length} properties</span>
              <Button size="sm" variant="outline" onClick={clearCompare}>
                Clear Selection
              </Button>
            </div>
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F7F7F8] border-b border-[#E5E5E5]">
                <tr>
                  <th className="p-4 text-xs font-bold uppercase text-[#525252]">Metric</th>
                  {compareList.map((item) => (
                    <th key={item.id} className="p-4 min-w-[210px]">
                      <Link href={`/properties/${item.slug}`} className="font-bold text-[#101010] hover:text-[#991B1B]">
                        {item.title}
                      </Link>
                      <button
                        type="button"
                        onClick={() => toggleCompare(item)}
                        className="mt-1 block text-[11px] font-semibold text-[#991B1B] cursor-pointer"
                      >
                        Remove
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E5]">
                <tr>
                  <td className="p-4 font-semibold text-[#525252]">Price / Rent</td>
                  {compareList.map((item) => (
                    <td key={item.id} className="p-4 font-extrabold tabular-nums">
                      {formatCurrencyAmount(item.price, item.currency, true)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 font-semibold text-[#525252]">Locality & City</td>
                  {compareList.map((item) => (
                    <td key={item.id} className="p-4">
                      {item.localityName}, {item.cityName}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 font-semibold text-[#525252]">Configuration</td>
                  {compareList.map((item) => (
                    <td key={item.id} className="p-4">
                      {item.bedrooms ? `${item.bedrooms} BHK` : item.category}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 font-semibold text-[#525252]">Built-Up Area</td>
                  {compareList.map((item) => (
                    <td key={item.id} className="p-4 tabular-nums">
                      {formatArea(item.builtUpAreaSqFt ?? item.carpetAreaSqFt)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 font-semibold text-[#525252]">Verification</td>
                  {compareList.map((item) => (
                    <td key={item.id} className="p-4">
                      {item.verificationStatus}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </main>
  );
}

export default function ToolsPage() {
  return (
    <React.Suspense fallback={<div className="mx-auto max-w-7xl p-8"><Skeleton className="h-96 w-full" /></div>}>
      <ToolsInner />
    </React.Suspense>
  );
}
