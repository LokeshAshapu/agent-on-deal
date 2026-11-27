'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Building,
  CalendarClock,
  Heart,
  Home,
  MessageSquare,
  Plus,
  Search,
  Shield,
  Trash2,
} from 'lucide-react';
import type { AuthUserSession, PropertySummaryDto } from '@aod/types';
import { formatCurrencyAmount } from '@aod/design-system';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  KpiMetricCard,
  Label,
  MediaUploadDropzone,
  PropertyCard,
  SegmentedTabs,
  Select,
  Skeleton,
  buttonVariants,
  Textarea,
} from '@aod/ui';
import { EmailOtpForm } from '@/components/email-otp-form';
import { Msg91OtpWidgetPanel } from '@/components/msg91-otp-widget';
import { apiClient, useMarketplaceStore } from '@/lib/store';

function DashboardInner() {
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const { user, accessToken, setSession } = useMarketplaceStore();
  const [tab, setTab] = React.useState(params.get('tab') || 'overview');
  const [listingForm, setListingForm] = React.useState({
    title: '',
    description: '',
    category: 'RESIDENTIAL',
    propertyType: 'APARTMENT',
    purpose: 'BUY',
    stateId: '',
    cityId: '',
    localityId: '',
    addressLine: '',
    postalCode: '',
    price: 10000000,
    bedrooms: 3,
    bathrooms: 2,
    builtUpAreaSqFt: 1500,
    furnishing: 'SEMI_FURNISHED',
    facing: 'EAST',
    reraNumber: '',
    hideExactAddress: false,
  });
  const [formMsg, setFormMsg] = React.useState<{ ok?: string; err?: string }>({});
  const [replyText, setReplyText] = React.useState('');
  const [uploadListingId, setUploadListingId] = React.useState<string | null>(null);
  const [twoFaSetup, setTwoFaSetup] = React.useState<{ secret: string; otpauthUri: string } | null>(null);
  const [twoFaCode, setTwoFaCode] = React.useState('');
  const [securityMsg, setSecurityMsg] = React.useState<{ ok?: string; err?: string }>({});

  const { data: dash } = useQuery({
    queryKey: ['my-dashboard', user?.id],
    queryFn: async () =>
      (
        await apiClient.get<{
          metrics: {
            favouritesCount: number;
            savedSearchesCount: number;
            enquiriesCount: number;
            visitsCount: number;
            unreadNotificationsCount: number;
            ownedListingsCount: number;
          };
        }>('/users/me/dashboard')
      ).data,
    enabled: Boolean(user),
  });

  const { data: favs } = useQuery({
    queryKey: ['my-favourites'],
    queryFn: async () => (await apiClient.get<PropertySummaryDto[]>('/favourites')).data,
    enabled: Boolean(user),
  });

  const { data: savedSearches } = useQuery({
    queryKey: ['my-saved-searches'],
    queryFn: async () =>
      (await apiClient.get<Array<{ id: string; name: string; alertFrequency: string; createdAt: string }>>('/favourites/saved-searches')).data,
    enabled: Boolean(user),
  });

  const { data: myListings } = useQuery({
    queryKey: ['my-listings'],
    queryFn: async () => (await apiClient.get<PropertySummaryDto[]>('/properties/my-inventory?scope=mine')).data,
    enabled: Boolean(user),
  });

  const { data: myEnquiries } = useQuery({
    queryKey: ['my-enquiries'],
    queryFn: async () =>
      (
        await apiClient.get<
          Array<{
            id: string;
            enquiryType: string;
            message: string;
            createdAt: string;
            listing?: { title: string; slug: string } | null;
            lead?: { status: string } | null;
          }>
        >('/enquiries/mine')
      ).data,
    enabled: Boolean(user),
  });

  const { data: siteVisits } = useQuery({
    queryKey: ['my-visits'],
    queryFn: async () =>
      (
        await apiClient.get<
          Array<{ id: string; scheduledAt: string; status: string; listing?: { title: string; slug: string } | null }>
        >('/site-visits')
      ).data,
    enabled: Boolean(user),
  });

  const { data: conversations } = useQuery({
    queryKey: ['my-conversations'],
    queryFn: async () =>
      (
        await apiClient.get<
          Array<{
            id: string;
            subject?: string | null;
            messages: Array<{ id: string; body: string; createdAt: string; sender: { fullName: string } }>;
          }>
        >('/messages/conversations')
      ).data,
    enabled: Boolean(user),
  });

  const { data: sessions } = useQuery({
    queryKey: ['my-sessions'],
    queryFn: async () =>
      (
        await apiClient.get<Array<{ id: string; deviceLabel?: string | null; ipAddress?: string | null; expiresAt: string }>>('/auth/sessions')
      ).data,
    enabled: Boolean(user),
  });

  const { data: hierarchy } = useQuery({
    queryKey: ['locations-hierarchy'],
    queryFn: async () =>
      (
        await apiClient.get<{
          countries: Array<{
            states: Array<{
              id: string;
              name: string;
              cities: Array<{ id: string; name: string; localities: Array<{ id: string; name: string }> }>;
            }>;
          }>;
        }>('/locations/hierarchy')
      ).data,
  });

  const states = React.useMemo(() => hierarchy?.countries.flatMap((c) => c.states) || [], [hierarchy]);
  const selectedState = states.find((s) => s.id === listingForm.stateId) || states[0];
  const cities = selectedState?.cities || [];
  const selectedCity = cities.find((c) => c.id === listingForm.cityId) || cities[0];
  const localities = selectedCity?.localities || [];

  React.useEffect(() => {
    if (!listingForm.stateId && states[0]) {
      const s = states[0];
      const c = s.cities[0];
      const l = c?.localities[0];
      setListingForm((prev) => ({
        ...prev,
        stateId: s.id,
        cityId: c?.id || '',
        localityId: l?.id || '',
      }));
    }
  }, [states, listingForm.stateId]);

  const createListingMut = useMutation({
    mutationFn: async (submitImmediately: boolean) => {
      const created = await apiClient.post<PropertySummaryDto>('/properties', {
        ...listingForm,
        postedByType: 'OWNER',
      });
      if (submitImmediately) {
        await apiClient.post(`/properties/${created.data.id}/submit`);
      }
      return created.data;
    },
    onSuccess: (_, submitImmediately) => {
      setFormMsg({
        ok: submitImmediately
          ? 'Listing created and submitted to the platform moderation queue!'
          : 'Listing saved as Draft.',
      });
      void queryClient.invalidateQueries({ queryKey: ['my-listings'] });
      void queryClient.invalidateQueries({ queryKey: ['my-dashboard'] });
      setTab('listings');
    },
    onError: (err) => setFormMsg({ err: err instanceof Error ? err.message : 'Unable to save listing' }),
  });

  if (!user) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16">
        <EmptyState
          title="Sign in to access your Dashboard"
          description="Manage your favourites, saved searches, enquiries, site visits, and owner property listings."
          action={
            <div className="flex gap-3">
              <Link href="/auth/login" className={buttonVariants({ variant: 'primary' })}>Sign In</Link>
              <Link href="/auth/register" className={buttonVariants({ variant: 'outline' })}>Create Account</Link>
            </div>
          }
        />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E5E5] pb-5">
        <div>
          <h1 className="text-2xl font-extrabold text-[#101010]">Welcome, {user.fullName}</h1>
          <p className="text-xs text-[#525252]">
            Roles: {user.roles.join(', ')} • {user.email}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="sm" onClick={() => setTab('create')}>
            <Plus className="h-4 w-4" /> Post Property
          </Button>
          {user.organisations.length > 0 && (
            <a
              href={process.env.NEXT_PUBLIC_BUSINESS_URL || 'http://localhost:3001'}
              className={buttonVariants({ variant: 'dark', size: 'sm' })}
            >
              <Building className="h-4 w-4" /> Open Business Portal
            </a>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <SegmentedTabs
        size="sm"
        tone="dark"
        value={tab}
        onChange={setTab}
        items={[
          { id: 'overview', label: 'Overview', icon: <Home className="h-3.5 w-3.5" /> },
          { id: 'favourites', label: 'Favourites', icon: <Heart className="h-3.5 w-3.5" /> },
          { id: 'searches', label: 'Saved Searches', icon: <Search className="h-3.5 w-3.5" /> },
          { id: 'enquiries', label: 'Enquiries & Messages', icon: <MessageSquare className="h-3.5 w-3.5" /> },
          { id: 'visits', label: 'Site Visits', icon: <CalendarClock className="h-3.5 w-3.5" /> },
          { id: 'listings', label: 'My Listings (Owner)', icon: <Building className="h-3.5 w-3.5" /> },
          { id: 'create', label: 'Post New Listing', icon: <Plus className="h-3.5 w-3.5" /> },
          { id: 'security', label: 'Account & Sessions', icon: <Shield className="h-3.5 w-3.5" /> },
        ]}
      />

      {formMsg.ok && <div className="rounded-lg bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">{formMsg.ok}</div>}
      {formMsg.err && <div className="rounded-lg bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">{formMsg.err}</div>}

      {!user.emailVerified && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#FDE68A] bg-[#FEF3C7] px-4 py-3 text-xs text-[#101010]">
          <span>
            Your email (<strong>{user.email}</strong>) is pending verification. Verify via 6-digit Email OTP or open Mailpit.
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setTab('security')}
              className="font-bold text-[#991B1B] underline cursor-pointer"
            >
              Verify with Email OTP
            </button>
            <a
              href={process.env.NEXT_PUBLIC_MAILPIT_URL || 'http://localhost:8025'}
              target="_blank"
              rel="noreferrer"
              className="font-bold underline"
            >
              Open Mailpit
            </a>
            <Link href="/auth/verify-email" className="font-bold text-[#991B1B] underline">
              Verify Email →
            </Link>
          </div>
        </div>
      )}

      {tab === 'overview' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <KpiMetricCard label="Saved Favourites" value={dash?.metrics.favouritesCount ?? 0} icon={<Heart className="h-4 w-4 text-[#DC2626]" />} />
          <KpiMetricCard label="Saved Search Alerts" value={dash?.metrics.savedSearchesCount ?? 0} icon={<Bell className="h-4 w-4 text-[#DC2626]" />} />
          <KpiMetricCard label="Enquiries Submitted" value={dash?.metrics.enquiriesCount ?? 0} icon={<MessageSquare className="h-4 w-4" />} />
          <KpiMetricCard label="Scheduled Site Visits" value={dash?.metrics.visitsCount ?? 0} icon={<CalendarClock className="h-4 w-4" />} />
          <KpiMetricCard label="Owner Listings" value={dash?.metrics.ownedListingsCount ?? 0} icon={<Building className="h-4 w-4" />} />
          <KpiMetricCard label="Unread Alerts" value={dash?.metrics.unreadNotificationsCount ?? 0} icon={<Bell className="h-4 w-4" />} />
        </div>
      )}

      {tab === 'favourites' && (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {(favs || []).length === 0 ? (
            <div className="col-span-full">
              <EmptyState title="No saved favourites yet" description="Tap the heart icon on any listing to save it here." />
            </div>
          ) : (
            favs!.map((p) => (
              <PropertyCard
                key={p.id}
                property={p}
                isFavourited
                onToggleFavourite={async (id) => {
                  await apiClient.post(`/favourites/${id}/toggle`);
                  void queryClient.invalidateQueries({ queryKey: ['my-favourites'] });
                }}
                renderLink={(href, children, className) => <Link href={href} className={className}>{children}</Link>}
              />
            ))
          )}
        </div>
      )}

      {tab === 'searches' && (
        <div className="space-y-3">
          {(savedSearches || []).length === 0 ? (
            <EmptyState title="No saved searches" description="Save filters from the Search page to track matching properties." />
          ) : (
            savedSearches!.map((s) => (
              <Card key={s.id}>
                <CardContent className="flex items-center justify-between p-4">
                  <div>
                    <h3 className="text-sm font-bold">{s.name}</h3>
                    <p className="text-xs text-[#525252]">Alert frequency: {s.alertFrequency}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await apiClient.delete(`/favourites/saved-searches/${s.id}`);
                      void queryClient.invalidateQueries({ queryKey: ['my-saved-searches'] });
                    }}
                  >
                    <Trash2 className="h-4 w-4 text-[#991B1B]" />
                  </Button>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === 'enquiries' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Submitted Enquiries</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {(myEnquiries || []).map((eq) => (
                <div key={eq.id} className="rounded-lg border border-[#E5E5E5] p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between font-bold">
                    <span>{eq.listing?.title || 'Project / Consultant Enquiry'}</span>
                    <Badge tone="neutral">{eq.lead?.status || eq.enquiryType}</Badge>
                  </div>
                  <p className="text-[#525252]">{eq.message}</p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Messages</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {(conversations || []).map((conv) => (
                <div key={conv.id} className="rounded-lg border border-[#E5E5E5] p-3 space-y-2">
                  <div className="text-xs font-bold">{conv.subject || 'Property Conversation'}</div>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {conv.messages.map((m) => (
                      <div key={m.id} className="rounded bg-[#F7F7F8] p-2 text-xs">
                        <strong className="text-[#101010]">{m.sender.fullName}:</strong> {m.body}
                      </div>
                    ))}
                  </div>
                  <form
                    className="flex gap-2"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!replyText.trim()) return;
                      await apiClient.post(`/messages/conversations/${conv.id}`, { body: replyText });
                      setReplyText('');
                      void queryClient.invalidateQueries({ queryKey: ['my-conversations'] });
                    }}
                  >
                    <Input value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Write reply..." />
                    <Button type="submit" size="sm" variant="primary">Send</Button>
                  </form>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'visits' && (
        <div className="space-y-3">
          {(siteVisits || []).length === 0 ? (
            <EmptyState title="No site visits scheduled" description="Request a property tour from any listing detail page." />
          ) : (
            siteVisits!.map((v) => (
              <Card key={v.id}>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                  <div>
                    <p className="font-bold">{v.listing?.title || 'Scheduled Property Tour'}</p>
                    <p className="text-xs text-[#525252]">{new Date(v.scheduledAt).toLocaleString()}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone="info">{v.status}</Badge>
                    {v.status !== 'CANCELLED' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          await apiClient.patch(`/site-visits/${v.id}`, { status: 'CANCELLED' });
                          void queryClient.invalidateQueries({ queryKey: ['my-visits'] });
                        }}
                      >
                        Cancel Visit
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === 'listings' && (
        <div className="space-y-4">
          {(myListings || []).length === 0 ? (
            <EmptyState
              title="No listings posted yet"
              description="Create your first property listing as an owner, seller, or landlord."
              action={<Button variant="primary" onClick={() => setTab('create')}>Create Property Listing</Button>}
            />
          ) : (
            myListings!.map((item) => (
              <Card key={item.id}>
                <CardContent className="space-y-4 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="dark">{item.listingStatus}</Badge>
                        <Badge tone={item.verificationStatus === 'VERIFIED' ? 'success' : 'neutral'}>{item.verificationStatus}</Badge>
                        <span className="font-mono text-xs text-[#525252]">{item.referenceCode}</span>
                      </div>
                      <h3 className="mt-1.5 text-base font-bold">{item.title}</h3>
                      <p className="text-xs text-[#525252]">
                        {item.localityName}, {item.cityName} • {formatCurrencyAmount(item.price, item.currency, true)} • {item.viewCount} views
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {item.listingStatus === 'DRAFT' && (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={async () => {
                            await apiClient.post(`/properties/${item.id}/submit`);
                            void queryClient.invalidateQueries({ queryKey: ['my-listings'] });
                          }}
                        >
                          Submit for Moderation
                        </Button>
                      )}
                      {item.listingStatus === 'PUBLISHED' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            await apiClient.post(`/properties/${item.id}/pause`);
                            void queryClient.invalidateQueries({ queryKey: ['my-listings'] });
                          }}
                        >
                          Pause
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          await apiClient.post(`/properties/${item.id}/renew`);
                          void queryClient.invalidateQueries({ queryKey: ['my-listings'] });
                        }}
                      >
                        Renew 90d
                      </Button>
                      <Button
                        size="sm"
                        variant="dark"
                        onClick={() => setUploadListingId((prev) => (prev === item.id ? null : item.id))}
                      >
                        {uploadListingId === item.id ? 'Hide Uploads' : 'Media & Docs'}
                      </Button>
                    </div>
                  </div>
                  {uploadListingId === item.id && (
                    <MediaUploadDropzone
                      listingId={item.id}
                      client={apiClient}
                      onUploaded={() => void queryClient.invalidateQueries({ queryKey: ['my-listings'] })}
                    />
                  )}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === 'create' && (
        <Card>
          <CardHeader>
            <CardTitle>Guided Property Listing Creation</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createListingMut.mutate(true);
              }}
              className="grid grid-cols-1 gap-4 sm:grid-cols-2"
            >
              <div className="sm:col-span-2">
                <Label htmlFor="l-title">Listing Title</Label>
                <Input
                  id="l-title"
                  required
                  minLength={8}
                  value={listingForm.title}
                  onChange={(e) => setListingForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. Spacious 3 BHK Corner Apartment near Indiranagar Metro"
                />
              </div>
              <div>
                <Label htmlFor="l-purpose">Transaction Purpose</Label>
                <Select
                  id="l-purpose"
                  value={listingForm.purpose}
                  onChange={(e) => setListingForm((f) => ({ ...f, purpose: e.target.value }))}
                >
                  <option value="BUY">Sell / Buy</option>
                  <option value="RENT">Rent</option>
                  <option value="RESALE">Resale</option>
                  <option value="LEASE">Commercial Lease</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="l-cat">Category</Label>
                <Select
                  id="l-cat"
                  value={listingForm.category}
                  onChange={(e) => setListingForm((f) => ({ ...f, category: e.target.value }))}
                >
                  <option value="RESIDENTIAL">Residential</option>
                  <option value="COMMERCIAL">Commercial</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="l-state">State</Label>
                <Select
                  id="l-state"
                  value={listingForm.stateId}
                  onChange={(e) => {
                    const st = states.find((s) => s.id === e.target.value);
                    const ct = st?.cities[0];
                    setListingForm((f) => ({
                      ...f,
                      stateId: e.target.value,
                      cityId: ct?.id || '',
                      localityId: ct?.localities[0]?.id || '',
                    }));
                  }}
                >
                  {states.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="l-city">City</Label>
                <Select
                  id="l-city"
                  value={listingForm.cityId}
                  onChange={(e) => {
                    const ct = cities.find((c) => c.id === e.target.value);
                    setListingForm((f) => ({
                      ...f,
                      cityId: e.target.value,
                      localityId: ct?.localities[0]?.id || '',
                    }));
                  }}
                >
                  {cities.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="l-locality">Locality</Label>
                <Select
                  id="l-locality"
                  value={listingForm.localityId}
                  onChange={(e) => setListingForm((f) => ({ ...f, localityId: e.target.value }))}
                >
                  {localities.map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="l-pin">Postal / PIN Code</Label>
                <Input
                  id="l-pin"
                  required
                  value={listingForm.postalCode}
                  onChange={(e) => setListingForm((f) => ({ ...f, postalCode: e.target.value }))}
                />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="l-addr">Street / Building Address</Label>
                <Input
                  id="l-addr"
                  required
                  value={listingForm.addressLine}
                  onChange={(e) => setListingForm((f) => ({ ...f, addressLine: e.target.value }))}
                />
              </div>
              <div>
                <Label htmlFor="l-price">Asking Price / Monthly Rent (INR)</Label>
                <Input
                  id="l-price"
                  type="number"
                  required
                  value={listingForm.price}
                  onChange={(e) => setListingForm((f) => ({ ...f, price: Number(e.target.value) || 0 }))}
                />
              </div>
              <div>
                <Label htmlFor="l-area">Built-Up Area (sq.ft)</Label>
                <Input
                  id="l-area"
                  type="number"
                  value={listingForm.builtUpAreaSqFt}
                  onChange={(e) => setListingForm((f) => ({ ...f, builtUpAreaSqFt: Number(e.target.value) || 0 }))}
                />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="l-desc">Detailed Description (min 30 chars)</Label>
                <Textarea
                  id="l-desc"
                  required
                  minLength={30}
                  value={listingForm.description}
                  onChange={(e) => setListingForm((f) => ({ ...f, description: e.target.value }))}
                />
              </div>
              <div className="sm:col-span-2 flex flex-wrap gap-3 pt-2">
                <Button type="button" variant="outline" onClick={() => createListingMut.mutate(false)}>
                  Save as Draft
                </Button>
                <Button type="submit" variant="primary" loading={createListingMut.isPending}>
                  Create & Submit for Moderation
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {tab === 'security' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="lg:col-span-2">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>Email & Mobile Verification (OTP)</CardTitle>
                <div className="flex flex-wrap gap-2">
                  <Badge tone={user.emailVerified ? 'success' : 'warning'}>
                    Email: {user.emailVerified ? 'VERIFIED' : 'PENDING'}
                  </Badge>
                  <Badge tone={user.phoneVerified ? 'success' : 'neutral'}>
                    Mobile: {user.phoneVerified ? 'VERIFIED' : 'UNVERIFIED'}
                  </Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#525252]">
                  Email OTP Verification (Free Nodemailer)
                </h4>
                {user.emailVerified ? (
                  <div className="rounded-lg border border-[#BBF7D0] bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">
                    {user.email} is verified.
                  </div>
                ) : (
                  <EmailOtpForm
                    purpose="EMAIL_VERIFICATION"
                    defaultEmail={user.email}
                    lockEmail
                    onVerified={async () => {
                      if (!accessToken) return;
                      const me = await apiClient.get<AuthUserSession>('/auth/me');
                      setSession(accessToken, me.data);
                    }}
                  />
                )}
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#525252]">
                  Mobile OTP Verification (MSG91)
                </h4>
                {user.phoneVerified ? (
                  <div className="rounded-lg border border-[#BBF7D0] bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">
                    {user.phone || 'Your mobile number'} is verified.
                  </div>
                ) : (
                  <Msg91OtpWidgetPanel
                    purpose="PHONE_VERIFICATION"
                    defaultPhone={user.phone || ''}
                    onVerified={(res) => {
                      if (res.user && accessToken) {
                        setSession(accessToken, res.user);
                      }
                    }}
                  />
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Active Device Sessions</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {(sessions || []).map((s) => (
                <div key={s.id} className="flex items-center justify-between rounded-lg border border-[#E5E5E5] p-3 text-xs">
                  <div>
                    <p className="font-bold">{s.deviceLabel || 'Browser Session'}</p>
                    <p className="text-[#525252]">IP: {s.ipAddress || 'Local'} • Expires {new Date(s.expiresAt).toLocaleDateString()}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      await apiClient.delete(`/auth/sessions/${s.id}`);
                      void queryClient.invalidateQueries({ queryKey: ['my-sessions'] });
                    }}
                  >
                    Revoke
                  </Button>
                </div>
              ))}
              <div className="pt-2">
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={async () => {
                    await apiClient.post('/auth/logout');
                    setSession(null, null);
                  }}
                >
                  Sign Out Current Session
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Two-Factor Authentication (TOTP)</CardTitle></CardHeader>
            <CardContent className="space-y-4 text-xs">
              <p className="text-[#525252]">
                Status: <Badge tone={user.twoFactorEnabled ? 'success' : 'neutral'}>{user.twoFactorEnabled ? 'ENABLED' : 'DISABLED'}</Badge>
              </p>
              {securityMsg.ok && <div className="rounded bg-[#DCFCE7] p-2.5 font-semibold text-[#14532D]">{securityMsg.ok}</div>}
              {securityMsg.err && <div className="rounded bg-[#FEF2F2] p-2.5 font-semibold text-[#991B1B]">{securityMsg.err}</div>}
              {!user.twoFactorEnabled && (
                <div className="space-y-3">
                  <Button
                    size="sm"
                    variant="dark"
                    onClick={async () => {
                      setSecurityMsg({});
                      const res = await apiClient.post<{ secret: string; otpauthUri: string }>('/auth/2fa/setup');
                      setTwoFaSetup(res.data);
                    }}
                  >
                    Generate Authenticator Secret
                  </Button>
                  {twoFaSetup && (
                    <div className="space-y-2 rounded-lg border border-[#E5E5E5] bg-[#F7F7F8] p-3">
                      <p className="font-bold">Base32 Secret: <code className="text-[#991B1B]">{twoFaSetup.secret}</code></p>
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          setSecurityMsg({});
                          try {
                            await apiClient.post('/auth/2fa/enable', { code: twoFaCode });
                            setSecurityMsg({ ok: '2FA enabled successfully for your account.' });
                            setTwoFaSetup(null);
                            setTwoFaCode('');
                          } catch (err) {
                            setSecurityMsg({ err: err instanceof Error ? err.message : 'Invalid TOTP code' });
                          }
                        }}
                        className="flex gap-2"
                      >
                        <Input value={twoFaCode} onChange={(e) => setTwoFaCode(e.target.value)} placeholder="Enter 6-digit code" required />
                        <Button type="submit" size="sm" variant="primary">Verify & Enable</Button>
                      </form>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </main>
  );
}

export default function DashboardPage() {
  return (
    <React.Suspense fallback={<div className="mx-auto max-w-7xl p-8"><Skeleton className="h-96 w-full" /></div>}>
      <DashboardInner />
    </React.Suspense>
  );
}
