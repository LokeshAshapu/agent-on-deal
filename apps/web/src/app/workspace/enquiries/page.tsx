'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ClipboardCheck, ShieldAlert } from 'lucide-react';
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
import { businessApi, useBusinessStore } from '@/lib/business-store';

interface ChecklistRow {
  key: string;
  label: string;
  required: boolean;
  completed: boolean;
  docStatus: 'AVAILABLE' | 'MISSING' | 'IN_PROGRESS';
  missingDocGuidance: string;
  targetAcquisitionDate: string;
}

interface PropertyEnquiryRow {
  id: string;
  sellerName: string;
  sellerPhone: string;
  checklistTemplateCode: string;
  allRequiredChecklistPassed: boolean;
  requiresMentorSupervision: boolean;
  mentorApproved: boolean;
  mentorUserId?: string | null;
  verificationStatus: string;
  matchingAvailability: string;
  verificationNotes?: string | null;
  missingDocsAdviceSummary?: string | null;
  listing: {
    id: string;
    referenceCode: string;
    title: string;
    purpose: string;
    price: string | number;
    currency: string;
    property: { propertyType: string; city: { name: string }; locality: { name: string } };
  };
  submittingAgent: { id: string; fullName: string };
}

export default function AgentPropertyEnquiriesPage() {
  const queryClient = useQueryClient();
  const { user } = useBusinessStore();
  const [notice, setNotice] = React.useState<{ ok?: string; err?: string }>({});
  const [showForm, setShowForm] = React.useState(false);

  const [form, setForm] = React.useState({
    title: '',
    description: '',
    purpose: 'RESALE',
    category: 'RESIDENTIAL',
    propertyType: 'APARTMENT',
    stateId: '',
    cityId: '',
    localityId: '',
    addressLine: '',
    postalCode: '',
    price: 12500000,
    bedrooms: 3,
    bathrooms: 2,
    builtUpAreaSqFt: 1650,
    sellerName: '',
    sellerPhone: '+91',
    sellerWhatsapp: '',
    sellerEmail: '',
    sellerOwnershipNote: '',
    missingDocsAdviceSummary: '',
    expectedDocCompletionDate: '',
    commissionMandateTermsText: 'Seller agrees standard brokerage mandate upon registered sale/lease via AOD.',
    commissionMandateDocKey: '',
    commissionMandateDocName: '',
    commissionMandateAccepted: false,
    disclaimerAccepted: false,
  });

  const [checklistItems, setChecklistItems] = React.useState<ChecklistRow[]>([]);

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

  const states = React.useMemo(() => hierarchy?.countries.flatMap((c) => c.states) || [], [hierarchy]);
  const cities = React.useMemo(
    () => states.find((s) => s.id === form.stateId)?.cities || states[0]?.cities || [],
    [states, form.stateId],
  );
  const localities = React.useMemo(
    () => cities.find((c) => c.id === form.cityId)?.localities || cities[0]?.localities || [],
    [cities, form.cityId],
  );

  React.useEffect(() => {
    if (states.length && !form.stateId) {
      const s = states[0]!;
      const c = s.cities[0];
      const l = c?.localities[0];
      setForm((p) => ({ ...p, stateId: s.id, cityId: c?.id || '', localityId: l?.id || '' }));
    }
  }, [states, form.stateId]);

  const { data: checklistTemplate } = useQuery({
    queryKey: ['b2b-checklist', form.propertyType, form.purpose],
    queryFn: async () =>
      (
        await businessApi.get<{
          templateCode: string;
          items: Array<{ key: string; label: string; required: boolean; defaultGuidance: string }>;
        }>('/b2b-intake/checklists', { propertyType: form.propertyType, purpose: form.purpose })
      ).data,
  });

  React.useEffect(() => {
    if (checklistTemplate?.items) {
      setChecklistItems(
        checklistTemplate.items.map((it) => ({
          key: it.key,
          label: it.label,
          required: it.required,
          completed: true,
          docStatus: 'AVAILABLE',
          missingDocGuidance: it.defaultGuidance,
          targetAcquisitionDate: '',
        })),
      );
    }
  }, [checklistTemplate]);

  const { data: enquiries } = useQuery({
    queryKey: ['biz-property-enquiries'],
    queryFn: async () => (await businessApi.get<PropertyEnquiryRow[]>('/b2b-intake/property-enquiries/mine')).data,
  });

  const submitMut = useMutation({
    mutationFn: async () =>
      businessApi.post('/b2b-intake/property-enquiries', {
        title: form.title,
        description: form.description,
        purpose: form.purpose,
        category: form.category,
        propertyType: form.propertyType,
        stateId: form.stateId,
        cityId: form.cityId,
        localityId: form.localityId,
        addressLine: form.addressLine,
        postalCode: form.postalCode,
        price: Number(form.price),
        bedrooms: Number(form.bedrooms),
        bathrooms: Number(form.bathrooms),
        builtUpAreaSqFt: Number(form.builtUpAreaSqFt),
        sellerName: form.sellerName,
        sellerPhone: form.sellerPhone,
        sellerWhatsapp: form.sellerWhatsapp || undefined,
        sellerEmail: form.sellerEmail || undefined,
        sellerOwnershipNote: form.sellerOwnershipNote || undefined,
        checklistTemplateCode: checklistTemplate?.templateCode || 'GENERAL_RESIDENTIAL',
        checklistItems: checklistItems.map((c) => ({
          key: c.key,
          label: c.label,
          required: c.required,
          completed: c.docStatus === 'AVAILABLE',
          docStatus: c.docStatus,
          missingDocGuidance: c.missingDocGuidance || undefined,
          targetAcquisitionDate: c.targetAcquisitionDate || undefined,
        })),
        missingDocsAdviceSummary: form.missingDocsAdviceSummary || undefined,
        expectedDocCompletionDate: form.expectedDocCompletionDate || undefined,
        commissionMandateAccepted: form.commissionMandateAccepted,
        commissionMandateTermsText: form.commissionMandateTermsText,
        ...(form.commissionMandateDocKey ? { commissionMandateDocKey: form.commissionMandateDocKey } : {}),
        disclaimerAccepted: form.disclaimerAccepted,
      }),
    onSuccess: () => {
      setShowForm(false);
      setNotice({ ok: 'Agent Property Enquiry recorded (no seller user account created) and queued for verification.' });
      void queryClient.invalidateQueries({ queryKey: ['biz-property-enquiries'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Unable to submit property enquiry' }),
  });

  const mentorApproveMut = useMutation({
    mutationFn: async (id: string) => businessApi.post(`/b2b-intake/property-enquiries/${id}/mentor-approve`),
    onSuccess: () => {
      setNotice({ ok: 'Mentored property enquiry signed off cleanly.' });
      void queryClient.invalidateQueries({ queryKey: ['biz-property-enquiries'] });
    },
    onError: (err) => setNotice({ err: err instanceof Error ? err.message : 'Mentor sign-off failed' }),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#101010]">
            Agent Property Enquiries (Sale &amp; Lease Intake)
          </h1>
          <p className="text-xs text-[#525252]">
            Record seller representation details internally (no customer account created), complete property-type checklists, and upload commission mandates.
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={() => setShowForm((v) => !v)}>
          <ClipboardCheck className="h-4 w-4" aria-hidden="true" /> {showForm ? 'Close Wizard' : 'New Property Enquiry'}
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
              <CardHeader><CardTitle className="text-base">1. Seller Contact Details (Internal Agent Record Only)</CardTitle></CardHeader>
              <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                <div>
                  <Label>Seller Full Name</Label>
                  <Input required value={form.sellerName} onChange={(e) => setForm((f) => ({ ...f, sellerName: e.target.value }))} />
                </div>
                <div>
                  <Label>Seller Phone (E.164)</Label>
                  <Input required value={form.sellerPhone} onChange={(e) => setForm((f) => ({ ...f, sellerPhone: e.target.value }))} />
                </div>
                <div>
                  <Label>Seller WhatsApp</Label>
                  <Input value={form.sellerWhatsapp} onChange={(e) => setForm((f) => ({ ...f, sellerWhatsapp: e.target.value }))} />
                </div>
                <div>
                  <Label>Seller Email (Optional)</Label>
                  <Input type="email" value={form.sellerEmail} onChange={(e) => setForm((f) => ({ ...f, sellerEmail: e.target.value }))} />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="text-base">2. Property Details (Sale / Lease)</CardTitle></CardHeader>
              <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                <div className="sm:col-span-2">
                  <Label>Enquiry Property Title</Label>
                  <Input required minLength={8} value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="3 BHK Corner Residence in Indiranagar" />
                </div>
                <div>
                  <Label>Purpose</Label>
                  <Select value={form.purpose} onChange={(e) => setForm((f) => ({ ...f, purpose: e.target.value }))}>
                    <option value="RESALE">Sale (Resale)</option>
                    <option value="LEASE">Lease / Commercial Rent</option>
                    <option value="RENT">Residential Rent</option>
                  </Select>
                </div>
                <div>
                  <Label>Category</Label>
                  <Select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
                    <option value="RESIDENTIAL">RESIDENTIAL</option>
                    <option value="COMMERCIAL">COMMERCIAL</option>
                  </Select>
                </div>
                <div>
                  <Label>Property Type</Label>
                  <Select value={form.propertyType} onChange={(e) => setForm((f) => ({ ...f, propertyType: e.target.value }))}>
                    <option value="APARTMENT">APARTMENT</option>
                    <option value="VILLA">VILLA</option>
                    <option value="INDEPENDENT_HOUSE">INDEPENDENT_HOUSE</option>
                    <option value="RESIDENTIAL_PLOT">RESIDENTIAL_PLOT</option>
                    <option value="OFFICE_SPACE">OFFICE_SPACE</option>
                    <option value="COMMERCIAL_LAND">COMMERCIAL_LAND</option>
                    <option value="WAREHOUSE">WAREHOUSE</option>
                  </Select>
                </div>
                <div>
                  <Label>Expected Price / Monthly Lease (INR)</Label>
                  <Input type="number" required value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: Number(e.target.value) || 0 }))} />
                </div>
                <div>
                  <Label>State</Label>
                  <Select value={form.stateId} onChange={(e) => setForm((f) => ({ ...f, stateId: e.target.value }))}>
                    {states.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </Select>
                </div>
                <div>
                  <Label>City</Label>
                  <Select value={form.cityId} onChange={(e) => setForm((f) => ({ ...f, cityId: e.target.value }))}>
                    {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </Select>
                </div>
                <div>
                  <Label>Locality</Label>
                  <Select value={form.localityId} onChange={(e) => setForm((f) => ({ ...f, localityId: e.target.value }))}>
                    {localities.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </Select>
                </div>
                <div>
                  <Label>Built-up Area (sq.ft)</Label>
                  <Input type="number" value={form.builtUpAreaSqFt} onChange={(e) => setForm((f) => ({ ...f, builtUpAreaSqFt: Number(e.target.value) || 0 }))} />
                </div>
                <div>
                  <Label>Bedrooms</Label>
                  <Input type="number" value={form.bedrooms} onChange={(e) => setForm((f) => ({ ...f, bedrooms: Number(e.target.value) || 0 }))} />
                </div>
                <div>
                  <Label>Postal Code</Label>
                  <Input required value={form.postalCode} onChange={(e) => setForm((f) => ({ ...f, postalCode: e.target.value }))} placeholder="560038" />
                </div>
                <div className="sm:col-span-3">
                  <Label>Property Address Line</Label>
                  <Input required value={form.addressLine} onChange={(e) => setForm((f) => ({ ...f, addressLine: e.target.value }))} />
                </div>
                <div className="sm:col-span-3">
                  <Label>Description &amp; Highlights</Label>
                  <Textarea rows={3} required minLength={20} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="text-base">3. Property-Type Verification Checklist ({checklistTemplate?.templateCode})</CardTitle></CardHeader>
              <CardContent className="space-y-3 text-xs">
                {checklistItems.map((item, idx) => (
                  <div key={item.key} className="rounded-lg border border-[#E5E5E5] p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#101010]">
                        {item.label} {item.required && <span className="text-[#991B1B]">*</span>}
                      </span>
                      <Select
                        value={item.docStatus}
                        onChange={(e) => {
                          const val = e.target.value as ChecklistRow['docStatus'];
                          setChecklistItems((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, docStatus: val, completed: val === 'AVAILABLE' } : row)),
                          );
                        }}
                        className="h-8 w-40 text-xs"
                      >
                        <option value="AVAILABLE">Document Available</option>
                        <option value="MISSING">Missing (Needs Acquisition)</option>
                        <option value="IN_PROGRESS">Acquisition In Progress</option>
                      </Select>
                    </div>
                    {item.docStatus !== 'AVAILABLE' && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <Input
                          className="sm:col-span-2"
                          value={item.missingDocGuidance}
                          onChange={(e) => {
                            const val = e.target.value;
                            setChecklistItems((prev) => prev.map((row, i) => (i === idx ? { ...row, missingDocGuidance: val } : row)));
                          }}
                          placeholder="Advisory notes on how to acquire missing document..."
                        />
                        <Input
                          type="date"
                          value={item.targetAcquisitionDate}
                          onChange={(e) => {
                            const val = e.target.value;
                            setChecklistItems((prev) => prev.map((row, i) => (i === idx ? { ...row, targetAcquisitionDate: val } : row)));
                          }}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          <div className="space-y-4">
            <Card>
              <CardHeader><CardTitle className="text-base">4. Seller Commission Mandate &amp; Upload</CardTitle></CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div>
                  <Label>Commission Mandate Terms Summary</Label>
                  <Textarea
                    rows={3}
                    value={form.commissionMandateTermsText}
                    onChange={(e) => setForm((f) => ({ ...f, commissionMandateTermsText: e.target.value }))}
                  />
                </div>
                <PrivateFileUploader
                  presignEndpoint="/b2b-intake/mandate/presign"
                  client={businessApi}
                  label="Upload Signed Mandate Proof (Optional PDF/Img)"
                  currentFileName={form.commissionMandateDocName}
                  onUploaded={(res) =>
                    setForm((f) => ({ ...f, commissionMandateDocKey: res.objectKey, commissionMandateDocName: res.fileName }))
                  }
                />
                <MandateConsentBox
                  title="Seller Representation Consent"
                  mandateText="I confirm that the seller provided explicit brokerage mandate authorization without creating a customer account, and all checklist details reflect verified property state."
                  mandateAccepted={form.commissionMandateAccepted}
                  onMandateAcceptedChange={(v) => setForm((f) => ({ ...f, commissionMandateAccepted: v }))}
                  disclaimerAccepted={form.disclaimerAccepted}
                  onDisclaimerAcceptedChange={(v) => setForm((f) => ({ ...f, disclaimerAccepted: v }))}
                />
                <Button type="submit" variant="primary" className="w-full" loading={submitMut.isPending}>
                  Submit Property Enquiry for Verification
                </Button>
              </CardContent>
            </Card>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {(enquiries || []).map((enq) => (
          <Card key={enq.id}>
            <CardContent className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-xs">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="dark">{enq.listing.referenceCode}</Badge>
                  <Badge tone="info">{enq.listing.purpose}</Badge>
                  <Badge tone={enq.verificationStatus === 'VERIFIED' ? 'success' : 'warning'}>
                    {enq.verificationStatus}
                  </Badge>
                  <Badge tone={enq.matchingAvailability === 'OPEN_FOR_MATCHING' ? 'success' : 'neutral'}>
                    {enq.matchingAvailability}
                  </Badge>
                </div>
                <p className="text-sm font-extrabold text-[#101010]">{enq.listing.title}</p>
                <p className="text-[#525252]">
                  {enq.listing.property.locality.name}, {enq.listing.property.city.name} •{' '}
                  {formatCurrencyAmount(Number(enq.listing.price), enq.listing.currency)} • Seller: {enq.sellerName} ({enq.sellerPhone})
                </p>
                {enq.verificationNotes && (
                  <p className="text-[#525252]"><strong>Admin Note:</strong> {enq.verificationNotes}</p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Badge tone={enq.allRequiredChecklistPassed ? 'success' : 'warning'}>
                  {enq.allRequiredChecklistPassed ? 'Checklist Complete' : 'Docs Pending'}
                </Badge>
                {enq.requiresMentorSupervision && !enq.mentorApproved && enq.mentorUserId === user?.id && (
                  <Button size="sm" variant="primary" onClick={() => mentorApproveMut.mutate(enq.id)}>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Mentor Approve
                  </Button>
                )}
                {enq.requiresMentorSupervision && !enq.mentorApproved && (
                  <Badge tone="warning" className="inline-flex items-center gap-1">
                    <ShieldAlert className="h-3 w-3" /> Awaiting Mentor Sign-Off
                  </Badge>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
