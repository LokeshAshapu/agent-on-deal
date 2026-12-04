export interface DealRoomPayload {
  id: string;
  dealCode: string;
  matchId: string;
  stage: string;
  agreedPrice: number | null;
  currency: string;
  agreedTermsSummary: string | null;
  assistedCreditGranted: boolean;
  closedAt: string | null;
  viewerRole: 'PROPERTY_AGENT' | 'REQUIREMENT_AGENT' | 'MENTOR' | 'ADMIN';
  propertyAgent: {
    id: string;
    fullName: string;
    agentOnboardingProfile?: {
      rankingTier: string;
      rankingScore: number;
      legalEligible: boolean;
    } | null;
  };
  requirementAgent: {
    id: string;
    fullName: string;
    agentOnboardingProfile?: {
      rankingTier: string;
      rankingScore: number;
      legalEligible: boolean;
    } | null;
  };
  mentor?: { id: string; fullName: string } | null;
  propertySummary: {
    enquiryId: string;
    referenceCode: string;
    title: string;
    purpose: string;
    propertyType: string;
    listingPrice: number;
    cityName: string;
    localityName: string;
    sellerPartyPrivate: { sellerName: string; sellerPhone: string } | null;
  };
  requirementSummary: {
    requirementId: string;
    referenceCode: string;
    purpose: string;
    budgetMin: number;
    budgetMax: number;
    cityName: string;
    requirementsSummary: string;
    buyerPartyPrivate: { buyerName: string; buyerPhone: string } | null;
  };
  messages: Array<{
    id: string;
    body: string;
    createdAt: string;
    sender: { id: string; fullName: string };
  }>;
  activities: Array<{
    id: string;
    actorUserId: string;
    entryType: string;
    title: string;
    details: string;
    acknowledgedByCounterparty: boolean;
    acknowledgedAt?: string | null;
    createdAt: string;
  }>;
  advancePayments: Array<{
    id: string;
    amount: number;
    currency: string;
    paymentMode: string;
    transactionReference: string;
    paymentDate: string;
    proofFileName: string;
    verificationStatus: string;
    verificationNotes?: string | null;
  }>;
  registration: {
    id: string;
    proposedDate: string;
    actualRegistrationDate?: string | null;
    registrarOffice?: string | null;
    status: string;
    delayReasonsJson: Array<{ reason: string; recordedAt: string }>;
    completionProofFileName?: string | null;
    propertyAgentPresent: boolean;
    requirementAgentPresent: boolean;
  } | null;
  commissionSplit: {
    id: string;
    proposedByUserId: string;
    propertyAgentSharePct: number;
    requirementAgentSharePct: number;
    platformFeePct: number;
    totalExpectedCommission: number | null;
    splitNotes?: string | null;
    propertyAgentAgreed: boolean;
    requirementAgentAgreed: boolean;
    status: 'PROPOSED' | 'REVISION_REQUESTED' | 'MUTUALLY_AGREED';
    lockedTermsSnapshotJson?: Record<string, unknown> | null;
  } | null;
  settlement: {
    id: string;
    sellerCommissionAmount: number;
    sellerBankTransferRef?: string | null;
    sellerPaymentStatus: string;
    buyerCommissionAmount: number;
    buyerBankTransferRef?: string | null;
    buyerPaymentStatus: string;
    computedPropertyAgentPayout: number | null;
    computedRequirementAgentPayout: number | null;
    computedPlatformFee: number | null;
    settlementStatus: string;
    settlementNotes?: string | null;
  } | null;
  failures: Array<{
    id: string;
    failureCategory: string;
    reasonDetails: string;
    reopenProperty: boolean;
    reopenRequirement: boolean;
    replacementRequestedFor: string;
    createdAt: string;
  }>;
  advisoryGuidance?: {
    isAdvisoryOnly: boolean;
    suggestedPropertyAgentPct: number | null;
    suggestedRequirementAgentPct: number | null;
    suggestedPlatformFeePct: number | null;
    splitGuidanceNotes?: string | null;
  };
}
