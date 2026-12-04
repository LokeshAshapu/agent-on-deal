'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Download, Plus, ShieldCheck, Trash2, UploadCloud } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  ScoreMeterBar,
  Select,
  Skeleton,
  Textarea,
} from '@aod/ui';
import { formatEnumLabel, putSignedUpload, statusBadgeTone } from '@/components/core/status-helpers';
import { useLocationsHierarchy } from '@/components/core/use-locations-hierarchy';
import { businessApi, useBusinessStore } from '@/lib/business-store';

interface ServiceAreaDraft {
  cityId: string;
  localityId: string;
  isPrimary: boolean;
}

function parseList(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function BusinessProfilePage() {
  const { user, accessToken } = useBusinessStore();
  const queryClient = useQueryClient();
  const { cities, citiesById } = useLocationsHierarchy();

  const profileQuery = useQuery({
    queryKey: ['core-agent-profile', user?.id],
    enabled: Boolean(user && accessToken),
    queryFn: async () => (await businessApi.core.agents.getProfile()).data,
  });

  const [displayName, setDisplayName] = React.useState('');
  const [bio, setBio] = React.useState('');
  const [primaryCityId, setPrimaryCityId] = React.useState('');
  const [experienceYears, setExperienceYears] = React.useState(0);
  const [licenseNumber, setLicenseNumber] = React.useState('');
  const [reraRegistrationNumber, setReraRegistrationNumber] = React.useState('');
  const [reraStateCode, setReraStateCode] = React.useState('KA');
  const [specialisationsText, setSpecialisationsText] = React.useState('');
  const [languagesText, setLanguagesText] = React.useState('');
  const [isNetworkDirectoryVisible, setIsNetworkDirectoryVisible] = React.useState(true);
  const [showCompanyNamePublicly, setShowCompanyNamePublicly] = React.useState(true);
  const [preferredContactChannel, setPreferredContactChannel] = React.useState<'IN_APP' | 'EMAIL' | 'PHONE'>(
    'IN_APP',
  );
  const [serviceAreas, setServiceAreas] = React.useState<ServiceAreaDraft[]>([]);

  const [reraCertKey, setReraCertKey] = React.useState('');
  const [reraCertFileName, setReraCertFileName] = React.useState('');
  const [govIdKey, setGovIdKey] = React.useState('');
  const [govIdFileName, setGovIdFileName] = React.useState('');
  const [verificationNotes, setVerificationNotes] = React.useState('');

  const [uploadingDoc, setUploadingDoc] = React.useState<'RERA_CERTIFICATE' | 'GOVERNMENT_ID' | null>(null);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  React.useEffect(() => {
    const data = profileQuery.data;
    if (!data) return;
    const p = data.agentProfile;
    setDisplayName(p.displayName || data.user.fullName || '');
    setBio(p.bio || '');
    setPrimaryCityId(p.primaryCityId || '');
    setExperienceYears(p.experienceYears ?? 0);
    setLicenseNumber(p.licenseNumber || '');
    setReraRegistrationNumber(p.reraRegistrationNumber || '');
    setReraStateCode(p.reraStateCode || 'KA');
    setSpecialisationsText((p.specialisations ?? []).join(', '));
    setLanguagesText((p.languages ?? []).join(', '));
    setIsNetworkDirectoryVisible(p.isNetworkDirectoryVisible);
    setShowCompanyNamePublicly(p.showCompanyNamePublicly);
    setPreferredContactChannel(p.preferredContactChannel ?? 'IN_APP');
    setServiceAreas(
      (p.serviceAreas ?? []).map((sa) => ({
        cityId: sa.cityId,
        localityId: sa.localityId ?? '',
        isPrimary: sa.isPrimary,
      })),
    );
    setReraCertKey(p.reraCertificateObjectKey || '');
    setReraCertFileName(p.reraCertificateFileName || '');
    setGovIdKey(p.governmentIdObjectKey || '');
  }, [profileQuery.data]);

  const completion = React.useMemo(() => {
    const checks = [
      Boolean(displayName.trim()),
      Boolean(bio.trim().length >= 10),
      Boolean(primaryCityId),
      Boolean(reraRegistrationNumber.trim() || licenseNumber.trim()),
      parseList(specialisationsText).length > 0,
      parseList(languagesText).length > 0,
      serviceAreas.length > 0,
      Boolean(reraCertKey || govIdKey),
    ];
    const done = checks.filter(Boolean).length;
    return Math.round((done / checks.length) * 100);
  }, [
    displayName,
    bio,
    primaryCityId,
    reraRegistrationNumber,
    licenseNumber,
    specialisationsText,
    languagesText,
    serviceAreas,
    reraCertKey,
    govIdKey,
  ]);

  const saveProfileMutation = useMutation({
    mutationFn: async () => {
      const specs = parseList(specialisationsText);
      const langs = parseList(languagesText);
      const validAreas = serviceAreas
        .filter((sa) => Boolean(sa.cityId))
        .map((sa) => ({
          cityId: sa.cityId,
          ...(sa.localityId ? { localityId: sa.localityId } : {}),
          isPrimary: sa.isPrimary,
        }));

      return (
        await businessApi.core.agents.updateProfile({
          displayName: displayName.trim(),
          ...(bio.trim() ? { bio: bio.trim() } : {}),
          ...(primaryCityId ? { primaryCityId } : {}),
          ...(licenseNumber.trim() ? { licenseNumber: licenseNumber.trim() } : {}),
          ...(reraRegistrationNumber.trim() ? { reraRegistrationNumber: reraRegistrationNumber.trim() } : {}),
          ...(reraStateCode.trim() ? { reraStateCode: reraStateCode.trim().toUpperCase() } : {}),
          experienceYears: Number.isFinite(experienceYears) ? Math.max(0, Math.min(60, experienceYears)) : 0,
          specialisations: specs,
          languages: langs,
          isNetworkDirectoryVisible,
          showCompanyNamePublicly,
          preferredContactChannel,
          serviceAreas: validAreas,
        })
      ).data;
    },
    onSuccess: () => {
      setErrorMessage(null);
      setStatusMessage('Unified agent profile saved successfully.');
      void queryClient.invalidateQueries({ queryKey: ['core-agent-profile'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
    },
    onError: (err) => {
      setStatusMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save profile');
    },
  });

  const submitVerificationMutation = useMutation({
    mutationFn: async () => {
      return (
        await businessApi.core.agents.submitVerification({
          ...(reraRegistrationNumber.trim() ? { reraRegistrationNumber: reraRegistrationNumber.trim() } : {}),
          ...(reraStateCode.trim() ? { reraStateCode: reraStateCode.trim().toUpperCase() } : {}),
          ...(licenseNumber.trim() ? { licenseNumber: licenseNumber.trim() } : {}),
          ...(reraCertKey ? { reraCertificateObjectKey: reraCertKey } : {}),
          ...(reraCertFileName ? { reraCertificateFileName: reraCertFileName } : {}),
          ...(govIdKey ? { governmentIdObjectKey: govIdKey } : {}),
          ...(verificationNotes.trim() ? { notes: verificationNotes.trim() } : {}),
        })
      ).data;
    },
    onSuccess: () => {
      setErrorMessage(null);
      setStatusMessage('Verification credentials submitted for Clean Core admin review.');
      void queryClient.invalidateQueries({ queryKey: ['core-agent-profile'] });
      void queryClient.invalidateQueries({ queryKey: ['core-agent-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['core-notifications-unread-summary'] });
    },
    onError: (err) => {
      setStatusMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Unable to submit verification');
    },
  });

  const handleUploadVerificationDoc = async (
    docType: 'RERA_CERTIFICATE' | 'GOVERNMENT_ID',
    file: File | null,
  ) => {
    if (!file) return;
    setUploadingDoc(docType);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const presign = (
        await businessApi.core.agents.presignVerification({
          documentType: docType,
          fileName: file.name,
          contentType: file.type || 'application/pdf',
          sizeBytes: Math.max(1, file.size),
        })
      ).data;

      await putSignedUpload(presign, file);
      if (docType === 'RERA_CERTIFICATE') {
        setReraCertKey(presign.objectKey);
        setReraCertFileName(file.name);
      } else {
        setGovIdKey(presign.objectKey);
        setGovIdFileName(file.name);
      }
      setStatusMessage(`${file.name} staged cleanly. Click "Submit Verification Package" to update admin queue.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Document upload failed');
    } finally {
      setUploadingDoc(null);
    }
  };

  const handleInspectOwnDoc = async (docType: 'RERA_CERTIFICATE' | 'GOVERNMENT_ID') => {
    try {
      const res = (await businessApi.core.agents.downloadOwnVerificationDoc(docType)).data;
      if (res.downloadUrl && res.configured) {
        window.open(res.downloadUrl, '_blank', 'noopener,noreferrer');
      } else {
        setStatusMessage(res.message || `Signed download ready: ${res.downloadUrl}`);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to fetch verification document');
    }
  };

  const profileData = profileQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-[#DC2626]">
            Workspace / Unified Agent Identity
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#101010]">My Profile & Verification</h1>
          <p className="mt-1 text-xs text-[#525252]">
            Authoritative Clean Core credentials used across both Seller Inventory and Buyer Requirement matching.
          </p>
        </div>
        <Link href="/workspace/directory">
          <Button variant="outline" size="sm">
            Preview Partner Directory
          </Button>
        </Link>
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

      {profileQuery.isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      ) : profileQuery.error ? (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEE2E2] p-4 text-xs text-[#991B1B]" role="alert">
          {profileQuery.error instanceof Error ? profileQuery.error.message : 'Failed to load profile'}
        </div>
      ) : profileData ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle>Professional Details & Operating Markets</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="prof-display-name">Display Name</Label>
                    <Input
                      id="prof-display-name"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="prof-experience">Experience (Years)</Label>
                    <Input
                      id="prof-experience"
                      type="number"
                      min={0}
                      max={60}
                      value={experienceYears}
                      onChange={(e) => setExperienceYears(Number(e.target.value) || 0)}
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="prof-bio">Agent / Practice Bio</Label>
                  <Textarea
                    id="prof-bio"
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Describe residential/commercial focus, verified landlord mandates, and buyer advisory scope."
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="prof-city">Primary Operating City</Label>
                    <Select
                      id="prof-city"
                      value={primaryCityId}
                      onChange={(e) => setPrimaryCityId(e.target.value)}
                    >
                      <option value="">Select primary city</option>
                      {cities.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.stateName})
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="prof-contact-channel">Preferred Contact Channel (Collaborations)</Label>
                    <Select
                      id="prof-contact-channel"
                      value={preferredContactChannel}
                      onChange={(e) =>
                        setPreferredContactChannel(e.target.value as 'IN_APP' | 'EMAIL' | 'PHONE')
                      }
                    >
                      <option value="IN_APP">In-App Workspace Chat</option>
                      <option value="EMAIL">Verified Work Email</option>
                      <option value="PHONE">Direct Mobile Phone</option>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <Label htmlFor="prof-license">Broker License No.</Label>
                    <Input
                      id="prof-license"
                      value={licenseNumber}
                      onChange={(e) => setLicenseNumber(e.target.value)}
                      placeholder="LIC-KA-001"
                    />
                  </div>
                  <div>
                    <Label htmlFor="prof-rera">RERA Number</Label>
                    <Input
                      id="prof-rera"
                      value={reraRegistrationNumber}
                      onChange={(e) => setReraRegistrationNumber(e.target.value)}
                      placeholder="PRM/KA/RERA/..."
                    />
                  </div>
                  <div>
                    <Label htmlFor="prof-rera-state">RERA State Code</Label>
                    <Input
                      id="prof-rera-state"
                      maxLength={10}
                      value={reraStateCode}
                      onChange={(e) => setReraStateCode(e.target.value.toUpperCase())}
                      placeholder="KA"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="prof-specs">Specialisations (comma-separated)</Label>
                    <Input
                      id="prof-specs"
                      value={specialisationsText}
                      onChange={(e) => setSpecialisationsText(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="prof-langs">Languages (comma-separated)</Label>
                    <Input
                      id="prof-langs"
                      value={languagesText}
                      onChange={(e) => setLanguagesText(e.target.value)}
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-[#E6E6E6] bg-[#F7F7F8] p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-[#181818]">Service Areas</p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setServiceAreas((prev) => [
                          ...prev,
                          {
                            cityId: primaryCityId || cities[0]?.id || '',
                            localityId: '',
                            isPrimary: prev.length === 0,
                          },
                        ])
                      }
                    >
                      <Plus className="mr-1 h-3.5 w-3.5" /> Add Service Area
                    </Button>
                  </div>
                  {serviceAreas.length === 0 ? (
                    <p className="text-[11px] text-[#616161]">
                      Add at least one city/locality service area to improve property match coverage.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {serviceAreas.map((sa, idx) => {
                        const localities = citiesById.get(sa.cityId)?.localities ?? [];
                        return (
                          <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center">
                            <div className="sm:col-span-5">
                              <Select
                                aria-label={`Service area ${idx + 1} city`}
                                value={sa.cityId}
                                onChange={(e) =>
                                  setServiceAreas((prev) =>
                                    prev.map((row, rIdx) =>
                                      rIdx === idx ? { ...row, cityId: e.target.value, localityId: '' } : row,
                                    ),
                                  )
                                }
                              >
                                <option value="">Select city</option>
                                {cities.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name}
                                  </option>
                                ))}
                              </Select>
                            </div>
                            <div className="sm:col-span-4">
                              <Select
                                aria-label={`Service area ${idx + 1} locality`}
                                value={sa.localityId}
                                onChange={(e) =>
                                  setServiceAreas((prev) =>
                                    prev.map((row, rIdx) =>
                                      rIdx === idx ? { ...row, localityId: e.target.value } : row,
                                    ),
                                  )
                                }
                              >
                                <option value="">All localities in city</option>
                                {localities.map((loc) => (
                                  <option key={loc.id} value={loc.id}>
                                    {loc.name}
                                  </option>
                                ))}
                              </Select>
                            </div>
                            <label className="flex items-center gap-1.5 text-xs sm:col-span-2">
                              <input
                                type="checkbox"
                                checked={sa.isPrimary}
                                onChange={(e) =>
                                  setServiceAreas((prev) =>
                                    prev.map((row, rIdx) =>
                                      rIdx === idx ? { ...row, isPrimary: e.target.checked } : row,
                                    ),
                                  )
                                }
                              />
                              Primary
                            </label>
                            <button
                              type="button"
                              aria-label="Remove service area"
                              onClick={() =>
                                setServiceAreas((prev) => prev.filter((_, rIdx) => rIdx !== idx))
                              }
                              className="text-[#991B1B] hover:text-[#DC2626] sm:col-span-1"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="flex items-center justify-between rounded-lg border border-[#E6E6E6] p-3 text-xs">
                    <span>
                      <strong className="block text-[#181818]">Show in Partner Directory</strong>
                      <span className="text-[11px] text-[#616161]">
                        Contacts remain protected until match acceptance.
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={isNetworkDirectoryVisible}
                      onChange={(e) => setIsNetworkDirectoryVisible(e.target.checked)}
                      className="h-4 w-4 accent-[#991B1B]"
                    />
                  </label>
                  <label className="flex items-center justify-between rounded-lg border border-[#E6E6E6] p-3 text-xs">
                    <span>
                      <strong className="block text-[#181818]">Show Brokerage Name Publicly</strong>
                      <span className="text-[11px] text-[#616161]">
                        Controls agency attribution in partner cards.
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={showCompanyNamePublicly}
                      onChange={(e) => setShowCompanyNamePublicly(e.target.checked)}
                      className="h-4 w-4 accent-[#991B1B]"
                    />
                  </label>
                </div>

                <Button
                  type="button"
                  disabled={saveProfileMutation.isPending}
                  onClick={() => saveProfileMutation.mutate()}
                >
                  {saveProfileMutation.isPending ? 'Saving Profile...' : 'Save Unified Profile'}
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-[#991B1B]" />
                  Private Verification Credentials (RERA & Government ID)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-xs text-[#616161]">
                  Verification documents are stored privately for administrator review only and never appear in the
                  public website or partner directory.
                </p>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-lg border border-[#E6E6E6] p-3 space-y-2">
                    <Label htmlFor="doc-rera-upload">RERA Registration Certificate (PDF / Image)</Label>
                    <input
                      id="doc-rera-upload"
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp"
                      disabled={uploadingDoc !== null}
                      onChange={(e) => void handleUploadVerificationDoc('RERA_CERTIFICATE', e.target.files?.[0] ?? null)}
                      className="block w-full text-xs text-[#616161]"
                    />
                    {reraCertKey ? (
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#15803D]">
                        <span className="truncate">{reraCertFileName || reraCertKey}</span>
                        <button
                          type="button"
                          onClick={() => void handleInspectOwnDoc('RERA_CERTIFICATE')}
                          className="inline-flex items-center gap-1 font-semibold text-[#991B1B] underline"
                        >
                          <Download className="h-3 w-3" /> Check
                        </button>
                      </div>
                    ) : null}
                  </div>

                  <div className="rounded-lg border border-[#E6E6E6] p-3 space-y-2">
                    <Label htmlFor="doc-govid-upload">Government ID Proof (PDF / Image)</Label>
                    <input
                      id="doc-govid-upload"
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp"
                      disabled={uploadingDoc !== null}
                      onChange={(e) => void handleUploadVerificationDoc('GOVERNMENT_ID', e.target.files?.[0] ?? null)}
                      className="block w-full text-xs text-[#616161]"
                    />
                    {govIdKey ? (
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#15803D]">
                        <span className="truncate">{govIdFileName || govIdKey}</span>
                        <button
                          type="button"
                          onClick={() => void handleInspectOwnDoc('GOVERNMENT_ID')}
                          className="inline-flex items-center gap-1 font-semibold text-[#991B1B] underline"
                        >
                          <Download className="h-3 w-3" /> Check
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>

                <div>
                  <Label htmlFor="verification-notes">Reviewer Notes (Optional)</Label>
                  <Input
                    id="verification-notes"
                    value={verificationNotes}
                    onChange={(e) => setVerificationNotes(e.target.value)}
                    placeholder="Submitted Karnataka RERA certificate and PAN card copy"
                  />
                </div>

                <Button
                  type="button"
                  disabled={submitVerificationMutation.isPending || uploadingDoc !== null}
                  onClick={() => submitVerificationMutation.mutate()}
                >
                  <UploadCloud className="mr-1.5 h-4 w-4" />
                  {submitVerificationMutation.isPending
                    ? 'Submitting Verification Package...'
                    : 'Submit Verification Package'}
                </Button>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <BadgeCheck className="h-4 w-4 text-[#991B1B]" />
                  Authoritative Clean Core Status
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <ScoreMeterBar label="Profile Completeness" score={completion} />
                <div className="space-y-2 rounded-lg border border-[#E6E6E6] bg-[#F7F7F8] p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[#616161]">Approval Status</span>
                    <Badge tone={statusBadgeTone(profileData.agentProfile.approvalStatus)}>
                      {formatEnumLabel(profileData.agentProfile.approvalStatus)}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#616161]">Verification</span>
                    <Badge tone={statusBadgeTone(profileData.agentProfile.verificationStatus)}>
                      {formatEnumLabel(profileData.agentProfile.verificationStatus)}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#616161]">Account Status</span>
                    <Badge tone={statusBadgeTone(profileData.user.status)}>
                      {formatEnumLabel(profileData.user.status)}
                    </Badge>
                  </div>
                </div>

                {profileData.agentProfile.approvalNotes ? (
                  <div className="rounded-lg border border-[#E6E6E6] p-3">
                    <p className="font-semibold text-[#181818]">Latest Admin Review Note</p>
                    <p className="mt-1 text-[#616161]">{profileData.agentProfile.approvalNotes}</p>
                  </div>
                ) : null}

                <div className="rounded-lg border border-[#E6E6E6] p-3 space-y-1">
                  <p className="font-semibold text-[#181818]">Account Contact (Protected)</p>
                  <p className="text-[#616161]">{profileData.user.email}</p>
                  <p className="text-[#616161]">{profileData.user.phone || 'No private phone set'}</p>
                  {profileData.agentProfile.agencyOrganisation ? (
                    <p className="text-[#616161]">Agency: {profileData.agentProfile.agencyOrganisation.name}</p>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}
