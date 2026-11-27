export * from './enums';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
  meta?: PaginationMeta & Record<string, unknown>;
  timestamp: string;
}

export interface ApiErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  timestamp: string;
}

export type ApiResponse<T> = ApiSuccessEnvelope<T> | ApiErrorEnvelope;

export interface IntegrationStatusItem {
  key: string;
  provider: string;
  category: 'storage' | 'payment' | 'maps' | 'email' | 'sms' | 'whatsapp' | 'search' | 'oauth' | 'monitoring';
  configured: boolean;
  mode: 'live' | 'sandbox' | 'unconfigured';
  missingEnvKeys: string[];
  message: string;
}

export interface AuthUserSession {
  id: string;
  email: string;
  phone?: string | null;
  fullName: string;
  avatarUrl?: string | null;
  emailVerified: boolean;
  phoneVerified?: boolean;
  twoFactorEnabled: boolean;
  roles: string[];
  organisations: Array<{
    organisationId: string;
    name: string;
    slug: string;
    type: string;
    memberRole: string;
    permissions: string[];
    branchId?: string | null;
    verificationStatus: string;
  }>;
}

export interface PropertySummaryDto {
  id: string;
  referenceCode: string;
  slug: string;
  title: string;
  purpose: string;
  category: string;
  propertyType: string;
  listingStatus: string;
  verificationStatus: string;
  isFeatured: boolean;
  isSponsored: boolean;
  postedByType: string;
  currency: string;
  price: number;
  pricePerSqFt?: number | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  builtUpAreaSqFt?: number | null;
  carpetAreaSqFt?: number | null;
  plotAreaSqFt?: number | null;
  furnishing?: string | null;
  constructionStatus?: string | null;
  reraNumber?: string | null;
  coverImageUrl?: string | null;
  cityName: string;
  localityName: string;
  stateName: string;
  countryCode: string;
  latitude?: number | null;
  longitude?: number | null;
  viewCount: number;
  favouriteCount: number;
  publishedAt?: string | null;
  postedBy?: {
    id: string;
    name: string;
    organisationName?: string | null;
    verificationStatus: string;
    slug?: string | null;
  };
}

export interface AgentEligibilitySnapshot {
  track: string;
  trainingStatus: string;
  completedModulesCount: number;
  requiredModulesCount: number;
  averageAssessmentScore: number;
  requiresReraRegistration: boolean;
  reraRegistrationNumber?: string | null;
  reraVerificationStatus: string;
  mentorshipStatus: string;
  assistedDealsCount: number;
  assistedDealsMilestoneTarget: number;
  mentorshipMilestoneCompleted: boolean;
  legalEligibilityStatus: string;
  legalEligible: boolean;
  independentWorkEligible: boolean;
  rankingScore: number;
  rankingTier: string;
  isApprovedSeniorMentor: boolean;
}
