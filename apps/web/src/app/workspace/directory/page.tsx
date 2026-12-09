'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Check, Eye, Mail, MessageSquare, Phone, ShieldCheck, UserPlus, Users, X } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  Label,
  Select,
  Skeleton,
  buttonVariants,
} from '@aod/ui';
import { formatEnumLabel, statusBadgeTone } from '@/components/core/status-helpers';
import { useLocationsHierarchy } from '@/components/core/use-locations-hierarchy';
import { businessApi, useBusinessStore } from '@/lib/business-store';

export default function BusinessPartnerDirectoryPage() {
  const { user, accessToken } = useBusinessStore();
  const queryClient = useQueryClient();
  const { states } = useLocationsHierarchy();
  const [stateId, setStateId] = React.useState('');
  const [cityId, setCityId] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [verifiedOnly, setVerifiedOnly] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ ok?: string; err?: string }>({});

  const inventoryCitiesQuery = useQuery({
    queryKey: ['core-agent-directory-inventory-cities', user?.id, stateId],
    enabled: Boolean(user && accessToken && stateId),
    queryFn: async () => (await businessApi.core.agents.listInventoryCities(stateId || undefined)).data,
  });

  const inventoryCountByCityId = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const c of inventoryCitiesQuery.data ?? []) {
      map.set(c.id, c.inventoryCount);
    }
    return map;
  }, [inventoryCitiesQuery.data]);

  const filteredCities = React.useMemo(() => {
    if (!stateId) return [];
    return states.find((s) => s.id === stateId)?.cities ?? [];
  }, [stateId, states]);

  const directoryQuery = useQuery({
    queryKey: ['core-agent-directory', user?.id, stateId, cityId, search, verifiedOnly],
    enabled: Boolean(user && accessToken),
    queryFn: async () =>
      (
        await businessApi.core.agents.listDirectory({
          ...(stateId ? { stateId } : {}),
          ...(cityId ? { cityId } : {}),
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(verifiedOnly ? { verifiedOnly: true } : {}),
        })
      ).data,
  });

  const connectionsQuery = useQuery({
    queryKey: ['core-agent-connections', user?.id],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.agents.listConnections()).data,
  });

  const connectMutation = useMutation({
    mutationFn: async (recipientUserId: string) =>
      (
        await businessApi.core.agents.requestConnection({
          recipientUserId,
          note: 'Connection request sent from Partner Discovery',
        })
      ).data,
    onSuccess: () => {
      setFeedback({
        ok: 'Connection request sent! Once accepted, their profile contact details and messaging unlock.',
      });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-connections'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
    },
    onError: (err) => {
      setFeedback({ err: err instanceof Error ? err.message : 'Unable to send connection request' });
    },
  });

  const respondMutation = useMutation({
    mutationFn: async ({ connectionId, decision }: { connectionId: string; decision: 'ACCEPT' | 'DECLINE' }) =>
      (await businessApi.core.agents.respondConnection(connectionId, { decision })).data,
    onSuccess: (_res, vars) => {
      setFeedback({
        ok:
          vars.decision === 'ACCEPT'
            ? 'Connection accepted! Partner profile contact and messaging are now unlocked.'
            : 'Connection request declined.',
      });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-connections'] });
      void queryClient.invalidateQueries({ queryKey: ['core-messaging-conversations'] });
    },
    onError: (err) => {
      setFeedback({ err: err instanceof Error ? err.message : 'Unable to respond to connection request' });
    },
  });

  const agents = (directoryQuery.data ?? []).filter((a) => a.userId !== user?.id);
  const connections = connectionsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-widest text-[#DC2626]">
          Workspace / Authenticated B2B Network
        </p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#101010]">Partner Agent Discovery</h1>
        <p className="mt-1 text-xs text-[#525252]">
          Search by state, city, or property need (plot, apartment, locality) to find matching agents, send a connect
          request, and unlock profile contact &amp; messaging upon acceptance.
        </p>
      </div>

      {feedback.ok ? (
        <div className="rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] p-3 text-xs text-[#15803D]" role="status">
          {feedback.ok}
        </div>
      ) : null}
      {feedback.err ? (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEE2E2] p-3 text-xs text-[#991B1B]" role="alert">
          {feedback.err}
        </div>
      ) : null}

      <Card className="mb-6">
        <CardContent className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 lg:grid-cols-5 sm:items-end">
          <div className="lg:col-span-2">
            <Label htmlFor="dir-search">Search Location, Plot / Property Type, or Agent</Label>
            <Input
              id="dir-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="e.g. Plot, Apartment, Indiranagar, or agent name..."
            />
          </div>
          <div>
            <Label htmlFor="dir-state">State / UT</Label>
            <Select
              id="dir-state"
              value={stateId}
              onChange={(e) => {
                setStateId(e.target.value);
                setCityId('');
              }}
            >
              <option value="">All States / UTs</option>
              {states.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="dir-city">Operating City</Label>
            <Select
              id="dir-city"
              disabled={!stateId}
              value={stateId ? cityId : ''}
              onChange={(e) => setCityId(e.target.value)}
            >
              <option value="">{stateId ? 'All Cities in State' : 'Select a state first'}</option>
              {filteredCities.map((c) => {
                const invCount = inventoryCountByCityId.get(c.id) ?? 0;
                return (
                  <option key={c.id} value={c.id}>
                    {invCount > 0 ? `${c.name} (${invCount} inventory)` : c.name}
                  </option>
                );
              })}
            </Select>
          </div>
          <label className="flex items-center gap-2 rounded-lg border border-[#E6E6E6] px-3 py-2 text-xs h-10">
            <input
              type="checkbox"
              checked={verifiedOnly}
              onChange={(e) => setVerifiedOnly(e.target.checked)}
              className="h-4 w-4 accent-[#991B1B]"
            />
            <span>Verified Only</span>
          </label>
        </CardContent>
      </Card>

      {directoryQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      ) : directoryQuery.error ? (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEE2E2] p-4 text-xs text-[#991B1B]" role="alert">
          {directoryQuery.error instanceof Error ? directoryQuery.error.message : 'Unable to load directory'}
        </div>
      ) : agents.length === 0 ? (
        <EmptyState
          icon={<Users className="h-8 w-8 text-[#991B1B]" />}
          title="No Matching Partner Agents Found"
          description="Try broadening your state, city, or search filters."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {agents.map((agent) => {
            const conn = connections.find((c) => c.partnerProfile.userId === agent.userId);
            const isAccepted = conn?.status === 'ACCEPTED';
            const isPending = conn?.status === 'PENDING';

            return (
              <Card key={agent.agentProfileId} className="flex h-full flex-col">
                <CardContent className="flex flex-1 flex-col justify-between gap-4 p-5">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="text-base font-bold text-[#181818] truncate">{agent.fullName}</h2>
                        <p className="text-xs text-[#616161] truncate">
                          {agent.agencyName || 'Independent Agent'} · {agent.primaryCity?.name || 'Multi-City'}
                        </p>
                      </div>
                      <Badge tone={statusBadgeTone(agent.verificationStatus)} className="shrink-0">
                        <BadgeCheck className="mr-1 h-3 w-3" />
                        {formatEnumLabel(agent.verificationStatus)}
                      </Badge>
                    </div>

                    <p className="line-clamp-2 min-h-[2rem] text-xs text-[#616161]">
                      {agent.bio || 'Verified Clean Core B2B real estate advisor.'}
                    </p>

                    <div className="flex flex-wrap gap-1.5">
                      {agent.hasVerifiedRera ? <Badge tone="success">RERA Verified</Badge> : null}
                      {agent.hasLicense ? <Badge tone="neutral">Licensed</Badge> : null}
                      <Badge tone="neutral">{agent.experienceYears}+ yrs exp</Badge>
                    </div>
                  </div>

                  <div className="mt-auto space-y-3">
                    <div className="grid grid-cols-2 gap-2 rounded-lg bg-[#F7F7F8] p-2.5 text-xs">
                      <div>
                        <p className="text-[11px] text-[#616161]">Open Inventory</p>
                        <p className="font-bold text-[#181818]">{agent.openInventoryCount}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#616161]">Open Requirements</p>
                        <p className="font-bold text-[#181818]">{agent.openRequirementCount}</p>
                      </div>
                    </div>

                  {isAccepted && conn ? (
                    <div className="space-y-2 border-t border-[#E6E6E6] pt-3">
                      <div className="rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] p-2.5 text-[11px] text-[#14532D] space-y-1">
                        <p className="font-bold">Connected · Profile Unlocked</p>
                        {conn.partnerProfile.email ? (
                          <p className="flex items-center gap-1.5">
                            <Mail className="h-3 w-3" /> {conn.partnerProfile.email}
                          </p>
                        ) : null}
                        {conn.partnerProfile.phone ? (
                          <p className="flex items-center gap-1.5">
                            <Phone className="h-3 w-3" /> {conn.partnerProfile.phone}
                          </p>
                        ) : null}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Link
                          href={`/workspace/directory/${agent.userId}`}
                          className={buttonVariants({ size: 'sm', variant: 'outline', className: 'w-full' })}
                        >
                          <Eye className="mr-1.5 h-3.5 w-3.5" /> View Profile
                        </Link>
                        <Link
                          href={conn.conversationId ? `/workspace/messages?conversationId=${conn.conversationId}` : '/workspace/messages'}
                          className={buttonVariants({ size: 'sm', variant: 'primary', className: 'w-full' })}
                        >
                          <MessageSquare className="mr-1.5 h-3.5 w-3.5" /> Message
                        </Link>
                      </div>
                    </div>
                  ) : isPending && conn ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6E6E6] pt-3">
                      {conn.awaitingMyResponse ? (
                        <>
                          <Badge tone="warning">Incoming Request</Badge>
                          <div className="flex gap-1.5">
                            <Button
                              size="sm"
                              disabled={respondMutation.isPending}
                              onClick={() => respondMutation.mutate({ connectionId: conn.id, decision: 'ACCEPT' })}
                            >
                              <Check className="mr-1 h-3.5 w-3.5" /> Accept
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={respondMutation.isPending}
                              onClick={() => respondMutation.mutate({ connectionId: conn.id, decision: 'DECLINE' })}
                            >
                              <X className="mr-1 h-3.5 w-3.5" /> Decline
                            </Button>
                          </div>
                        </>
                      ) : (
                        <>
                          <Badge tone="warning">Request Sent (Pending)</Badge>
                          <span className="text-[11px] text-[#616161]">Awaiting acceptance</span>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 border-t border-[#E6E6E6] pt-3">
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#616161]">
                        <ShieldCheck className="h-3.5 w-3.5 text-[#991B1B]" /> Contact locked until accepted
                      </span>
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={connectMutation.isPending}
                        onClick={() => connectMutation.mutate(agent.userId)}
                      >
                        <UserPlus className="mr-1 h-3.5 w-3.5" /> Connect
                      </Button>
                    </div>
                  )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
