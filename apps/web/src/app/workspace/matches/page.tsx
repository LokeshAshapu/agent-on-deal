'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Check, GitCompare, Handshake, Lock, Send, X } from 'lucide-react';
import { formatCurrencyAmount } from '@aod/design-system';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  Label,
  ScoreMeterBar,
  SegmentedTabs,
  Select,
  Skeleton,
  buttonVariants,
} from '@aod/ui';
import { formatEnumLabel, statusBadgeTone } from '@/components/core/status-helpers';
import { businessApi, useBusinessStore } from '@/lib/business-store';

export default function BusinessMatchesPage() {
  const { user, accessToken } = useBusinessStore();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = React.useState<'DISCOVER' | 'COLLABORATIONS'>('DISCOVER');
  const [discoverDirection, setDiscoverDirection] = React.useState<'FOR_REQUIREMENT' | 'FOR_INVENTORY'>(
    'FOR_REQUIREMENT',
  );
  const [selectedReqId, setSelectedReqId] = React.useState('');
  const [selectedInvId, setSelectedInvId] = React.useState('');
  const [requestNote, setRequestNote] = React.useState('');
  const [searchPlace, setSearchPlace] = React.useState('');
  const [propertyTypeFilter, setPropertyTypeFilter] = React.useState('ALL');
  const [minRatingFilter, setMinRatingFilter] = React.useState('0');
  const [verifiedOnly, setVerifiedOnly] = React.useState(false);
  const [sortBy, setSortBy] = React.useState<'NEAREST' | 'SCORE' | 'RATING' | 'PRICE_ASC' | 'PRICE_DESC'>('NEAREST');
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const [hasExplicitDirectionParam, setHasExplicitDirectionParam] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const reqParam = params.get('requirementId');
    const invParam = params.get('inventoryId');
    const tabParam = params.get('tab');
    if (reqParam) {
      setHasExplicitDirectionParam(true);
      setDiscoverDirection('FOR_REQUIREMENT');
      setSelectedReqId(reqParam);
      setActiveTab('DISCOVER');
    } else if (invParam) {
      setHasExplicitDirectionParam(true);
      setDiscoverDirection('FOR_INVENTORY');
      setSelectedInvId(invParam);
      setActiveTab('DISCOVER');
    } else if (tabParam === 'collaborations') {
      setActiveTab('COLLABORATIONS');
    }
  }, []);

  const myInventoryQuery = useQuery({
    queryKey: ['core-inventory-mine', user?.id],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.inventory.listMine()).data,
  });

  const myRequirementsQuery = useQuery({
    queryKey: ['core-requirements-mine', user?.id],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.requirements.listMine()).data,
  });

  React.useEffect(() => {
    if (!selectedReqId && (myRequirementsQuery.data?.length ?? 0) > 0) {
      setSelectedReqId(myRequirementsQuery.data?.[0]?.id ?? '');
    }
  }, [myRequirementsQuery.data, selectedReqId]);

  React.useEffect(() => {
    if (!selectedInvId && (myInventoryQuery.data?.length ?? 0) > 0) {
      setSelectedInvId(myInventoryQuery.data?.[0]?.id ?? '');
    }
  }, [myInventoryQuery.data, selectedInvId]);

  React.useEffect(() => {
    if (hasExplicitDirectionParam) return;
    if (myInventoryQuery.isSuccess && myRequirementsQuery.isSuccess) {
      const hasInv = (myInventoryQuery.data?.length ?? 0) > 0;
      const hasReq = (myRequirementsQuery.data?.length ?? 0) > 0;
      if (hasInv && !hasReq) {
        setDiscoverDirection('FOR_INVENTORY');
      }
    }
  }, [hasExplicitDirectionParam, myInventoryQuery.isSuccess, myInventoryQuery.data, myRequirementsQuery.isSuccess, myRequirementsQuery.data]);

  const opportunitiesForReqQuery = useQuery({
    queryKey: ['core-matching-for-req', selectedReqId],
    enabled: Boolean(user && accessToken && discoverDirection === 'FOR_REQUIREMENT' && selectedReqId),
    queryFn: async () => (await businessApi.core.matching.forRequirement(selectedReqId)).data,
  });

  const opportunitiesForInvQuery = useQuery({
    queryKey: ['core-matching-for-inv', selectedInvId],
    enabled: Boolean(user && accessToken && discoverDirection === 'FOR_INVENTORY' && selectedInvId),
    queryFn: async () => (await businessApi.core.matching.forInventory(selectedInvId)).data,
  });

  const collaborationsQuery = useQuery({
    queryKey: ['core-collaborations-mine', user?.id],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.collaborations.listMine()).data,
  });

  const requestMutation = useMutation({
    mutationFn: async ({ inventoryId, requirementId }: { inventoryId: string; requirementId: string }) =>
      (
        await businessApi.core.matching.requestCollaboration({
          inventoryId,
          requirementId,
          ...(requestNote.trim() ? { note: requestNote.trim() } : {}),
        })
      ).data,
    onSuccess: () => {
      setErrorMessage(null);
      setRequestNote('');
      setStatusMessage(
        'Collaboration request sent. Partner contact stays locked until acceptance.',
      );
      setActiveTab('COLLABORATIONS');
      void queryClient.invalidateQueries({ queryKey: ['core-collaborations-mine'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
    },
    onError: (err) => {
      setStatusMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Unable to create collaboration request');
    },
  });

  const respondMutation = useMutation({
    mutationFn: async ({ matchId, decision }: { matchId: string; decision: 'ACCEPT' | 'DECLINE' }) =>
      (
        await businessApi.core.collaborations.respondToMatch(matchId, {
          decision,
          note: decision === 'ACCEPT' ? 'Accepted for B2B collaboration' : 'Declined match',
        })
      ).data,
    onSuccess: (res) => {
      setErrorMessage(null);
      setStatusMessage(
        res.match.status === 'STAGE2_ACCEPTED'
          ? 'Collaboration unlocked: verified partner contact and B2B chat are now enabled.'
          : 'Match request declined cleanly.',
      );
      void queryClient.invalidateQueries({ queryKey: ['core-collaborations-mine'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['core-notifications-unread-summary'] });
    },
    onError: (err) => {
      setStatusMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Unable to respond to match');
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async (matchId: string) =>
      (await businessApi.core.collaborations.cancelMatch(matchId, { reason: 'Cancelled by requesting agent' })).data,
    onSuccess: () => {
      setErrorMessage(null);
      setStatusMessage('Pending collaboration request cancelled.');
      void queryClient.invalidateQueries({ queryKey: ['core-collaborations-mine'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
    },
    onError: (err) => {
      setStatusMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Unable to cancel match request');
    },
  });

  const rawReqOpps = opportunitiesForReqQuery.data ?? [];
  const rawInvOpps = opportunitiesForInvQuery.data ?? [];

  const reqOpps = React.useMemo(() => {
    const q = searchPlace.trim().toLowerCase();
    const minR = Number(minRatingFilter) || 0;
    const filtered = rawReqOpps.filter((opp) => {
      if (propertyTypeFilter !== 'ALL' && opp.inventoryStage1.propertyType !== propertyTypeFilter) return false;
      if (verifiedOnly && opp.agentPreview?.verificationStatus !== 'VERIFIED') return false;
      if (minR > 0 && (opp.agentPreview?.averageRating ?? 0) < minR) return false;
      if (q) {
        const hay = `${opp.inventoryStage1.title} ${opp.inventoryStage1.summary} ${opp.inventoryStage1.approxAreaLabel} ${opp.inventoryStage1.propertyType} ${opp.agentPreview?.fullName ?? ''} ${opp.agentPreview?.generalServiceLocation ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (sortBy === 'NEAREST') {
        const da = a.distanceKm ?? Number.POSITIVE_INFINITY;
        const db = b.distanceKm ?? Number.POSITIVE_INFINITY;
        if (da !== db) return da - db;
        return b.matchScore - a.matchScore;
      }
      if (sortBy === 'RATING') {
        const ra = a.agentPreview?.averageRating ?? -1;
        const rb = b.agentPreview?.averageRating ?? -1;
        if (ra !== rb) return rb - ra;
        return b.matchScore - a.matchScore;
      }
      if (sortBy === 'PRICE_ASC') return Number(a.inventoryStage1.askingPrice) - Number(b.inventoryStage1.askingPrice);
      if (sortBy === 'PRICE_DESC') return Number(b.inventoryStage1.askingPrice) - Number(a.inventoryStage1.askingPrice);
      return b.matchScore - a.matchScore;
    });
  }, [rawReqOpps, searchPlace, propertyTypeFilter, minRatingFilter, verifiedOnly, sortBy]);

  const invOpps = React.useMemo(() => {
    const q = searchPlace.trim().toLowerCase();
    const minR = Number(minRatingFilter) || 0;
    const filtered = rawInvOpps.filter((opp) => {
      if (propertyTypeFilter !== 'ALL' && opp.requirementStage1.propertyType !== propertyTypeFilter) return false;
      if (verifiedOnly && opp.agentPreview?.verificationStatus !== 'VERIFIED') return false;
      if (minR > 0 && (opp.agentPreview?.averageRating ?? 0) < minR) return false;
      if (q) {
        const locs = opp.requirementStage1.preferredLocalities.map((l) => l.name).join(' ');
        const hay = `${opp.requirementStage1.title} ${opp.requirementStage1.summary} ${opp.requirementStage1.city?.name ?? ''} ${locs} ${opp.requirementStage1.propertyType} ${opp.agentPreview?.fullName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (sortBy === 'NEAREST') {
        const da = a.distanceKm ?? Number.POSITIVE_INFINITY;
        const db = b.distanceKm ?? Number.POSITIVE_INFINITY;
        if (da !== db) return da - db;
        return b.matchScore - a.matchScore;
      }
      if (sortBy === 'RATING') {
        const ra = a.agentPreview?.averageRating ?? -1;
        const rb = b.agentPreview?.averageRating ?? -1;
        if (ra !== rb) return rb - ra;
        return b.matchScore - a.matchScore;
      }
      if (sortBy === 'PRICE_ASC') return Number(a.requirementStage1.budgetMax) - Number(b.requirementStage1.budgetMax);
      if (sortBy === 'PRICE_DESC') return Number(b.requirementStage1.budgetMax) - Number(a.requirementStage1.budgetMax);
      return b.matchScore - a.matchScore;
    });
  }, [rawInvOpps, searchPlace, propertyTypeFilter, minRatingFilter, verifiedOnly, sortBy]);

  const matchRows = collaborationsQuery.data?.matches ?? [];
  const awaitingCount = matchRows.filter((m) => m.awaitingMyResponse).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-[#DC2626]">
            Workspace / Intelligent B2B Property Matching
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#101010]">Agent Matches & Collaborations</h1>
          <p className="mt-1 text-xs text-[#525252]">
            Discovery shows anonymized commercial compatibility. Accepting a match unlocks partner contact;
            confidential property details remain protected until approved.
          </p>
        </div>
        <SegmentedTabs
          value={activeTab}
          onChange={(v) => setActiveTab(v as 'DISCOVER' | 'COLLABORATIONS')}
          items={[
            { id: 'DISCOVER', label: 'Opportunity Discovery' },
            { id: 'COLLABORATIONS', label: `Collaborations (${matchRows.length})` },
          ]}
        />
      </div>

      {statusMessage ? (
        <div className="mb-4 rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] p-3 text-xs text-[#15803D]" role="status">
          {statusMessage}
        </div>
      ) : null}

      {errorMessage ? (
        <div className="mb-4 rounded-lg border border-[#FECACA] bg-[#FEE2E2] p-3 text-xs text-[#991B1B]" role="alert">
          {errorMessage}
        </div>
      ) : null}

      {activeTab === 'DISCOVER' ? (
        <div className="space-y-6">
          <Card>
            <CardContent className="flex flex-col gap-4 p-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="space-y-1.5">
                <Label>Match Mode</Label>
                <SegmentedTabs
                  size="sm"
                  tone="dark"
                  value={discoverDirection}
                  onChange={(val) => {
                    setDiscoverDirection(val as 'FOR_REQUIREMENT' | 'FOR_INVENTORY');
                    setPropertyTypeFilter('ALL');
                  }}
                  items={[
                    { id: 'FOR_INVENTORY', label: `My Sell Inventory (${myInventoryQuery.data?.length ?? 0})` },
                    { id: 'FOR_REQUIREMENT', label: `My Buyer Requirements (${myRequirementsQuery.data?.length ?? 0})` },
                  ]}
                />
              </div>
              <div className="w-full lg:max-w-md">
                {discoverDirection === 'FOR_INVENTORY' ? (
                  <>
                    <Label htmlFor="match-select-inv">Select Your Sell Inventory Mandate</Label>
                    <Select
                      id="match-select-inv"
                      value={selectedInvId}
                      onChange={(e) => {
                        setSelectedInvId(e.target.value);
                        setPropertyTypeFilter('ALL');
                      }}
                    >
                      {(myInventoryQuery.data ?? []).length === 0 ? (
                        <option value="">No Sell Inventory found</option>
                      ) : (
                        (myInventoryQuery.data ?? []).map((inv) => (
                          <option key={inv.id} value={inv.id}>
                            {inv.title} ({inv.city?.name || inv.approxAreaLabel})
                          </option>
                        ))
                      )}
                    </Select>
                  </>
                ) : (
                  <>
                    <Label htmlFor="match-select-req">Select Your Buyer Requirement</Label>
                    <Select
                      id="match-select-req"
                      value={selectedReqId}
                      onChange={(e) => {
                        setSelectedReqId(e.target.value);
                        setPropertyTypeFilter('ALL');
                      }}
                    >
                      {(myRequirementsQuery.data ?? []).length === 0 ? (
                        <option value="">No Buyer Requirements found</option>
                      ) : (
                        (myRequirementsQuery.data ?? []).map((req) => (
                          <option key={req.id} value={req.id}>
                            {req.title} ({req.city?.name || 'City'})
                          </option>
                        ))
                      )}
                    </Select>
                  </>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5 sm:items-end">
              <div className="lg:col-span-2">
                <Label htmlFor="match-search-place">Search Property or Place</Label>
                <Input
                  id="match-search-place"
                  value={searchPlace}
                  onChange={(e) => setSearchPlace(e.target.value)}
                  placeholder="Search apartments, villas, Indiranagar, Mumbai..."
                />
              </div>
              <div>
                <Label htmlFor="match-type-filter">Property Type</Label>
                <Select
                  id="match-type-filter"
                  value={propertyTypeFilter}
                  onChange={(e) => setPropertyTypeFilter(e.target.value)}
                >
                  <option value="ALL">All Types</option>
                  <option value="APARTMENT">Apartment</option>
                  <option value="VILLA">Villa</option>
                  <option value="INDEPENDENT_HOUSE">Independent House</option>
                  <option value="PLOT">Plot / Land</option>
                  <option value="OFFICE_SPACE">Office Space</option>
                  <option value="COMMERCIAL">Commercial</option>
                  <option value="SHOP">Shop</option>
                  <option value="WAREHOUSE">Warehouse</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="match-rating-filter">Agent Rating</Label>
                <Select
                  id="match-rating-filter"
                  value={minRatingFilter}
                  onChange={(e) => setMinRatingFilter(e.target.value)}
                >
                  <option value="0">Any Rating</option>
                  <option value="4.5">4.5+ ★</option>
                  <option value="4">4.0+ ★</option>
                  <option value="3">3.0+ ★</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="match-sort-by">Sort Results</Label>
                <Select
                  id="match-sort-by"
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(e.target.value as 'NEAREST' | 'SCORE' | 'RATING' | 'PRICE_ASC' | 'PRICE_DESC')
                  }
                >
                  <option value="NEAREST">Nearest First</option>
                  <option value="SCORE">Highest Match Score</option>
                  <option value="RATING">Highest Rated Agent</option>
                  <option value="PRICE_ASC">Price: Low to High</option>
                  <option value="PRICE_DESC">Price: High to Low</option>
                </Select>
              </div>
              <div className="sm:col-span-2 lg:col-span-5 flex items-center gap-2 pt-1">
                <input
                  id="match-verified-only"
                  type="checkbox"
                  checked={verifiedOnly}
                  onChange={(e) => setVerifiedOnly(e.target.checked)}
                  className="h-4 w-4 rounded border-[#D4D4D4] accent-[#DC2626]"
                />
                <label htmlFor="match-verified-only" className="text-xs font-medium text-[#262626]">
                  Verified Agents Only
                </label>
              </div>
            </CardContent>
          </Card>

          {discoverDirection === 'FOR_REQUIREMENT' ? (
            !selectedReqId ? (
              <EmptyState
                icon={<GitCompare className="h-8 w-8 text-[#991B1B]" />}
                title="Create or Select a Buyer Requirement"
                description="Once you have an active requirement, compatible Clean Core inventory appears here with match explanations."
                action={
                  <Link href="/workspace/requirements">
                    <Button size="sm">Open Buyer Requirements</Button>
                  </Link>
                }
              />
            ) : opportunitiesForReqQuery.isLoading ? (
              <Skeleton className="h-44 w-full" />
            ) : reqOpps.length === 0 ? (
              <EmptyState
                title="No Matches Found Yet"
                description="No open partner inventory matches this requirement's city, budget band, and purpose right now."
              />
            ) : (
              <div className="space-y-4">
                <div className="rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] p-3 text-xs font-semibold text-[#14532D]">
                  You have found <strong>{reqOpps.length}</strong> matching{' '}
                  {reqOpps.length === 1 ? 'agent' : 'agents'}. Connect with them to discuss opportunities.
                </div>
                {reqOpps.map((opp) => (
                  <Card key={opp.inventoryStage1.id}>
                    <CardContent className="space-y-3 p-5">
                      {opp.agentPreview ? (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E6E6E6] bg-[#FAFAFA] p-3">
                          <div className="flex items-center gap-3">
                            {opp.agentPreview.avatarUrl ? (
                              <img
                                src={opp.agentPreview.avatarUrl}
                                alt={opp.agentPreview.fullName}
                                className="h-9 w-9 rounded-full object-cover border border-[#E5E5E5]"
                              />
                            ) : (
                              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#181818] text-xs font-bold text-white">
                                {opp.agentPreview.fullName.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold text-[#181818]">
                                  {opp.agentPreview.fullName}
                                </span>
                                <Badge tone="success">
                                  {formatEnumLabel(opp.agentPreview.verificationStatus)}
                                </Badge>
                                {opp.distanceKm != null ? (
                                  <Badge tone="neutral">
                                    {opp.distanceKm === 0 ? 'Same Locality' : `~${opp.distanceKm} km away`}
                                  </Badge>
                                ) : null}
                              </div>
                              <p className="text-[11px] text-[#525252]">
                                {opp.agentPreview.generalServiceLocation}
                                {opp.agentPreview.experienceYears > 0
                                  ? ` · ${opp.agentPreview.experienceYears} yrs exp`
                                  : ''}
                                {opp.agentPreview.averageRating != null
                                  ? ` · ★ ${opp.agentPreview.averageRating}`
                                  : ''}
                                {` · ${opp.agentPreview.verifiedCompletedDealsCount} verified deal(s)`}
                              </p>
                            </div>
                          </div>
                          <Link
                            href={`/workspace/directory/${opp.agentPreview.userId}`}
                            className={buttonVariants({ size: 'sm', variant: 'outline' })}
                          >
                            View Partner Profile
                          </Link>
                        </div>
                      ) : null}
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                        <div className="flex flex-col sm:flex-row items-start gap-3.5 min-w-0 flex-1 w-full">
                          {opp.inventoryStage1.media?.[0]?.url ? (
                            <img
                              src={opp.inventoryStage1.media[0].url}
                              alt={opp.inventoryStage1.media[0].caption || opp.inventoryStage1.title}
                              className="h-40 w-full sm:h-20 sm:w-24 shrink-0 rounded-xl border border-[#E6E6E6] object-cover bg-[#F7F7F8]"
                            />
                          ) : (
                            <div className="flex h-36 w-full sm:h-20 sm:w-24 shrink-0 flex-col items-center justify-center rounded-xl border border-dashed border-[#D4D4D4] bg-[#F7F7F8] text-[#737373]">
                              <Building2 className="h-6 w-6" />
                              <span className="mt-1 text-[10px] font-medium">Mandate</span>
                            </div>
                          )}
                          <div className="space-y-1 min-w-0 w-full">
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="text-base font-bold text-[#181818]">
                                {opp.inventoryStage1.title}
                              </h2>
                              {(() => {
                                const existing = matchRows.find(
                                  (m) => m.inventory.id === opp.inventoryStage1.id && m.requirement.id === selectedReqId,
                                );
                                if (existing?.collaboration?.currentDisclosureStage === 'STAGE_3_FULL_DISCLOSURE') {
                                  return <Badge tone="success">Full Details Unlocked</Badge>;
                                }
                                if (existing?.status === 'STAGE2_ACCEPTED' || existing?.collaboration) {
                                  return <Badge tone="success">Partner Connected</Badge>;
                                }
                                if (existing?.status === 'REQUESTED') {
                                  return <Badge tone="warning">Request Sent (Pending)</Badge>;
                                }
                                return <Badge tone="warning">Match Found</Badge>;
                              })()}
                            </div>
                            <p className="text-xs text-[#616161]">
                              {opp.inventoryStage1.approxAreaLabel} ·{' '}
                              {formatEnumLabel(opp.inventoryStage1.propertyType)} ·{' '}
                              {formatEnumLabel(opp.inventoryStage1.purpose)}
                            </p>
                            <p className="text-xs text-[#616161]">{opp.inventoryStage1.summary}</p>
                          </div>
                        </div>
                        <div className="w-full sm:w-48 space-y-2 text-left sm:text-right shrink-0">
                          <p className="text-base font-bold text-[#181818]">
                            {formatCurrencyAmount(
                              opp.inventoryStage1.askingPrice,
                              opp.inventoryStage1.currency,
                            )}
                          </p>
                          <ScoreMeterBar label="Compatibility" score={opp.matchScore} />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {opp.matchReasons.map((reason) => (
                          <Badge key={reason} tone="success">
                            {reason}
                          </Badge>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E6E6E6] pt-3 text-xs">
                        <span className="inline-flex items-center gap-1.5 text-[#616161]">
                          <Lock className="h-3.5 w-3.5 text-[#991B1B]" /> Exact address, unit, GPS &amp; seller details
                          remain protected until approved.
                        </span>
                        {(() => {
                          const existing = matchRows.find(
                            (m) => m.inventory.id === opp.inventoryStage1.id && m.requirement.id === selectedReqId,
                          );
                          if (existing?.collaboration) {
                            return (
                              <Link
                                href={`/workspace/collaborations/${existing.collaboration.id}`}
                                className={buttonVariants({ size: 'sm', variant: 'primary' })}
                              >
                                Request / View Full Details
                              </Link>
                            );
                          }
                          if (existing?.status === 'REQUESTED') {
                            return (
                              <div className="flex items-center gap-2">
                                <Badge tone="warning">Request Sent (Pending)</Badge>
                                <Button size="sm" variant="outline" onClick={() => setActiveTab('COLLABORATIONS')}>
                                  View Request
                                </Button>
                              </div>
                            );
                          }
                          return (
                            <Button
                              size="sm"
                              disabled={requestMutation.isPending}
                              onClick={() =>
                                requestMutation.mutate({
                                  inventoryId: opp.inventoryStage1.id,
                                  requirementId: selectedReqId,
                                })
                              }
                            >
                              <Send className="mr-1.5 h-3.5 w-3.5" /> Request Full Details &amp; Collaborate
                            </Button>
                          );
                        })()}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )
          ) : !selectedInvId ? (
            <EmptyState
              icon={<GitCompare className="h-8 w-8 text-[#991B1B]" />}
              title="Create or Select Sell Inventory"
              description="Publish an approved Clean Core property mandate to discover matching buyer briefs."
              action={
                <Link href="/workspace/inventory">
                  <Button size="sm">Open Sell Inventory</Button>
                </Link>
              }
            />
          ) : opportunitiesForInvQuery.isLoading ? (
            <Skeleton className="h-44 w-full" />
          ) : invOpps.length === 0 ? (
            <EmptyState
              title="No Matching Buyer Briefs Found Yet"
              description="No open partner buyer requirements match this mandate yet."
            />
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] p-3 text-xs font-semibold text-[#14532D]">
                You have found <strong>{invOpps.length}</strong> matching{' '}
                {invOpps.length === 1 ? 'agent' : 'agents'}. Connect with them to discuss opportunities.
              </div>
              {invOpps.map((opp) => (
                <Card key={opp.requirementStage1.id}>
                  <CardContent className="space-y-3 p-5">
                    {opp.agentPreview ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E6E6E6] bg-[#FAFAFA] p-3">
                        <div className="flex items-center gap-3">
                          {opp.agentPreview.avatarUrl ? (
                            <img
                              src={opp.agentPreview.avatarUrl}
                              alt={opp.agentPreview.fullName}
                              className="h-9 w-9 rounded-full object-cover border border-[#E5E5E5]"
                            />
                          ) : (
                            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#181818] text-xs font-bold text-white">
                              {opp.agentPreview.fullName.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold text-[#181818]">
                                {opp.agentPreview.fullName}
                              </span>
                              <Badge tone="success">
                                {formatEnumLabel(opp.agentPreview.verificationStatus)}
                              </Badge>
                              {opp.distanceKm != null ? (
                                <Badge tone="neutral">
                                  {opp.distanceKm === 0 ? 'Same Locality' : `~${opp.distanceKm} km away`}
                                </Badge>
                              ) : null}
                            </div>
                            <p className="text-[11px] text-[#525252]">
                              {opp.agentPreview.generalServiceLocation}
                              {opp.agentPreview.experienceYears > 0
                                ? ` · ${opp.agentPreview.experienceYears} yrs exp`
                                : ''}
                              {opp.agentPreview.averageRating != null
                                ? ` · ★ ${opp.agentPreview.averageRating}`
                                : ''}
                              {` · ${opp.agentPreview.verifiedCompletedDealsCount} verified deal(s)`}
                            </p>
                            {opp.agentPreview.specialisations?.length > 0 ? (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {opp.agentPreview.specialisations.slice(0, 3).map((spec) => (
                                  <Badge key={spec} tone="neutral">
                                    {spec}
                                  </Badge>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        </div>
                        <Link
                          href={`/workspace/directory/${opp.agentPreview.userId}`}
                          className={buttonVariants({ size: 'sm', variant: 'outline' })}
                        >
                          View Partner Profile
                        </Link>
                      </div>
                    ) : null}
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-bold text-[#181818]">
                            {opp.requirementStage1.title}
                          </h2>
                          <Badge tone="warning">Discovery · Buyer &amp; Agent Protected</Badge>
                        </div>
                        <p className="text-xs text-[#616161]">
                          {opp.requirementStage1.city?.name || 'City'} ·{' '}
                          {opp.requirementStage1.preferredLocalities.map((l) => l.name).join(', ')}
                        </p>
                        <p className="text-xs text-[#616161]">{opp.requirementStage1.summary}</p>
                      </div>
                      <div className="w-full sm:w-52 space-y-2 text-left sm:text-right shrink-0">
                        <p className="text-sm font-bold text-[#181818]">
                          {formatCurrencyAmount(
                            opp.requirementStage1.budgetMin,
                            opp.requirementStage1.currency,
                          )}{' '}
                          –{' '}
                          {formatCurrencyAmount(
                            opp.requirementStage1.budgetMax,
                            opp.requirementStage1.currency,
                          )}
                        </p>
                        <ScoreMeterBar label="Compatibility" score={opp.matchScore} />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {opp.matchReasons.map((reason) => (
                        <Badge key={reason} tone="success">
                          {reason}
                        </Badge>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E6E6E6] pt-3 text-xs">
                      <span className="inline-flex items-center gap-1.5 text-[#616161]">
                        <Lock className="h-3.5 w-3.5 text-[#991B1B]" /> End-buyer identity never disclosed.
                      </span>
                      <Button
                        size="sm"
                        disabled={requestMutation.isPending}
                        onClick={() =>
                          requestMutation.mutate({
                            inventoryId: selectedInvId,
                            requirementId: opp.requirementStage1.id,
                          })
                        }
                      >
                        <Send className="mr-1.5 h-3.5 w-3.5" /> Propose Mandate Match
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {awaitingCount > 0 ? (
            <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
              You have <strong>{awaitingCount}</strong> incoming collaboration request(s) awaiting your decision.
            </div>
          ) : null}

          {collaborationsQuery.isLoading ? (
            <Skeleton className="h-44 w-full" />
          ) : matchRows.length === 0 ? (
            <EmptyState
              icon={<Handshake className="h-8 w-8 text-[#991B1B]" />}
              title="No Match Requests or Collaborations Yet"
              description="Discover compatible opportunities and initiate an agent-to-agent collaboration request."
              action={
                <Button size="sm" onClick={() => setActiveTab('DISCOVER')}>
                  Discover Opportunities
                </Button>
              }
            />
          ) : (
            matchRows.map((m) => {
              const isInventoryUnavailable =
                m.inventory.status !== 'OPEN_FOR_MATCHING' && m.inventory.status !== 'VERIFIED';
              return (
              <Card key={m.id}>
                <CardContent className="space-y-3 p-5">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                    <div className="flex flex-col sm:flex-row items-start gap-3.5 min-w-0 flex-1 w-full">
                      {m.inventory.media?.[0]?.url ? (
                        <img
                          src={m.inventory.media[0].url}
                          alt={m.inventory.media[0].caption || m.inventory.title}
                          className="h-40 w-full sm:h-20 sm:w-24 shrink-0 rounded-xl border border-[#E6E6E6] object-cover bg-[#F7F7F8]"
                        />
                      ) : (
                        <div className="flex h-36 w-full sm:h-20 sm:w-24 shrink-0 flex-col items-center justify-center rounded-xl border border-dashed border-[#D4D4D4] bg-[#F7F7F8] text-[#737373]">
                          <Building2 className="h-6 w-6" />
                          <span className="mt-1 text-[10px] font-medium">Mandate</span>
                        </div>
                      )}
                      <div className="space-y-1 min-w-0 w-full">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={statusBadgeTone(m.status)}>{formatEnumLabel(m.status)}</Badge>
                          {isInventoryUnavailable ? (
                            <Badge tone="warning">Property {formatEnumLabel(m.inventory.status)}</Badge>
                          ) : (
                            <Badge tone="neutral">
                              {m.collaboration?.currentDisclosureStage === 'STAGE_3_FULL_DISCLOSURE'
                                ? 'Full Details Unlocked'
                                : m.status === 'STAGE2_ACCEPTED'
                                  ? 'Partner Connected'
                                  : 'Awaiting Acceptance'}
                            </Badge>
                          )}
                          <Badge tone="neutral">Score {m.matchScore}%</Badge>
                          {m.awaitingMyResponse && !isInventoryUnavailable ? (
                            <Badge tone="red">Awaiting Your Response</Badge>
                          ) : null}
                          {m.status === 'REQUESTED' && m.expiresAt && !isInventoryUnavailable ? (
                            <Badge tone="warning">
                              Expires {new Date(m.expiresAt).toLocaleString()}
                            </Badge>
                          ) : null}
                        </div>
                        <h2 className="text-sm font-bold text-[#181818]">
                          {m.inventory.title} ↔ {m.requirement.title}
                        </h2>
                        <p className="text-xs text-[#616161]">
                          {m.inventory.approxAreaLabel} ·{' '}
                          {formatCurrencyAmount(m.inventory.askingPrice, m.inventory.currency)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isInventoryUnavailable ? (
                        <Button size="sm" variant="outline" disabled>
                          Listing {formatEnumLabel(m.inventory.status)}
                        </Button>
                      ) : (
                        <>
                          {m.awaitingMyResponse && m.status === 'REQUESTED' ? (
                            <>
                              <Button
                                size="sm"
                                disabled={respondMutation.isPending}
                                onClick={() => respondMutation.mutate({ matchId: m.id, decision: 'ACCEPT' })}
                              >
                                <Check className="mr-1 h-3.5 w-3.5" /> Accept &amp; Connect
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={respondMutation.isPending}
                                onClick={() => respondMutation.mutate({ matchId: m.id, decision: 'DECLINE' })}
                              >
                                <X className="mr-1 h-3.5 w-3.5" /> Decline
                              </Button>
                            </>
                          ) : null}

                          {m.canCancelRequest && m.status === 'REQUESTED' ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={cancelMutation.isPending}
                              onClick={() => cancelMutation.mutate(m.id)}
                            >
                              <X className="mr-1 h-3.5 w-3.5" /> Cancel Request
                            </Button>
                          ) : null}

                          {m.collaboration ? (
                            <Link
                              href={`/workspace/collaborations/${m.collaboration.id}`}
                              className={buttonVariants({ size: 'sm', variant: 'primary' })}
                            >
                              Open &amp; Request Full Details
                            </Link>
                          ) : null}
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {m.matchReasons.map((reason) => (
                      <Badge key={reason} tone="neutral">
                        {reason}
                      </Badge>
                    ))}
                  </div>
                </CardContent>
              </Card>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
