'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileSearch } from 'lucide-react';
import { formatCurrencyAmount } from '@aod/design-system';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  MandateConsentBox,
  PrivateFileUploader,
  Select,
  Textarea,
} from '@aod/ui';
import { businessApi, useBusinessStore } from '@/lib/store';

interface RequirementRow {
  id: string;
  referenceCode: string;
  buyerName: string;
  buyerPhone: string;
  purpose: string;
  propertyCategory: string;
  preferredPropertyTypes: string[];
  budgetMin: string | number;
  budgetMax: string | number;
  currency: string;
  genuinityValidated: boolean;
  requiresMentorSupervision: boolean;
  mentorApproved: boolean;
  mentorUserId?: string | null;
  verificationStatus: string;
  availabilityStatus: string;
  verificationNotes?: string | null;
  city: { name: string };
}

export default function AgentBuyerRequirementsPage() {
  const queryClient = useQueryClient();
  const { user } = useBusinessStore();
  const [notice, setNotice] = React.useState<{ ok?: string; err?: string }>({});
  const [showForm, setShowForm] = React.useState(false);

  const [form, setForm] = React.useState({
    buyerName: '',
    buyerPhone: '+91',
    buyerWhatsapp: '',
    buyerEmail: '',
    purpose: 'BUY',
    propertyCategory: 'RESIDENTIAL',
    preferredPropertyType: 'APARTMENT',
    cityId: '',
    preferredLocalityIds: [] as string[],
    budgetMin: 9000000,
    budgetMax: 15000000,
    minAreaSqFt: 1400,
    minBedrooms: 3,
    urgencyLevel: 'STANDARD',
    requirementsSummary: '',
    genuinityNotes: 'Buyer pre-qualified bank/liquid funds and ready for verified viewing.',
    commissionMandateTermsText: 'Buyer agrees standard brokerage mandate payable on completed acquisition via AOD.',
    commissionMandateDocKey: '',
    commissionMandateDocName: '',
    genuinityValidated: true,
    commissionMandateAccepted: false,
    disclaimerAccepted: false,
  });

  const [genuinityChecks, setGenuinityChecks] = React.useState([
    { key: 'identity_verified', label: 'Buyer / Decision Maker Identity & Authority Confirmed', passed: true },
    { key: 'funds_prequalified', label: 'Budget Readiness / Loan Pre-Qualification Validated', passed: true },
    { key: 'timeline_confirmed', label: 'Acquisition / Possession Timeline Confirmed', passed: true },
    { key: 'mandate_briefed', label: 'Commission Structure & AOD B2B Process Briefed', passed: true },
  ]);

  const { data: hierarchy } = useQuery({
    queryKey: ['locations-hierarchy'],
    queryFn: async () =>
      (
        await businessApi.get<{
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

  const allCities = React.useMemo(
    () => hierarchy?.countries.flatMap((c) => c.states.flatMap((s) => s.cities)) || [],
    [hierarchy],
  );
  const selectedCity = React.useMemo(
    () => allCities.find((c) => c.id === form.cityId) || allCities[0],
    [allCities, form.cityId],
  );

  React.useEffect(() => {
    if (allCities.length && !form.cityId) {
      const firstCity = allCities[0]!;
      const firstLoc = firstCity.localities[0]?.id;
      setForm((p) => ({ ...p, cityId: firstCity.id, preferredLocalityIds: firstLoc ? [firstLoc] : [] }));
    }
  }, [allCities, form.cityId]);

  const { data: requirements } = useQuery({
    queryKey: ['biz-buyer-requirements'],
    queryFn: async () => (await businessApi.get<RequirementRow[]>('/b2b-intake/requirements/mine')).data,
  });

  const submitMut = useMutation({
    mutationFn: async () =>
      businessApi.post('/b2b-intake/requirements', {
        buyerName: form.buyerName,
        buyerPhone: form.buyerPhone,
        buyerWhatsapp: form.buyerWhatsapp || undefined,
        buyerEmail: form.buyerEmail || undefined,
        purpose: form.purpose,
        propertyCategory: form.propertyCategory,
        preferredPropertyTypes: [form.preferredPropertyType],
        cityId: form.cityId,
        preferredLocalityIds: form.preferredLocalityIds,
        budgetMin: Number(form.budgetMin),
        budgetMax: Number(form.budgetMax),
        currency: 'INR',
        minAreaSqFt: Number(form.minAreaSqFt) || undefined,
        minBedrooms: Number(form.minBedrooms) || undefined,
        requirementsSummary: form.requirementsSummary,
        urgencyLevel: form.urgencyLevel,
        genuinityValidated: form.genuinityValidated,
        genuinityChecklist: genuinityChecks,
        genuinityNotes: form.genuinityNotes,
        commissionMandateAccepted: form.commissionMandateAccepted,
        commissionMandateTermsText: form.commissionMandateTermsText,
        ...(form.commissionMandateDocKey ? { commissionMandateDocKey: form.commissionMandateDocKey } : {}),
        disclaimerAccepted: form.disclaimerAccepted,
      }),
    onSuccess: () => {
      setShowForm(false);
      setNotice({ ok: 'Buyer/Tenant requirement recorded (no customer login created) and submitted for verification.' });
      void queryClient.invalidateQueries({ queryKey: ['biz-buyer-requirements'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Unable to submit requirement' }),
  });

  const mentorApproveMut = useMutation({
    mutationFn: async (id: string) => businessApi.post(`/b2b-intake/requirements/${id}/mentor-approve`),
    onSuccess: () => {
      setNotice({ ok: 'Mentored requirement approved cleanly.' });
      void queryClient.invalidateQueries({ queryKey: ['biz-buyer-requirements'] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#101010]">
            Agent Buyer &amp; Tenant Requirements
          </h1>
          <p className="text-xs text-[#525252]">
            Submit qualified buyer or tenant mandates without creating customer logins. Verified requirements enter the configurable 10%–20% matching pool.
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={() => setShowForm((v) => !v)}>
          <FileSearch className="h-4 w-4" aria-hidden="true" /> {showForm ? 'Close Wizard' : 'New Buyer Requirement'}
        </Button>
      </div>

      {notice.ok && <div className="rounded-lg bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">{notice.ok}</div>}
      {notice.err && <div className="rounded-lg bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">{notice.err}</div>}

      {showForm && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitMut.mutate();
          }}
          className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]"
        >
          <div className="space-y-6">
            <Card>
              <CardHeader><CardTitle className="text-base">1. Buyer / Tenant Contact (Internal Agent Record Only)</CardTitle></CardHeader>
              <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                <div>
                  <Label>Buyer / Tenant Name</Label>
                  <Input required value={form.buyerName} onChange={(e) => setForm((f) => ({ ...f, buyerName: e.target.value }))} />
                </div>
                <div>
                  <Label>Phone Number (E.164)</Label>
                  <Input required value={form.buyerPhone} onChange={(e) => setForm((f) => ({ ...f, buyerPhone: e.target.value }))} />
                </div>
                <div>
                  <Label>WhatsApp Number</Label>
                  <Input value={form.buyerWhatsapp} onChange={(e) => setForm((f) => ({ ...f, buyerWhatsapp: e.target.value }))} />
                </div>
                <div>
                  <Label>Email (Optional)</Label>
                  <Input type="email" value={form.buyerEmail} onChange={(e) => setForm((f) => ({ ...f, buyerEmail: e.target.value }))} />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="text-base">2. Target Property Criteria &amp; Budget</CardTitle></CardHeader>
              <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                <div>
                  <Label>Requirement Purpose</Label>
                  <Select value={form.purpose} onChange={(e) => setForm((f) => ({ ...f, purpose: e.target.value }))}>
                    <option value="BUY">Purchase / Buy</option>
                    <option value="LEASE">Commercial Lease</option>
                    <option value="RENT">Residential Rent</option>
                  </Select>
                </div>
                <div>
                  <Label>Category</Label>
                  <Select value={form.propertyCategory} onChange={(e) => setForm((f) => ({ ...f, propertyCategory: e.target.value }))}>
                    <option value="RESIDENTIAL">RESIDENTIAL</option>
                    <option value="COMMERCIAL">COMMERCIAL</option>
                  </Select>
                </div>
                <div>
                  <Label>Preferred Property Type</Label>
                  <Select value={form.preferredPropertyType} onChange={(e) => setForm((f) => ({ ...f, preferredPropertyType: e.target.value }))}>
                    <option value="APARTMENT">APARTMENT</option>
                    <option value="VILLA">VILLA</option>
                    <option value="RESIDENTIAL_PLOT">RESIDENTIAL_PLOT</option>
                    <option value="OFFICE_SPACE">OFFICE_SPACE</option>
                    <option value="WAREHOUSE">WAREHOUSE</option>
                  </Select>
                </div>
                <div>
                  <Label>City</Label>
                  <Select
                    value={form.cityId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      const cObj = allCities.find((c) => c.id === cid);
                      setForm((f) => ({
                        ...f,
                        cityId: cid,
                        preferredLocalityIds: cObj?.localities[0] ? [cObj.localities[0].id] : [],
                      }));
                    }}
                  >
                    {allCities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </Select>
                </div>
                <div>
                  <Label>Budget Minimum (INR)</Label>
                  <Input type="number" required value={form.budgetMin} onChange={(e) => setForm((f) => ({ ...f, budgetMin: Number(e.target.value) || 0 }))} />
                </div>
                <div>
                  <Label>Budget Maximum (INR)</Label>
                  <Input type="number" required value={form.budgetMax} onChange={(e) => setForm((f) => ({ ...f, budgetMax: Number(e.target.value) || 0 }))} />
                </div>
                <div className="sm:col-span-3 space-y-1.5">
                  <Label>Preferred Localities</Label>
                  <div className="flex flex-wrap gap-2">
                    {(selectedCity?.localities || []).map((loc) => {
                      const active = form.preferredLocalityIds.includes(loc.id);
                      return (
                        <button
                          key={loc.id}
                          type="button"
                          onClick={() =>
                            setForm((f) => ({
                              ...f,
                              preferredLocalityIds: active
                                ? f.preferredLocalityIds.filter((x) => x !== loc.id)
                                : [...f.preferredLocalityIds, loc.id],
                            }))
                          }
                          className={`rounded-full border px-3 py-1 text-xs font-semibold cursor-pointer ${
                            active ? 'border-[#991B1B] bg-[#991B1B] text-white' : 'border-[#E5E5E5] bg-white text-[#101010]'
                          }`}
                        >
                          {loc.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <Label>Min Area (sq.ft)</Label>
                  <Input type="number" value={form.minAreaSqFt} onChange={(e) => setForm((f) => ({ ...f, minAreaSqFt: Number(e.target.value) || 0 }))} />
                </div>
                <div>
                  <Label>Min Bedrooms</Label>
                  <Input type="number" value={form.minBedrooms} onChange={(e) => setForm((f) => ({ ...f, minBedrooms: Number(e.target.value) || 0 }))} />
                </div>
                <div>
                  <Label>Urgency</Label>
                  <Select value={form.urgencyLevel} onChange={(e) => setForm((f) => ({ ...f, urgencyLevel: e.target.value }))}>
                    <option value="IMMEDIATE">IMMEDIATE</option>
                    <option value="STANDARD">STANDARD</option>
                    <option value="FLEXIBLE">FLEXIBLE</option>
                  </Select>
                </div>
                <div className="sm:col-span-3">
                  <Label>Requirement Summary</Label>
                  <Textarea rows={3} required minLength={15} value={form.requirementsSummary} onChange={(e) => setForm((f) => ({ ...f, requirementsSummary: e.target.value }))} />
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-4">
            <Card>
              <CardHeader><CardTitle className="text-base">3. Buyer Genuinity &amp; Mandate</CardTitle></CardHeader>
              <CardContent className="space-y-3 text-xs">
                {genuinityChecks.map((item, idx) => (
                  <label key={item.key} className="flex items-start gap-2 cursor-pointer text-[#101010]">
                    <input
                      type="checkbox"
                      checked={item.passed}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setGenuinityChecks((prev) => prev.map((r, i) => (i === idx ? { ...r, passed: checked } : r)));
                      }}
                      className="mt-0.5 h-4 w-4 accent-[#991B1B]"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
                <div>
                  <Label>Genuinity Validation Notes</Label>
                  <Textarea rows={2} required value={form.genuinityNotes} onChange={(e) => setForm((f) => ({ ...f, genuinityNotes: e.target.value }))} />
                </div>
                <PrivateFileUploader
                  presignEndpoint="/b2b-intake/mandate/presign"
                  client={businessApi}
                  label="Upload Buyer Mandate Proof (Optional)"
                  currentFileName={form.commissionMandateDocName}
                  onUploaded={(res) =>
                    setForm((f) => ({ ...f, commissionMandateDocKey: res.objectKey, commissionMandateDocName: res.fileName }))
                  }
                />
                <MandateConsentBox
                  title="Buyer-Side Commission Mandate"
                  mandateText="I confirm genuine buyer/tenant qualification and buyer-side commission mandate consent without creating a customer account."
                  mandateAccepted={form.commissionMandateAccepted}
                  onMandateAcceptedChange={(v) => setForm((f) => ({ ...f, commissionMandateAccepted: v }))}
                  disclaimerAccepted={form.disclaimerAccepted}
                  onDisclaimerAcceptedChange={(v) => setForm((f) => ({ ...f, disclaimerAccepted: v }))}
                />
                <Button type="submit" variant="primary" className="w-full" loading={submitMut.isPending}>
                  Submit Requirement for Verification
                </Button>
              </CardContent>
            </Card>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {(requirements || []).map((req) => (
          <Card key={req.id}>
            <CardContent className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-xs">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="dark">{req.referenceCode}</Badge>
                  <Badge tone="info">{req.purpose}</Badge>
                  <Badge tone={req.verificationStatus === 'VERIFIED' ? 'success' : 'warning'}>
                    {req.verificationStatus}
                  </Badge>
                  <Badge tone={req.availabilityStatus === 'OPEN_FOR_MATCHING' ? 'success' : 'neutral'}>
                    {req.availabilityStatus}
                  </Badge>
                </div>
                <p className="text-sm font-extrabold text-[#101010]">
                  {req.preferredPropertyTypes.join(', ')} in {req.city.name}
                </p>
                <p className="text-[#525252]">
                  Budget: {formatCurrencyAmount(Number(req.budgetMin), req.currency)} –{' '}
                  {formatCurrencyAmount(Number(req.budgetMax), req.currency)} • Buyer: {req.buyerName} ({req.buyerPhone})
                </p>
                {req.verificationNotes && (
                  <p className="text-[#525252]"><strong>Admin Note:</strong> {req.verificationNotes}</p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Badge tone={req.genuinityValidated ? 'success' : 'warning'}>Genuinity Validated</Badge>
                {req.requiresMentorSupervision && !req.mentorApproved && req.mentorUserId === user?.id && (
                  <Button size="sm" variant="primary" onClick={() => mentorApproveMut.mutate(req.id)}>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Mentor Approve
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
