'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellPlus, LayoutGrid, List, Map as MapIcon, SlidersHorizontal } from 'lucide-react';
import type { PropertySummaryDto } from '@aod/types';
import {
  Button,
  Card,
  EmptyState,
  Input,
  InteractiveMapCanvas,
  Label,
  PropertyCard,
  SegmentedTabs,
  Select,
  Skeleton,
} from '@aod/ui';
import { apiClient, useMarketplaceStore } from '@/lib/store';

function SearchInner() {
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const { compareList, toggleCompare, searchViewMode, setSearchViewMode, user } = useMarketplaceStore();

  const readParamsFilters = React.useCallback(
    () => ({
      q: params.get('q') || '',
      purpose: params.get('purpose') || '',
      category: params.get('category') || '',
      propertyType: params.get('propertyType') || '',
      cityId: params.get('cityId') || '',
      localityId: params.get('localityId') || '',
      minPrice: params.get('minPrice') || '',
      maxPrice: params.get('maxPrice') || '',
      bedrooms: params.get('bedrooms') || '',
      furnishing: params.get('furnishing') || '',
      constructionStatus: params.get('constructionStatus') || '',
      postedByType: params.get('postedByType') || '',
      verifiedOnly: params.get('verifiedOnly') === 'true',
      hasRera: params.get('hasRera') === 'true',
      featuredOnly: params.get('featuredOnly') === 'true',
      sortBy: params.get('sortBy') || 'relevance',
      page: Number(params.get('page') || 1),
    }),
    [params],
  );

  const [filters, setFilters] = React.useState(readParamsFilters);

  React.useEffect(() => {
    setFilters(readParamsFilters());
  }, [readParamsFilters]);

  const [selectedMapPropertyId, setSelectedMapPropertyId] = React.useState<string | null>(null);
  const [saveNotice, setSaveNotice] = React.useState<string | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = React.useState(false);

  const activeFilterCount = React.useMemo(
    () =>
      [
        filters.q,
        filters.purpose,
        filters.category,
        filters.propertyType,
        filters.cityId,
        filters.localityId,
        filters.minPrice,
        filters.maxPrice,
        filters.bedrooms,
        filters.furnishing,
        filters.constructionStatus,
        filters.postedByType,
      ].filter(Boolean).length +
      (filters.verifiedOnly ? 1 : 0) +
      (filters.hasRera ? 1 : 0),
    [filters],
  );

  const queryParams = React.useMemo(
    () => ({
      ...filters,
      verifiedOnly: filters.verifiedOnly || undefined,
      hasRera: filters.hasRera || undefined,
      featuredOnly: filters.featuredOnly || undefined,
      limit: 18,
    }),
    [filters],
  );

  const { data: favs } = useQuery({
    queryKey: ['my-favourites', user?.id],
    queryFn: async () => (await apiClient.get<PropertySummaryDto[]>('/favourites')).data,
    enabled: Boolean(user),
  });
  const favIds = React.useMemo(() => new Set((favs || []).map((f) => f.id)), [favs]);

  const { data: hierarchy } = useQuery({
    queryKey: ['locations-hierarchy'],
    queryFn: async () =>
      (
        await apiClient.get<{
          countries: Array<{ states: Array<{ cities: Array<{ id: string; name: string }> }> }>;
          propertyTypes: Array<{ code: string; name: string; category: string }>;
        }>('/locations/hierarchy')
      ).data,
  });

  const { data: capabilities } = useQuery({
    queryKey: ['public-capabilities'],
    queryFn: async () =>
      (
        await apiClient.get<{
          maps?: { configured: boolean; provider: string; tileUrl?: string; attribution?: string };
        }>('/integrations/public-capabilities')
      ).data,
  });

  const { data: results, isLoading } = useQuery({
    queryKey: ['search-properties', queryParams],
    queryFn: async () => apiClient.get<PropertySummaryDto[]>('/search/properties', queryParams),
  });

  const cities = React.useMemo(
    () => hierarchy?.countries.flatMap((c) => c.states.flatMap((s) => s.cities)) || [],
    [hierarchy],
  );

  const handleSaveSearch = async () => {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    const label = filters.q || filters.purpose || 'Saved Property Search';
    await apiClient.post('/favourites/saved-searches', {
      name: `${label} Alert`,
      filters: queryParams,
      alertsEnabled: true,
    });
    setSaveNotice('Search saved! You will receive alerts when matching listings publish.');
  };

  const handleToggleFav = async (listingId: string) => {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    await apiClient.post(`/favourites/${listingId}/toggle`);
    void queryClient.invalidateQueries({ queryKey: ['my-favourites'] });
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E5E5] pb-5">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#101010]">Property Discovery</h1>
          <p className="text-xs text-[#525252]">
            {results?.meta?.total ?? 0} verified & active listings matched your criteria
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={handleSaveSearch}>
            <BellPlus className="h-4 w-4 text-[#991B1B]" />
            Save Search Alert
          </Button>
          <SegmentedTabs
            variant="container"
            size="sm"
            tone="dark"
            value={searchViewMode}
            onChange={setSearchViewMode}
            items={[
              { id: 'grid', icon: <LayoutGrid className="h-4 w-4" />, label: 'Grid' },
              { id: 'list', icon: <List className="h-4 w-4" />, label: 'List' },
              { id: 'map', icon: <MapIcon className="h-4 w-4" />, label: 'Map' },
            ]}
          />
        </div>
      </div>

      {saveNotice && (
        <div className="mt-4 rounded-lg border border-[#BBF7D0] bg-[#DCFCE7] px-4 py-2.5 text-xs font-semibold text-[#14532D]">
          {saveNotice}
        </div>
      )}

      <div className="mt-4 lg:hidden">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full justify-between"
          aria-expanded={mobileFiltersOpen}
          onClick={() => setMobileFiltersOpen((v) => !v)}
        >
          <span className="inline-flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#DC2626]" />
            {mobileFiltersOpen ? 'Hide Filters' : 'Show Filters'}
          </span>
          {activeFilterCount > 0 ? (
            <span className="rounded-full bg-[#FEF2F2] px-2 py-0.5 text-[11px] font-bold text-[#991B1B]">
              {activeFilterCount} active
            </span>
          ) : null}
        </Button>
      </div>

      <div className="mt-4 lg:mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Filter Rail */}
        <aside className={`lg:col-span-3 ${mobileFiltersOpen ? 'block' : 'hidden lg:block'}`}>
          <Card className="p-4 space-y-4 lg:sticky lg:top-20">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#101010]">
                <SlidersHorizontal className="h-4 w-4 text-[#DC2626]" />
                Filters
              </span>
              <button
                type="button"
                  onClick={() =>
                  setFilters({
                    q: '',
                    purpose: '',
                    category: '',
                    propertyType: '',
                    cityId: '',
                    localityId: '',
                    minPrice: '',
                    maxPrice: '',
                    bedrooms: '',
                    furnishing: '',
                    constructionStatus: '',
                    postedByType: '',
                    verifiedOnly: false,
                    hasRera: false,
                    featuredOnly: false,
                    sortBy: 'relevance',
                    page: 1,
                  })
                }
                className="text-xs font-semibold text-[#991B1B] hover:underline cursor-pointer"
              >
                Reset all
              </button>
            </div>

            <div>
              <Label htmlFor="f-q">Keyword / Locality</Label>
              <Input
                id="f-q"
                value={filters.q}
                placeholder="City, locality, ref ID..."
                onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value, page: 1 }))}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor="f-purpose">Purpose</Label>
                <Select
                  id="f-purpose"
                  value={filters.purpose}
                  onChange={(e) => setFilters((f) => ({ ...f, purpose: e.target.value, page: 1 }))}
                >
                  <option value="">All</option>
                  <option value="BUY">Buy</option>
                  <option value="RENT">Rent</option>
                  <option value="RESALE">Resale</option>
                  <option value="LEASE">Lease</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="f-cat">Category</Label>
                <Select
                  id="f-cat"
                  value={filters.category}
                  onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value, page: 1 }))}
                >
                  <option value="">All</option>
                  <option value="RESIDENTIAL">Residential</option>
                  <option value="COMMERCIAL">Commercial</option>
                </Select>
              </div>
            </div>

            <div>
              <Label htmlFor="f-city">City</Label>
              <Select
                id="f-city"
                value={filters.cityId}
                onChange={(e) => setFilters((f) => ({ ...f, cityId: e.target.value, page: 1 }))}
              >
                <option value="">All Cities</option>
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label htmlFor="f-type">Property Type</Label>
              <Select
                id="f-type"
                value={filters.propertyType}
                onChange={(e) => setFilters((f) => ({ ...f, propertyType: e.target.value, page: 1 }))}
              >
                <option value="">Any Type</option>
                {(hierarchy?.propertyTypes || []).map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor="f-minp">Min Budget</Label>
                <Input
                  id="f-minp"
                  type="number"
                  placeholder="e.g. 5000000"
                  value={filters.minPrice}
                  onChange={(e) => setFilters((f) => ({ ...f, minPrice: e.target.value, page: 1 }))}
                />
              </div>
              <div>
                <Label htmlFor="f-maxp">Max Budget</Label>
                <Input
                  id="f-maxp"
                  type="number"
                  placeholder="e.g. 30000000"
                  value={filters.maxPrice}
                  onChange={(e) => setFilters((f) => ({ ...f, maxPrice: e.target.value, page: 1 }))}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor="f-bhk">Min BHK</Label>
                <Select
                  id="f-bhk"
                  value={filters.bedrooms}
                  onChange={(e) => setFilters((f) => ({ ...f, bedrooms: e.target.value, page: 1 }))}
                >
                  <option value="">Any</option>
                  <option value="1">1+ BHK</option>
                  <option value="2">2+ BHK</option>
                  <option value="3">3+ BHK</option>
                  <option value="4">4+ BHK</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="f-furnish">Furnishing</Label>
                <Select
                  id="f-furnish"
                  value={filters.furnishing}
                  onChange={(e) => setFilters((f) => ({ ...f, furnishing: e.target.value, page: 1 }))}
                >
                  <option value="">Any</option>
                  <option value="UNFURNISHED">Unfurnished</option>
                  <option value="SEMI_FURNISHED">Semi-Furnished</option>
                  <option value="FULLY_FURNISHED">Fully Furnished</option>
                </Select>
              </div>
            </div>

            <div>
              <Label htmlFor="f-posted">Posted By</Label>
              <Select
                id="f-posted"
                value={filters.postedByType}
                onChange={(e) => setFilters((f) => ({ ...f, postedByType: e.target.value, page: 1 }))}
              >
                <option value="">Owner, Agent & Builder</option>
                <option value="OWNER">Owner Direct</option>
                <option value="AGENT">Independent Agent</option>
                <option value="AGENCY">Agency / Brokerage</option>
                <option value="DEVELOPER">Builder / Developer</option>
              </Select>
            </div>

            <div>
              <Label htmlFor="f-sort">Sort Results</Label>
              <Select
                id="f-sort"
                value={filters.sortBy}
                onChange={(e) => setFilters((f) => ({ ...f, sortBy: e.target.value, page: 1 }))}
              >
                <option value="relevance">Relevance</option>
                <option value="newest">Newest First</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="popularity">Most Popular</option>
              </Select>
            </div>

            <div className="space-y-2 border-t border-[#E5E5E5] pt-3 text-xs font-semibold">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={filters.verifiedOnly}
                  onChange={(e) => setFilters((f) => ({ ...f, verifiedOnly: e.target.checked, page: 1 }))}
                  className="h-4 w-4 accent-[#DC2626]"
                />
                Verified Listings Only
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={filters.hasRera}
                  onChange={(e) => setFilters((f) => ({ ...f, hasRera: e.target.checked, page: 1 }))}
                  className="h-4 w-4 accent-[#DC2626]"
                />
                RERA Number Available
              </label>
            </div>
          </Card>
        </aside>

        {/* Results Area */}
        <section className="lg:col-span-9 space-y-6">
          {isLoading ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-72 w-full rounded-xl" />
              ))}
            </div>
          ) : searchViewMode === 'map' ? (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <div className="xl:col-span-6 space-y-4 xl:max-h-[680px] xl:overflow-y-auto xl:pr-1">
                {!results || results.data.length === 0 ? (
                  <EmptyState
                    title="No published listings matched your filters"
                    description="Try widening your budget range, clearing bedroom/furnishing constraints, or exploring another city."
                  />
                ) : (
                  results.data.map((item) => (
                    <div
                      key={item.id}
                      onMouseEnter={() => setSelectedMapPropertyId(item.id)}
                    >
                      <PropertyCard
                        property={item}
                        layout="list"
                        isFavourited={favIds.has(item.id)}
                        isCompared={compareList.some((c) => c.id === item.id)}
                        onToggleFavourite={handleToggleFav}
                        onToggleCompare={toggleCompare}
                        renderLink={(href, children, className) => (
                          <Link href={href} className={className}>
                            {children}
                          </Link>
                        )}
                      />
                    </div>
                  ))
                )}
              </div>
              <div className="xl:col-span-6">
                <InteractiveMapCanvas
                  properties={results?.data || []}
                  selectedId={selectedMapPropertyId}
                  onSelectProperty={(p) => router.push(`/properties/${p.slug}`)}
                  mapsConfigured={capabilities?.maps?.configured ?? true}
                  providerName={capabilities?.maps?.provider || 'OpenStreetMap + Leaflet'}
                  tileUrl={capabilities?.maps?.tileUrl}
                  attribution={capabilities?.maps?.attribution}
                />
              </div>
            </div>
          ) : !results || results.data.length === 0 ? (
            <EmptyState
              title="No published listings matched your filters"
              description="Try widening your budget range, clearing bedroom/furnishing constraints, or exploring another city."
            />
          ) : (
            <div
              className={
                searchViewMode === 'list'
                  ? 'space-y-4'
                  : 'grid grid-cols-1 gap-6 md:grid-cols-2'
              }
            >
              {results.data.map((item) => (
                <PropertyCard
                  key={item.id}
                  property={item}
                  layout={searchViewMode === 'list' ? 'list' : 'grid'}
                  isFavourited={favIds.has(item.id)}
                  isCompared={compareList.some((c) => c.id === item.id)}
                  onToggleFavourite={handleToggleFav}
                  onToggleCompare={toggleCompare}
                  renderLink={(href, children, className) => (
                    <Link href={href} className={className}>
                      {children}
                    </Link>
                  )}
                />
              ))}
            </div>
          )}

          {results?.meta && results.meta.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-[#E5E5E5] pt-4 text-xs">
              <span>
                Page {results.meta.page} of {results.meta.totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={filters.page <= 1}
                  onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={filters.page >= results.meta.totalPages}
                  onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

export default function SearchPage() {
  return (
    <React.Suspense fallback={<div className="mx-auto max-w-7xl p-8"><Skeleton className="h-96 w-full" /></div>}>
      <SearchInner />
    </React.Suspense>
  );
}
