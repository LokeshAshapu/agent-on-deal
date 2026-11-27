export interface MatchEvaluationInput {
  property: {
    id: string;
    submittingAgentUserId: string;
    verificationStatus: string;
    matchingAvailability: string;
    purpose: string;
    category: string;
    propertyType: string;
    cityId: string;
    localityId: string;
    price: number;
    areaSqFt: number | null;
    bedrooms: number | null;
  };
  requirement: {
    id: string;
    submittingAgentUserId: string;
    verificationStatus: string;
    availabilityStatus: string;
    purpose: string;
    propertyCategory: string;
    preferredPropertyTypes: string[];
    cityId: string;
    preferredLocalityIds: string[];
    budgetMin: number;
    budgetMax: number;
    minAreaSqFt: number | null;
    maxAreaSqFt: number | null;
    minBedrooms: number | null;
  };
  config: {
    priceTolerancePct: number;
    areaTolerancePct: number;
    minCompatibilityScore: number;
  };
}

export interface MatchEvaluationOutput {
  compatible: boolean;
  compatibilityScore: number;
  priceVariancePct: number;
  matchingReasons: string[];
  differences: string[];
}

export function evaluateMatchCompatibility(input: MatchEvaluationInput): MatchEvaluationOutput;

export function getOrCreateMatchingConfig(prisma: unknown): Promise<{
  id: string;
  configKey: string;
  priceTolerancePct: number;
  areaTolerancePct: number;
  minCompatibilityScore: number;
  suggestedPropertyAgentPct: number | null;
  suggestedRequirementAgentPct: number | null;
  suggestedPlatformFeePct: number | null;
  splitGuidanceNotes: string | null;
  updatedAt: Date;
}>;

export function runAgentMatchingSweep(
  prisma: unknown,
  options?: {
    onMatchCreated?: (
      match: { id: string; propertyAgentUserId: string; requirementAgentUserId: string; [key: string]: unknown },
      enquiry: { submittingAgentUserId: string; [key: string]: unknown },
      requirement: { submittingAgentUserId: string; [key: string]: unknown },
      evaluation: MatchEvaluationOutput,
    ) => void;
  },
): Promise<{
  createdCount: number;
  updatedCount: number;
  priceTolerancePct: number;
}>;
