'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Bath,
  BedDouble,
  CalendarClock,
  CheckCircle2,
  Flag,
  Heart,
  MapPin,
  Maximize2,
  PhoneCall,
  Scale,
  Share2,
  ShieldAlert,
} from 'lucide-react';
import type { PropertySummaryDto } from '@aod/types';
import { formatArea, formatCurrencyAmount, formatPricePerSqFt } from '@aod/design-system';
import {
  Badge,
  Button,
  buttonVariants,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  InteractiveMapCanvas,
  Label,
  PropertyCard,
  Skeleton,
  Textarea,
} from '@aod/ui';
import { apiClient, useMarketplaceStore } from '@/lib/store';

interface DetailResponse {
  listing: {
    id: string;
    referenceCode: string;
    slug: string;
    title: string;
    description: string;
    purpose: string;
    currency: string;
    price: number;
    pricePerSqFt?: number | null;
    postedByType: string;
    verificationStatus: string;
    constructionStatus: string;
    isSponsored: boolean;
    media: Array<{ id: string; url: string; mediaType: string; altText?: string | null }>;
    documents?: Array<{ id: string; title: string; docType: string; objectKey: string; isPrivate: boolean }>;
    property: {
      category: string;
      propertyType: string;
      addressLine: string;
      postalCode: string;
      latitude?: number | null;
      longitude?: number | null;
      bedrooms?: number | null;
      bathrooms?: number | null;
      builtUpAreaSqFt?: number | null;
      carpetAreaSqFt?: number | null;
      plotAreaSqFt?: number | null;
      floorNumber?: number | null;
      totalFloors?: number | null;
      furnishing?: string | null;
      facing?: string | null;
      reraNumber?: string | null;
      ownershipType: string;
      city: { name: string };
      locality: { name: string };
      state: { name: string };
      amenities: Array<{ amenity: { id: string; name: string; code: string } }>;
    };
    createdBy: { id: string; fullName: string; slug?: string | null; phone?: string | null };
    organisation?: { id: string; name: string; slug: string; verificationStatus: string } | null;
  };
  similarProperties: PropertySummaryDto[];
}

