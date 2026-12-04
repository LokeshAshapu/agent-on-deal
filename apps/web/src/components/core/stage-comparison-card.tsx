'use client';

import * as React from 'react';
import { Download, FileText, Lock, Mail, Phone, ShieldCheck } from 'lucide-react';
import type { DisclosedAgentContact, DisclosedInventoryView, DisclosedRequirementView } from '@aod/api-client';
import { formatCurrencyAmount } from '@aod/design-system';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@aod/ui';
import { businessApi } from '@/lib/business-store';
import { formatEnumLabel } from './status-helpers';

interface StageComparisonCardProps {
  inventory: DisclosedInventoryView;
  requirement: DisclosedRequirementView;
}

function PartnerContactBox({
  label,
  unlocked,
  contact,
}: {
  label: string;
  unlocked: boolean;
  contact?: DisclosedAgentContact | null;
}) {
  if (!unlocked || !contact) {
    return (
      <div className="rounded-lg border border-[#E6E6E6] bg-[#F7F7F8] p-3 text-xs text-[#616161]">
        <div className="flex items-center gap-1.5 font-semibold text-[#181818]">
          <Lock className="h-3.5 w-3.5 text-[#991B1B]" /> {label}: Protected Until Connected
        </div>
        <p className="mt-1">Direct partner identity and contact unlock once match is accepted.</p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] p-3 text-xs text-[#14532D] space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 font-bold">
          <ShieldCheck className="h-3.5 w-3.5 text-[#15803D]" /> {label}
        </span>
        <Badge tone="success">{formatEnumLabel(contact.verificationStatus)}</Badge>
      </div>
      <p className="font-semibold text-[#181818]">
        {contact.fullName} {contact.agencyName ? `· ${contact.agencyName}` : ''}
      </p>
      <div className="flex flex-wrap gap-3 text-[11px]">
        <span className="inline-flex items-center gap-1">
          <Mail className="h-3 w-3" /> {contact.email}
        </span>
        {contact.phone ? (
          <span className="inline-flex items-center gap-1">
            <Phone className="h-3 w-3" /> {contact.phone}
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function StageComparisonCard({ inventory, requirement }: StageComparisonCardProps) {
  const [docNote, setDocNote] = React.useState<string | null>(null);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base">Seller Property Mandate</CardTitle>
            <Badge tone={!inventory.stage3Locked ? 'success' : 'dark'}>
              {!inventory.stage3Locked ? 'Full Details Unlocked' : 'Partner Connected'}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          {(inventory.media?.length ?? 0) > 0 ? (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {inventory.media.map((m) => (
                <img
                  key={m.id}
                  src={m.url}
                  alt={m.caption || inventory.title}
                  className="h-28 w-40 shrink-0 rounded-xl border border-[#E6E6E6] object-cover"
                />
              ))}
            </div>
          ) : null}
          <div>
            <h3 className="text-sm font-bold text-[#181818]">{inventory.title}</h3>
            <p className="mt-0.5 text-[#616161]">
              {inventory.approxAreaLabel} · {formatEnumLabel(inventory.propertyType)} ({formatEnumLabel(inventory.purpose)})
            </p>
            <p className="mt-2 font-bold text-base text-[#181818]">
              {formatCurrencyAmount(inventory.askingPrice, inventory.currency)}
            </p>
            <p className="mt-1 text-[#616161]">{inventory.summary}</p>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#E6E6E6] p-3">
            <div>
              <span className="text-[#616161]">Bedrooms:</span>{' '}
              <strong className="text-[#181818]">{inventory.bedrooms ?? '--'}</strong>
            </div>
            <div>
              <span className="text-[#616161]">Built-up Area:</span>{' '}
              <strong className="text-[#181818]">{inventory.builtUpAreaSqFt ?? '--'} sq.ft</strong>
            </div>
            <div>
              <span className="text-[#616161]">Commission Share:</span>{' '}
              <strong className="text-[#181818]">
                {inventory.commissionExpectationPct != null ? `${inventory.commissionExpectationPct}%` : 'Protected'}
              </strong>
            </div>
            <div>
              <span className="text-[#616161]">Mandate Ref:</span>{' '}
              <strong className="text-[#181818]">{inventory.sellerReferenceLabel || 'Partner Ref'}</strong>
            </div>
          </div>

          <PartnerContactBox
            label="Seller Agent"
            unlocked={inventory.agentContactUnlocked}
            contact={inventory.collaboratingAgent}
          />

          {inventory.disclosedStage === 'STAGE_3_FULL_DISCLOSURE' && !inventory.stage3Locked ? (
            <div className="rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] p-3 text-[#14532D] space-y-2">
              <div className="flex items-center gap-1.5 font-bold text-[#15803D]">
                <ShieldCheck className="h-3.5 w-3.5" /> Full Property Details &amp; Documents Unlocked
              </div>
              <p>
                Exact Address: <strong>{inventory.exactAddressLine ?? '--'}</strong>
                {inventory.landmark ? ` · Landmark: ${inventory.landmark}` : ''}
                {inventory.postalCode ? ` · PIN: ${inventory.postalCode}` : ''}
              </p>
              <p>
                Unit/Plot: <strong>{inventory.unitNumberOrPlotCode ?? '--'}</strong> · Coordinates:{' '}
                <strong>
                  {inventory.latitude != null && inventory.longitude != null
                    ? `${inventory.latitude}, ${inventory.longitude}`
                    : '--'}
                </strong>
              </p>
              <div className="border-t border-[#BBF7D0] pt-2 space-y-1.5">
                <p className="font-bold text-[#15803D]">
                  Disclosed Documents ({inventory.documents.length})
                </p>
                {inventory.documents.length === 0 ? (
                  <p className="text-[11px] text-[#14532D]/80">No private documents uploaded for this property yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {inventory.documents.map((doc) => (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={async () => {
                          try {
                            const res = (await businessApi.core.inventory.downloadDocument(inventory.id, doc.id)).data;
                            if (res.configured && res.downloadUrl) {
                              window.open(res.downloadUrl, '_blank', 'noopener,noreferrer');
                            } else {
                              setDocNote(res.message || `Document ready: ${doc.fileName}`);
                            }
                          } catch (err) {
                            setDocNote(err instanceof Error ? err.message : 'Unable to download document');
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#86EFAC] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#14532D] hover:bg-[#F0FDF4] cursor-pointer"
                      >
                        <FileText className="h-3.5 w-3.5 text-[#15803D]" />
                        <span>{doc.fileName}</span>
                        <Download className="h-3 w-3" />
                      </button>
                    ))}
                  </div>
                )}
                {docNote ? <p className="text-[11px] font-medium text-[#14532D]">{docNote}</p> : null}
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-[#7F1D1D] space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-[#991B1B]">
                <Lock className="h-3.5 w-3.5" /> Exact Address &amp; Documents Protected
              </div>
              <p>
                Exact Address: <strong>{inventory.exactAddressLine ?? 'Protected'}</strong> · Unit/Plot:{' '}
                <strong>{inventory.unitNumberOrPlotCode ?? 'Protected'}</strong>
              </p>
              <p>
                Coordinates:{' '}
                <strong>
                  {inventory.latitude == null && inventory.longitude == null ? 'Protected' : 'Unlocked'}
                </strong>{' '}
                · Documents: <strong>{inventory.documents.length}</strong>
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base">Buyer Requirement Brief</CardTitle>
            <Badge tone="dark">Partner Connected</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          <div>
            <h3 className="text-sm font-bold text-[#181818]">{requirement.title}</h3>
            <p className="mt-0.5 text-[#616161]">
              {requirement.city?.name || 'City'} ·{' '}
              {requirement.preferredLocalities.map((l) => l.name).join(', ')}
            </p>
            <p className="mt-2 font-bold text-base text-[#181818]">
              {formatCurrencyAmount(requirement.budgetMin, requirement.currency)} –{' '}
              {formatCurrencyAmount(requirement.budgetMax, requirement.currency)}
            </p>
            <p className="mt-1 text-[#616161]">{requirement.summary}</p>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#E6E6E6] p-3">
            <div>
              <span className="text-[#616161]">Min Bedrooms:</span>{' '}
              <strong className="text-[#181818]">{requirement.minBedrooms ?? '--'}+</strong>
            </div>
            <div>
              <span className="text-[#616161]">Min Area:</span>{' '}
              <strong className="text-[#181818]">{requirement.minAreaSqFt ?? '--'}+ sq.ft</strong>
            </div>
            <div>
              <span className="text-[#616161]">Facing:</span>{' '}
              <strong className="text-[#181818]">{formatEnumLabel(requirement.preferredFacing || 'FLEXIBLE')}</strong>
            </div>
            <div>
              <span className="text-[#616161]">Urgency:</span>{' '}
              <strong className="text-[#181818]">{requirement.urgencyLabel || 'Standard'}</strong>
            </div>
          </div>

          <PartnerContactBox
            label="Buyer Agent"
            unlocked={requirement.agentContactUnlocked}
            contact={requirement.collaboratingAgent}
          />

          <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-[#7F1D1D] space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-[#991B1B]">
              <Lock className="h-3.5 w-3.5" /> End-Buyer Client Identity Redacted
            </div>
            <p>
              Buyer Name, Phone, Email &amp; Funding Sanction Notes remain strictly excluded under confidential policy lock (
              {String(requirement.buyerIdentityRedacted)}).
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
