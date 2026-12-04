'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, ShieldCheck } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Label,
  Select,
  Skeleton,
} from '@aod/ui';
import { formatEnumLabel, statusBadgeTone } from '@/components/core/status-helpers';
import { businessApi, useBusinessStore } from '@/lib/business-store';

export default function BusinessSettingsPage() {
  const { user, accessToken } = useBusinessStore();
  const queryClient = useQueryClient();

  const profileQuery = useQuery({
    queryKey: ['core-agent-profile', user?.id],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.agents.getProfile()).data,
  });

  const prefsQuery = useQuery({
    queryKey: ['core-notification-preferences', user?.id],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.notifications.getPreferences()).data,
  });

  const [isVisible, setIsVisible] = React.useState(true);
  const [showAgency, setShowAgency] = React.useState(true);
  const [contactChannel, setContactChannel] = React.useState<'IN_APP' | 'EMAIL' | 'PHONE'>('IN_APP');
  const [inAppEnabled, setInAppEnabled] = React.useState(true);
  const [emailEnabled, setEmailEnabled] = React.useState(true);
  const [smsEnabled, setSmsEnabled] = React.useState(false);
  const [whatsappEnabled, setWhatsappEnabled] = React.useState(false);
  const [savedNotice, setSavedNotice] = React.useState<string | null>(null);
  const [errorNotice, setErrorNotice] = React.useState<string | null>(null);

  React.useEffect(() => {
    const prof = profileQuery.data?.agentProfile;
    if (prof) {
      setIsVisible(prof.isNetworkDirectoryVisible);
      setShowAgency(prof.showCompanyNamePublicly);
      setContactChannel(prof.preferredContactChannel ?? 'IN_APP');
    }
  }, [profileQuery.data]);

  React.useEffect(() => {
    const prefs = prefsQuery.data;
    if (prefs) {
      setInAppEnabled(Boolean(prefs.inAppEnabled));
      setEmailEnabled(Boolean(prefs.emailEnabled));
      setSmsEnabled(Boolean(prefs.smsEnabled));
      setWhatsappEnabled(Boolean(prefs.whatsappEnabled));
    }
  }, [prefsQuery.data]);

  const saveAllMutation = useMutation({
    mutationFn: async () => {
      await businessApi.core.agents.updateProfile({
        isNetworkDirectoryVisible: isVisible,
        showCompanyNamePublicly: showAgency,
        preferredContactChannel: contactChannel,
      });
      await businessApi.core.notifications.updatePreferences({
        inAppEnabled,
        emailEnabled,
        smsEnabled,
        whatsappEnabled,
      });
    },
    onSuccess: () => {
      setErrorNotice(null);
      setSavedNotice('Workspace privacy and notification preferences saved.');
      void queryClient.invalidateQueries({ queryKey: ['core-agent-profile'] });
      void queryClient.invalidateQueries({ queryKey: ['core-notification-preferences'] });
    },
    onError: (err) => {
      setSavedNotice(null);
      setErrorNotice(err instanceof Error ? err.message : 'Unable to save settings');
    },
  });

  const profileData = profileQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-[#DC2626]">
            Workspace / Account Settings
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#101010]">
            Your account. Your preferences.
          </h1>
          <p className="mt-1 text-xs text-[#525252]">
            Control partner directory visibility, collaboration contact channel, and real-time Clean Core alerts.
          </p>
        </div>
        <Button
          size="sm"
          disabled={saveAllMutation.isPending || profileQuery.isLoading}
          onClick={() => saveAllMutation.mutate()}
        >
          {saveAllMutation.isPending ? 'Saving...' : 'Save changes'}
        </Button>
      </div>

      {savedNotice ? (
        <div className="rounded-xl border border-[#BBF7D0] bg-[#ECFDF5] p-3 text-xs font-medium text-[#14532D]" role="status">
          {savedNotice}
        </div>
      ) : null}

      {errorNotice ? (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs font-medium text-[#991B1B]" role="alert">
          {errorNotice}
        </div>
      ) : null}

      {profileQuery.isLoading || prefsQuery.isLoading ? (
        <Skeleton className="h-72 w-full" />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          <div className="lg:col-span-8 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Directory &amp; Collaboration Contact Preferences</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div>
                  <Label htmlFor="settings-contact-channel">Preferred Contact Channel (Disclosed on Match)</Label>
                  <Select
                    id="settings-contact-channel"
                    value={contactChannel}
                    onChange={(e) => setContactChannel(e.target.value as 'IN_APP' | 'EMAIL' | 'PHONE')}
                  >
                    <option value="IN_APP">In-App Collaboration Thread</option>
                    <option value="EMAIL">Verified Work Email</option>
                    <option value="PHONE">Direct Mobile Phone</option>
                  </Select>
                </div>

                <label className="flex items-start justify-between gap-4 rounded-xl border border-[#E5E5E5] p-4 cursor-pointer">
                  <div>
                    <p className="font-semibold text-[#101010]">List profile in Partner Directory</p>
                    <p className="mt-0.5 text-[#525252]">
                      Approved agents can discover your operating cities. Direct phone &amp; email remain hidden until match acceptance.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={isVisible}
                    onChange={(e) => setIsVisible(e.target.checked)}
                    className="mt-1 h-4 w-4 accent-[#DC2626]"
                  />
                </label>

                <label className="flex items-start justify-between gap-4 rounded-xl border border-[#E5E5E5] p-4 cursor-pointer">
                  <div>
                    <p className="font-semibold text-[#101010]">Display brokerage / agency attribution</p>
                    <p className="mt-0.5 text-[#525252]">
                      Shows your linked brokerage name beside verified profile credentials.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={showAgency}
                    onChange={(e) => setShowAgency(e.target.checked)}
                    className="mt-1 h-4 w-4 accent-[#DC2626]"
                  />
                </label>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Notification Delivery Channels</CardTitle>
              </CardHeader>
              <CardContent className="divide-y divide-[#F1F1F1] text-xs">
                {[
                  {
                    label: 'In-app workspace alerts',
                    desc: 'Match discovery, collaboration acceptance, and admin decisions inside Business Workspace.',
                    checked: inAppEnabled,
                    set: setInAppEnabled,
                  },
                  {
                    label: 'Email alerts & verification digests',
                    desc: 'Receive approval updates and partner requests at your registered email.',
                    checked: emailEnabled,
                    set: setEmailEnabled,
                  },
                  {
                    label: 'SMS priority notifications',
                    desc: 'Urgent match acceptance alerts (when provider is configured).',
                    checked: smsEnabled,
                    set: setSmsEnabled,
                  },
                  {
                    label: 'WhatsApp partner alerts',
                    desc: 'Opt-in B2B collaboration status messages.',
                    checked: whatsappEnabled,
                    set: setWhatsappEnabled,
                  },
                ].map((row) => (
                  <label key={row.label} className="flex items-start justify-between gap-4 py-3.5 cursor-pointer">
                    <div>
                      <p className="font-semibold text-[#101010]">{row.label}</p>
                      <p className="mt-0.5 text-[#525252]">{row.desc}</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={row.checked}
                      onChange={(e) => row.set(e.target.checked)}
                      className="mt-1 h-4 w-4 accent-[#DC2626]"
                    />
                  </label>
                ))}
              </CardContent>
            </Card>
          </div>

          <Card className="lg:col-span-4">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#DC2626]" />
                Account Governance
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              {profileData ? (
                <div className="space-y-2.5 rounded-xl bg-[#F8F8F8] border border-[#E5E5E5] p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[#525252]">Account status</span>
                    <Badge tone={statusBadgeTone(profileData.user.status)}>
                      {formatEnumLabel(profileData.user.status)}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#525252]">Clean Core approval</span>
                    <Badge tone={statusBadgeTone(profileData.agentProfile.approvalStatus)}>
                      {formatEnumLabel(profileData.agentProfile.approvalStatus)}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#525252]">Verification</span>
                    <Badge tone={statusBadgeTone(profileData.agentProfile.verificationStatus)}>
                      {formatEnumLabel(profileData.agentProfile.verificationStatus)}
                    </Badge>
                  </div>
                </div>
              ) : null}

              <p className="text-[#525252] leading-relaxed">
                Both Seller Inventory and Buyer Requirement capabilities share this single verified B2B identity.
              </p>

              <Link href="/workspace/profile" className="block">
                <Button variant="outline" size="sm" className="w-full">
                  <BadgeCheck className="h-3.5 w-3.5" /> Edit Full Profile & Docs
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