export default function PropertyDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const { user, compareList, toggleCompare } = useMarketplaceStore();
  const [activeMediaIdx, setActiveMediaIdx] = React.useState(0);
  const [enquiryType, setEnquiryType] = React.useState<'ENQUIRY' | 'CALLBACK' | 'SITE_VISIT'>('ENQUIRY');
  const [contactName, setContactName] = React.useState(user?.fullName || '');
  const [contactEmail, setContactEmail] = React.useState(user?.email || '');
  const [contactPhone, setContactPhone] = React.useState(user?.phone || '+91');
  const [message, setMessage] = React.useState('Hello, I would like complete details and viewing availability.');
  const [visitDate, setVisitDate] = React.useState('');
  const [consent, setConsent] = React.useState(true);
  const [submitState, setSubmitState] = React.useState<{ ok?: string; err?: string; loading?: boolean }>({});
  const [reportOpen, setReportOpen] = React.useState(false);
  const [reportDetails, setReportDetails] = React.useState('');
  const [reportFeedback, setReportFeedback] = React.useState<{ ok?: string; err?: string }>({});

  React.useEffect(() => {
    if (user) {
      setContactName((prev) => prev || user.fullName || '');
      setContactEmail((prev) => prev || user.email || '');
      setContactPhone((prev) => (prev && prev !== '+91' ? prev : user.phone || '+91'));
    }
  }, [user]);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['property-detail', slug],
    queryFn: async () => (await apiClient.get<DetailResponse>(`/properties/${slug}`)).data,
  });

  const { data: capabilities } = useQuery({
    queryKey: ['public-capabilities'],
    queryFn: async () =>
      (
        await apiClient.get<{
          maps?: { configured: boolean; provider: string; tileUrl?: string; attribution?: string };
          whatsapp?: { configured: boolean; simulationEnabled?: boolean; message: string };
        }>('/integrations/public-capabilities')
      ).data,
  });

  if (isLoading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 space-y-6">
        <Skeleton className="h-96 w-full rounded-xl" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <EmptyState
          title="Property listing unavailable"
          description="This listing may have expired, been archived by the owner, or is pending moderation approval."
          action={
            <Link href="/search" className={buttonVariants({ variant: 'dark' })}>
              Back to Property Search
            </Link>
          }
        />
      </div>
    );
  }

  const { listing, similarProperties } = data;
  const area = listing.property.builtUpAreaSqFt ?? listing.property.carpetAreaSqFt ?? listing.property.plotAreaSqFt;
  const activeMedia = listing.media[activeMediaIdx] || listing.media[0];

  const submitEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitState({ loading: true });
    try {
      const endpoint = user ? '/enquiries/authenticated' : '/enquiries';
      await apiClient.post(endpoint, {
        propertyListingId: listing.id,
        enquiryType,
        contactName,
        contactEmail,
        contactPhone,
        message,
        preferredVisitAt: enquiryType === 'SITE_VISIT' && visitDate ? new Date(visitDate).toISOString() : null,
        consentAccepted: consent,
      });
      setSubmitState({ ok: 'Enquiry sent! The responsible consultant/owner has been notified.' });
    } catch (err) {
      setSubmitState({ err: err instanceof Error ? err.message : 'Unable to send enquiry' });
    }
  };

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setReportFeedback({});
    try {
      await apiClient.post('/reports', {
        targetType: 'PROPERTY',
        targetId: listing.id,
        reasonCategory: 'INCORRECT_PRICE',
        details: reportDetails,
      });
      setReportOpen(false);
      setReportDetails('');
      setReportFeedback({ ok: 'Report submitted to platform moderation team.' });
    } catch (err) {
      setReportFeedback({ err: err instanceof Error ? err.message : 'Unable to submit report' });
    }
  };

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'RealEstateListing',
    name: listing.title,
    description: listing.description,
    offers: {
      '@type': 'Offer',
      price: listing.price,
      priceCurrency: listing.currency,
    },
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      {/* Breadcrumb & Quick Actions */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link href="/search" className="inline-flex items-center gap-1.5 text-xs font-bold text-[#525252] hover:text-[#101010]">
          <ArrowLeft className="h-4 w-4" />
          Back to search results
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (!user) return router.push('/auth/login');
              void apiClient.post(`/favourites/${listing.id}/toggle`);
            }}
          >
            <Heart className="h-4 w-4 text-[#991B1B]" /> Save
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              toggleCompare({
                id: listing.id,
                referenceCode: listing.referenceCode,
                slug: listing.slug,
                title: listing.title,
                purpose: listing.purpose,
                category: listing.property.category,
                propertyType: listing.property.propertyType,
                listingStatus: 'PUBLISHED',
                verificationStatus: listing.verificationStatus,
                isFeatured: false,
                isSponsored: listing.isSponsored,
                postedByType: listing.postedByType,
                currency: listing.currency,
                price: listing.price,
                pricePerSqFt: listing.pricePerSqFt,
                bedrooms: listing.property.bedrooms,
                bathrooms: listing.property.bathrooms,
                builtUpAreaSqFt: listing.property.builtUpAreaSqFt,
                carpetAreaSqFt: listing.property.carpetAreaSqFt,
                plotAreaSqFt: listing.property.plotAreaSqFt,
                cityName: listing.property.city.name,
                localityName: listing.property.locality.name,
                stateName: listing.property.state.name,
                countryCode: 'IN',
                viewCount: 0,
                favouriteCount: 0,
              })
            }
          >
            <Scale className="h-4 w-4" />
            {compareList.some((c) => c.id === listing.id) ? 'In Compare' : 'Compare'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigator.clipboard?.writeText(window.location.href)}
          >
            <Share2 className="h-4 w-4" /> Share
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setReportOpen((v) => !v)}>
            <Flag className="h-4 w-4 text-[#525252]" /> Report
          </Button>
        </div>
      </div>

      {reportFeedback.ok && (
        <div className="mb-4 rounded-lg bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">{reportFeedback.ok}</div>
      )}
      {reportFeedback.err && (
        <div className="mb-4 rounded-lg bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">{reportFeedback.err}</div>
      )}

      {reportOpen && (
        <Card className="mb-6 border-[#FECACA]">
          <CardContent className="p-4">
            <form onSubmit={submitReport} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <Label htmlFor="report-details">Report inaccurate details, sold status, or duplicate listing</Label>
                <Input
                  id="report-details"
                  required
                  minLength={10}
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="Describe the issue clearly for our moderation team..."
                />
              </div>
              <Button type="submit" variant="destructive">
                Submit Report
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left Gallery & Property Details */}
        <div className="lg:col-span-8 space-y-6">
          <div className="overflow-hidden rounded-2xl border border-[#E5E5E5] bg-[#181818]">
            <div className="aspect-[16/9] w-full relative">
              {activeMedia ? (
                <img src={activeMedia.url} alt={activeMedia.altText || listing.title} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-white/70">No gallery media uploaded</div>
              )}
            </div>
            {listing.media.length > 1 && (
              <div className="flex gap-2 overflow-x-auto bg-[#101010] p-3">
                {listing.media.map((m, i) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setActiveMediaIdx(i)}
                    className={`h-16 w-24 shrink-0 overflow-hidden rounded-lg border-2 cursor-pointer ${
                      i === activeMediaIdx ? 'border-[#DC2626]' : 'border-transparent opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img src={m.url} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <Card>
            <CardContent className="p-6">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="dark">{listing.purpose}</Badge>
                <Badge tone="neutral">{listing.property.propertyType.replace(/_/g, ' ')}</Badge>
                <Badge tone="neutral">Ref: {listing.referenceCode}</Badge>
                {listing.verificationStatus === 'VERIFIED' && (
                  <Badge tone="success">
                    <CheckCircle2 className="h-3 w-3" /> Verified Listing
                  </Badge>
                )}
                {listing.isSponsored && <Badge tone="warning">Sponsored Placement</Badge>}
              </div>

              <div className="mt-4 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-3 sm:gap-4">
                <h1 className="text-2xl font-extrabold tracking-tight text-[#101010] sm:text-3xl">{listing.title}</h1>
                <div className="text-left sm:text-right shrink-0">
                  <div className="text-2xl font-extrabold text-[#991B1B] tabular-nums">
                    {formatCurrencyAmount(listing.price, listing.currency, true)}
                  </div>
                  <div className="text-xs font-semibold text-[#525252] tabular-nums">
                    {formatPricePerSqFt(listing.price, area, listing.currency)}
                  </div>
                </div>
              </div>

              <p className="mt-2 flex items-center gap-1.5 text-sm font-medium text-[#525252]">
                <MapPin className="h-4 w-4 text-[#DC2626]" />
                {listing.property.postalCode
                  ? `${listing.property.addressLine}, ${listing.property.locality.name}, ${listing.property.city.name}, ${listing.property.state.name} — ${listing.property.postalCode}`
                  : `${listing.property.locality.name}, ${listing.property.city.name}, ${listing.property.state.name} (Exact street address disclosed only after approved confirmation)`}
              </p>

              <div className="mt-6 grid grid-cols-2 gap-4 rounded-xl border border-[#E5E5E5] bg-[#F7F7F8] p-4 sm:grid-cols-4">
                <div>
                  <span className="text-xs text-[#525252]">Configuration</span>
                  <p className="mt-0.5 flex items-center gap-1.5 text-sm font-bold">
                    <BedDouble className="h-4 w-4 text-[#525252]" />
                    {listing.property.bedrooms ? `${listing.property.bedrooms} BHK` : listing.property.category}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-[#525252]">Bathrooms</span>
                  <p className="mt-0.5 flex items-center gap-1.5 text-sm font-bold">
                    <Bath className="h-4 w-4 text-[#525252]" />
                    {listing.property.bathrooms ?? '—'}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-[#525252]">Built-Up / Carpet</span>
                  <p className="mt-0.5 flex items-center gap-1.5 text-sm font-bold tabular-nums">
                    <Maximize2 className="h-4 w-4 text-[#525252]" />
                    {formatArea(listing.property.builtUpAreaSqFt ?? listing.property.carpetAreaSqFt)}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-[#525252]">Status</span>
                  <p className="mt-0.5 text-sm font-bold">{listing.constructionStatus.replace(/_/g, ' ')}</p>
                </div>
              </div>

              <div className="mt-6">
                <h2 className="text-base font-bold text-[#101010]">Property Overview</h2>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#525252]">{listing.description}</p>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-3 border-t border-[#E5E5E5] pt-5 text-xs sm:grid-cols-3">
                <div><span className="text-[#525252]">Furnishing:</span> <strong>{listing.property.furnishing || '—'}</strong></div>
                <div><span className="text-[#525252]">Facing:</span> <strong>{listing.property.facing || '—'}</strong></div>
                <div><span className="text-[#525252]">Floor:</span> <strong>{listing.property.floorNumber ?? '—'} of {listing.property.totalFloors ?? '—'}</strong></div>
                <div><span className="text-[#525252]">Ownership:</span> <strong>{listing.property.ownershipType}</strong></div>
                <div><span className="text-[#525252]">RERA ID:</span> <strong>{listing.property.reraNumber || 'Not Provided'}</strong></div>
              </div>

              {listing.property.amenities.length > 0 && (
                <div className="mt-6 border-t border-[#E5E5E5] pt-5">
                  <h2 className="text-base font-bold text-[#101010] mb-3">Amenities & Infrastructure</h2>
                  <div className="flex flex-wrap gap-2">
                    {listing.property.amenities.map((pa) => (
                      <Badge key={pa.amenity.id} tone="neutral">
                        {pa.amenity.name}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {listing.documents && listing.documents.length > 0 && (
                <div className="mt-6 border-t border-[#E5E5E5] pt-5 space-y-2">
                  <h2 className="text-base font-bold text-[#101010]">Public Brochures & Documents</h2>
                  <div className="flex flex-wrap gap-2">
                    {listing.documents.map((doc) => {
                      const base = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1').replace(/\/$/, '');
                      return (
                        <a
                          key={doc.id}
                          href={`${base}/storage/public/${doc.objectKey}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E5E5] bg-[#F7F7F8] px-3 py-1.5 text-xs font-semibold text-[#101010] hover:border-[#101010]"
                        >
                          {doc.title} ({doc.docType})
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <InteractiveMapCanvas
            properties={
              typeof listing.property.latitude === 'number' && typeof listing.property.longitude === 'number'
                ? [
                    {
                      id: listing.id,
                      referenceCode: listing.referenceCode,
                      slug: listing.slug,
                      title: listing.title,
                      purpose: listing.purpose,
                      category: listing.property.category,
                      propertyType: listing.property.propertyType,
                      listingStatus: 'PUBLISHED',
                      verificationStatus: listing.verificationStatus,
                      isFeatured: false,
                      isSponsored: listing.isSponsored,
                      postedByType: listing.postedByType,
                      currency: listing.currency,
                      price: listing.price,
                      cityName: listing.property.city.name,
                      localityName: listing.property.locality.name,
                      stateName: listing.property.state.name,
                      countryCode: 'IN',
                      latitude: listing.property.latitude,
                      longitude: listing.property.longitude,
                      viewCount: 0,
                      favouriteCount: 0,
                    },
                  ]
                : []
            }
            selectedId={listing.id}
            mapsConfigured={capabilities?.maps?.configured ?? true}
            providerName={capabilities?.maps?.provider || 'OpenStreetMap + Leaflet'}
            tileUrl={capabilities?.maps?.tileUrl}
            attribution={capabilities?.maps?.attribution}
          />
        </div>

        {/* Phase 1 B2B Quarantine: Agent-to-Agent Collaboration Only (Consumer self-service disabled) */}
        <aside className="lg:col-span-4">
          <Card className="sticky top-20">
            <CardHeader>
              <CardTitle>Agent-to-Agent Collaboration Only</CardTitle>
              <p className="text-xs text-[#525252]">
                {listing.postedByType} •{' '}
                {listing.organisation?.verificationStatus === 'VERIFIED'
                  ? 'Verified Organisation'
                  : 'Registered Agent Inventory'}
              </p>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="rounded-lg border border-[#E5E5E5] bg-[#F7F7F8] p-3.5 space-y-2 text-[#525252] leading-relaxed">
                <p className="font-bold text-[#101010]">Direct consumer enquiries are currently paused.</p>
                <p>
                  AGENT ON DEAL currently operates strictly as a verified Agent-to-Agent (B2B) network. Licensed agents collaborate through verified buyer requirements, tolerance matching, and authorized Deal Rooms with counterparty PII protection.
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <Link
                  href="/auth/register"
                  className={buttonVariants({ variant: 'primary', className: 'w-full justify-center' })}
                >
                  Register as an Agent
                </Link>
                <a
                  href="/workspace/matches"
                  className={buttonVariants({ variant: 'outline', className: 'w-full justify-center' })}
                >
                  Open Agent Portal Match Explorer
                </a>
              </div>
            </CardContent>
          </Card>
        </aside>
      </div>

      {similarProperties.length > 0 && (
        <section className="mt-14">
          <h2 className="text-xl font-extrabold text-[#101010] mb-5">Similar Properties Nearby</h2>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {similarProperties.map((p) => (
              <PropertyCard
                key={p.id}
                property={p}
                renderLink={(href, children, className) => (
                  <Link href={href} className={className}>
                    {children}
                  </Link>
                )}
              />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
