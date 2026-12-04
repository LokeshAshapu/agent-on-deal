'use client';

import * as React from 'react';
import { CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import type { DisclosurePolicyStatus, DisclosureStage } from '@aod/api-client';
import { Badge, Card, CardContent } from '@aod/ui';

interface DisclosureStepperProps {
  effectiveStage: DisclosureStage;
  stage3Locked: boolean;
  policy: DisclosurePolicyStatus;
}

export function DisclosureStepper({ effectiveStage, stage3Locked, policy }: DisclosureStepperProps) {
  const stage2Active =
    effectiveStage === 'STAGE_2_MATCHED' || effectiveStage === 'STAGE_3_FULL_DISCLOSURE';

  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#181818]">Progressive Disclosure Governance</h2>
          <Badge tone={stage3Locked ? 'red' : 'success'}>
            {stage3Locked ? `Confidential Vault Locked (${policy.policyCode})` : 'Full Disclosure Active'}
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#15803D]">1 · Anonymized Discovery</span>
              <CheckCircle2 className="h-4 w-4 text-[#15803D]" />
            </div>
            <p className="mt-1 text-[#166534]">
              City, approximate locality, asking/budget range, configuration, and match score. Agent contacts &amp;
              exact addresses remain hidden.
            </p>
          </div>

          <div
            className={`rounded-lg border p-3 text-xs ${
              stage2Active ? 'border-[#BBF7D0] bg-[#ECFDF5]' : 'border-[#E6E6E6] bg-[#F7F7F8]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className={`font-bold ${stage2Active ? 'text-[#15803D]' : 'text-[#181818]'}`}>
                2 · Mutual Match Collaboration
              </span>
              <ShieldCheck className={`h-4 w-4 ${stage2Active ? 'text-[#15803D]' : 'text-[#616161]'}`} />
            </div>
            <p className="mt-1 text-[#616161]">
              Unlocks verified partner agent identity, phone/email contact, commission share, and direct B2B messaging.
            </p>
          </div>

          <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#991B1B]">3 · Confidential Full Disclosure</span>
              <Lock className="h-4 w-4 text-[#991B1B]" />
            </div>
            <p className="mt-1 text-[#7F1D1D]">
              Exact street/unit address, GPS coordinates, owner/buyer identity, and legal documents stay permanently
              locked until explicit client policy approval.
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
