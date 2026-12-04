'use client';

import * as React from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Skeleton, Textarea } from '@aod/ui';
import { apiClient } from '@/lib/store';

interface ServiceCategoryItem {
  id: string;
  name: string;
  description?: string | null;
  disclaimer?: string | null;
  providers: Array<{
    id: string;
    businessName: string;
    description: string;
    contactEmail: string;
    contactPhone: string;
    verificationStatus: string;
    city?: { name: string } | null;
  }>;
}

export default function HomeServicesPage() {
  const [selectedProviderId, setSelectedProviderId] = React.useState<string | null>(null);
  const [contactName, setContactName] = React.useState('');
  const [contactPhone, setContactPhone] = React.useState('+91');
  const [notes, setNotes] = React.useState('');
  const [okMsg, setOkMsg] = React.useState<string | null>(null);

  const { data: categories, isLoading } = useQuery({
    queryKey: ['home-services'],
    queryFn: async () => (await apiClient.get<ServiceCategoryItem[]>('/home-services')).data,
  });

  const enquireMut = useMutation({
    mutationFn: async () => {
      if (!selectedProviderId) return;
      return apiClient.post(`/home-services/${selectedProviderId}/enquiry`, {
        contactName,
        contactPhone,
        notes,
      });
    },
    onSuccess: () => {
      setOkMsg('Referral request sent to the verified partner.');
      setSelectedProviderId(null);
      setNotes('');
    },
  });

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      <div className="border-b border-[#E5E5E5] pb-5">
        <h1 className="text-3xl font-extrabold text-[#101010]">Home & Property Services</h1>
        <p className="mt-1 text-sm text-[#525252]">
          Partner directory for home loans, independent title legal reviews, inspections, interiors, and movers.
        </p>
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#FDE68A] bg-[#FEF3C7] p-3 text-xs text-[#101010]">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>
            Disclosures: AGENT ON DEAL facilitates referrals to approved independent partner firms and does not directly perform regulated legal, banking, or valuation services.
          </span>
        </div>
      </div>

      {okMsg && (
        <div className="rounded-lg bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">{okMsg}</div>
      )}

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="space-y-8">
          {(categories || []).map((cat) => (
            <section key={cat.id} className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-[#101010]">{cat.name}</h2>
                <p className="text-xs text-[#525252]">{cat.description}</p>
              </div>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                {cat.providers.map((prov) => (
                  <Card key={prov.id}>
                    <CardContent className="p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-base font-bold text-[#101010]">{prov.businessName}</h3>
                        {prov.verificationStatus === 'VERIFIED' && (
                          <Badge tone="success"><CheckCircle2 className="h-3 w-3" /> Approved Partner</Badge>
                        )}
                      </div>
                      <p className="text-xs text-[#525252]">{prov.description}</p>
                      <div className="flex items-center justify-between border-t border-[#E5E5E5] pt-3 text-xs">
                        <span>{prov.city?.name || 'Multi-city'} • {prov.contactPhone}</span>
                        <Button size="sm" variant="outline" onClick={() => setSelectedProviderId(prov.id)}>
                          Request Referral
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {selectedProviderId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#101010]/60 p-4">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle>Request Partner Consultation</CardTitle>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  enquireMut.mutate();
                }}
                className="space-y-3"
              >
                <div>
                  <Label htmlFor="sp-name">Your Name</Label>
                  <Input id="sp-name" required value={contactName} onChange={(e) => setContactName(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="sp-phone">Phone (E.164)</Label>
                  <Input id="sp-phone" required value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="sp-notes">Requirement Summary</Label>
                  <Textarea id="sp-notes" required value={notes} onChange={(e) => setNotes(e.target.value)} />
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setSelectedProviderId(null)}>Cancel</Button>
                  <Button type="submit" variant="primary" loading={enquireMut.isPending}>Submit Request</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </main>
  );
}
