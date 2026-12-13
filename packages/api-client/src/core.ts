import type {
  AuthUserSession,
  FacingDirection,
  FurnishingStatus,
  ListingPurpose,
  PropertyCategory,
  PropertyTypeCode,
  VerificationStatus,
} from '@aod/types';
import type { PaginationMeta } from '@aod/types';

export type CoreAgentApprovalStatus =
  | 'PENDING'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'CHANGES_REQUESTED';

export type CoreInventoryStatus =
  | 'DRAFT'
  | 'PENDING_REVIEW'
  | 'VERIFIED'
  | 'OPEN_FOR_MATCHING'
  | 'PAUSED'
  | 'SOLD'
  | 'UNAVAILABLE'
  | 'INACTIVE'
  | 'ARCHIVED';

export type CoreRequirementStatus =
  | 'DRAFT'
  | 'OPEN_FOR_MATCHING'
  | 'PAUSED'
  | 'FULFILLED'
  | 'CLOSED'
  | 'INACTIVE'
  | 'ARCHIVED';

export type DisclosureStage =
  | 'STAGE_1_DISCOVERY'
  | 'STAGE_2_MATCHED'
  | 'STAGE_3_FULL_DISCLOSURE';

export type CoreMatchStatus = 'REQUESTED' | 'STAGE2_ACCEPTED' | 'DECLINED' | 'EXPIRED';
export type CoreCollaborationStatus = 'ACTIVE' | 'PAUSED' | 'CLOSED' | 'CANCELLED';

export interface CoreCityRef {
  id: string;
  name: string;
  slug?: string;
}

export interface CoreLocalityRef {
  id: string;
  name: string;
  slug?: string;
}

export interface CoreAgentServiceArea {
  id: string;
  cityId: string;
  localityId: string | null;
  isPrimary: boolean;
  city?: CoreCityRef;
  locality?: CoreLocalityRef | null;
}

export interface CoreAgentProfile {
  id: string;
  userId: string;
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
  agencyOrganisationId: string | null;
  primaryCityId: string | null;
  licenseNumber: string | null;
  reraRegistrationNumber: string | null;
  reraStateCode: string | null;
  reraCertificateObjectKey: string | null;
  reraCertificateFileName: string | null;
  governmentIdObjectKey: string | null;
  experienceYears: number;
  specialisations: string[];
  languages: string[];
  verificationStatus: VerificationStatus;
  approvalStatus: CoreAgentApprovalStatus;
  approvalNotes: string | null;
  reviewedByUserId: string | null;
  reviewedAt: string | null;
  submittedForVerificationAt: string | null;
  isNetworkDirectoryVisible: boolean;
  showCompanyNamePublicly: boolean;
  preferredContactChannel: 'IN_APP' | 'EMAIL' | 'PHONE';
  rankingScore: number;
  primaryCity?: CoreCityRef | null;
  agencyOrganisation?: { id: string; name: string; slug: string } | null;
  serviceAreas?: CoreAgentServiceArea[];
}

export interface CoreAgentProfileResponse {
  user: {
    id: string;
    fullName: string;
    slug: string | null;
    email: string;
    phone: string | null;
    status: 'ACTIVE' | 'SUSPENDED' | 'PENDING';
    emailVerified: boolean;
    roles: string[];
  };
  agentProfile: CoreAgentProfile;
}

export interface CoreDashboardResponse {
  agent: {
    userId: string;
    fullName: string;
    email: string;
    emailVerified: boolean;
    accountStatus: 'ACTIVE' | 'SUSPENDED' | 'PENDING';
    approvalStatus: CoreAgentApprovalStatus;
    verificationStatus: VerificationStatus;
    primaryCity: CoreCityRef | null;
    canOperateInventoryAndRequirements: boolean;
  };
  capabilities: {
    sellInventoryEnabled: boolean;
    buyRequirementsEnabled: boolean;
  };
  metrics: {
    unreadNotifications: number;
    inventoryTotal: number;
    inventoryByStatus: Record<string, number>;
    requirementsTotal: number;
    requirementsByStatus: Record<string, number>;
    activeCollaborationsCount: number;
    pendingIncomingMatchesCount: number;
  };
  recentInventory: Array<{
    id: string;
    title: string;
    slug: string;
    status: CoreInventoryStatus;
    propertyType: PropertyTypeCode;
    purpose: ListingPurpose;
    approxAreaLabel: string;
    askingPrice: number;
    currency: string;
    updatedAt: string;
  }>;
  recentRequirements: Array<{
    id: string;
    title: string;
    status: CoreRequirementStatus;
    propertyType: PropertyTypeCode;
    purpose: ListingPurpose;
    city: CoreCityRef;
    budgetMin: number;
    budgetMax: number;
    currency: string;
    updatedAt: string;
  }>;
}

export interface RegisterUnifiedAgentPayload {
  fullName: string;
  email: string;
  phone?: string;
  password: string;
  primaryCityId?: string;
  reraRegistrationNumber?: string;
  reraStateCode?: string;
  licenseNumber?: string;
  experienceYears?: number;
  specialisations?: string[];
  languages?: string[];
}

export interface UpdateCoreAgentProfilePayload {
  displayName?: string;
  bio?: string;
  avatarUrl?: string;
  primaryCityId?: string;
  licenseNumber?: string;
  reraRegistrationNumber?: string;
  reraStateCode?: string;
  experienceYears?: number;
  specialisations?: string[];
  languages?: string[];
  isNetworkDirectoryVisible?: boolean;
  showCompanyNamePublicly?: boolean;
  preferredContactChannel?: 'IN_APP' | 'EMAIL' | 'PHONE';
  serviceAreas?: Array<{ cityId: string; localityId?: string; isPrimary: boolean }>;
}

export interface PresignResponse {
  configured: boolean;
  provider: string;
  objectKey: string;
  uploadUrl: string | null;
  publicUrl: string | null;
  headers: Record<string, string>;
  message: string;
}

export interface CoreDirectoryAgentItem {
  agentProfileId: string;
  userId: string;
  fullName: string;
  slug: string | null;
  avatarUrl: string | null;
  bio: string | null;
  primaryCity: CoreCityRef | null;
  experienceYears: number;
  specialisations: string[];
  languages: string[];
  verificationStatus: VerificationStatus;
  approvalStatus: CoreAgentApprovalStatus;
  hasVerifiedRera: boolean;
  hasLicense: boolean;
  agencyName: string | null;
  preferredContactChannel: string;
  rankingScore: number;
  openInventoryCount: number;
  openRequirementCount: number;
  contactRedactedUntilStage2: true;
}

export interface CoreInventoryOwnerItem {
  id: string;
  agentUserId: string;
  title: string;
  slug: string;
  summary: string;
  category: PropertyCategory;
  propertyType: PropertyTypeCode;
  purpose: ListingPurpose;
  status: CoreInventoryStatus;
  stateId: string;
  cityId: string;
  localityId: string;
  approxAreaLabel: string;
  askingPrice: number;
  currency: string;
  bedrooms: number | null;
  bathrooms: number | null;
  builtUpAreaSqFt: number | null;
  carpetAreaSqFt: number | null;
  plotAreaSqFt: number | null;
  facing: FacingDirection | null;
  furnishing: FurnishingStatus | null;
  possessionTimeline: string | null;
  commissionExpectationPct: number | null;
  connectivityHighlights: string[];
  isAvailableForMatching: boolean;
  updatedAt: string;
  state?: { id: string; name: string; code?: string };
  city?: CoreCityRef;
  locality?: CoreLocalityRef;
  confidentialDetail?: {
    exactAddressLine: string;
    landmark: string | null;
    postalCode: string | null;
    unitNumberOrPlotCode: string | null;
    latitude: number | null;
    longitude: number | null;
    sellerReferenceLabel: string | null;
    sellerClientName: string | null;
    sellerClientPhone: string | null;
    sellerClientEmail: string | null;
    ownerAuthorizationNote: string | null;
  } | null;
  media?: Array<{ id: string; mediaType: string; url: string; caption: string | null; isRedactedForStage1: boolean }>;
  documents?: Array<{ id: string; documentType: string; fileName: string; contentType: string; sizeBytes: number; isStage3Only: boolean }>;
}

export interface CreateCoreInventoryPayload {
  title: string;
  summary: string;
  category: PropertyCategory;
  propertyType: PropertyTypeCode;
  purpose: ListingPurpose;
  stateId: string;
  cityId: string;
  localityId: string;
  askingPrice: number;
  currency?: string;
  bedrooms?: number;
  bathrooms?: number;
  builtUpAreaSqFt?: number;
  carpetAreaSqFt?: number;
  plotAreaSqFt?: number;
  facing?: FacingDirection;
  furnishing?: FurnishingStatus;
  possessionTimeline?: string;
  commissionExpectationPct?: number;
  connectivityHighlights?: string[];
  exactAddressLine: string;
  landmark?: string;
  postalCode?: string;
  unitNumberOrPlotCode?: string;
  latitude?: number;
  longitude?: number;
  sellerReferenceLabel?: string;
  sellerClientName?: string;
  sellerClientPhone?: string;
  sellerClientEmail?: string;
  ownerAuthorizationNote?: string;
}

export interface CoreRequirementOwnerItem {
  id: string;
  agentUserId: string;
  title: string;
  summary: string;
  category: PropertyCategory;
  propertyType: PropertyTypeCode;
  purpose: ListingPurpose;
  status: CoreRequirementStatus;
  cityId: string;
  budgetMin: number;
  budgetMax: number;
  currency: string;
  minAreaSqFt: number | null;
  maxAreaSqFt: number | null;
  minBedrooms: number | null;
  preferredFacing: FacingDirection | null;
  furnishingPreference: FurnishingStatus | null;
  urgencyLabel: string | null;
  additionalPreferences: string | null;
  updatedAt: string;
  city?: CoreCityRef;
  preferredLocalities?: Array<{ locality: CoreLocalityRef }>;
  confidentialDetail?: {
    buyerClientName: string | null;
    buyerClientPhone: string | null;
    buyerClientEmail: string | null;
    buyerFundingNote: string | null;
  } | null;
}

export interface CreateCoreRequirementPayload {
  title: string;
  summary: string;
  category: PropertyCategory;
  propertyType: PropertyTypeCode;
  purpose: ListingPurpose;
  cityId: string;
  preferredLocalityIds: string[];
  budgetMin: number;
  budgetMax: number;
  currency?: string;
  minAreaSqFt?: number;
  maxAreaSqFt?: number;
  minBedrooms?: number;
  preferredFacing?: FacingDirection;
  furnishingPreference?: FurnishingStatus;
  urgencyLabel?: string;
  additionalPreferences?: string;
  buyerClientName?: string;
  buyerClientPhone?: string;
  buyerClientEmail?: string;
  buyerFundingNote?: string;
}

export interface DisclosedAgentContact {
  id: string;
  fullName: string;
  slug: string | null;
  email: string;
  phone: string | null;
  preferredContactChannel: string;
  verificationStatus: string;
  approvalStatus: string;
  primaryCityName?: string | null;
  agencyName: string | null;
}

export interface DisclosedInventoryView {
  id: string;
  title: string;
  slug: string;
  summary: string;
  category: PropertyCategory;
  propertyType: PropertyTypeCode;
  purpose: ListingPurpose;
  status: CoreInventoryStatus;
  approxAreaLabel: string;
  state: { id: string; name: string } | null;
  city: CoreCityRef | null;
  locality: CoreLocalityRef | null;
  askingPrice: number;
  currency: string;
  bedrooms: number | null;
  bathrooms: number | null;
  builtUpAreaSqFt: number | null;
  carpetAreaSqFt: number | null;
  plotAreaSqFt: number | null;
  facing: FacingDirection | null;
  furnishing: FurnishingStatus | null;
  possessionTimeline: string | null;
  connectivityHighlights: string[];
  disclosedStage: DisclosureStage;
  confidentialRedacted: boolean;
  exactAddressLine: null;
  landmark: null;
  postalCode: null;
  unitNumberOrPlotCode: null;
  latitude: null;
  longitude: null;
  documents: Array<{ id: string; documentType: string; fileName: string; contentType: string; sizeBytes: number }>;
  media: Array<{ id: string; mediaType: string; url: string; caption: string | null }>;
  agentContactUnlocked: boolean;
  stage2RequiredForAgentContact?: boolean;
  commissionExpectationPct?: number | null;
  sellerReferenceLabel?: string | null;
  stage3Locked?: boolean;
  stage3LockedReason?: string;
  collaboratingAgent?: DisclosedAgentContact | null;
}

export interface DisclosedRequirementView {
  id: string;
  title: string;
  summary: string;
  category: PropertyCategory;
  propertyType: PropertyTypeCode;
  purpose: ListingPurpose;
  status: CoreRequirementStatus;
  city: CoreCityRef | null;
  preferredLocalities: CoreLocalityRef[];
  budgetMin: number;
  budgetMax: number;
  currency: string;
  minAreaSqFt: number | null;
  maxAreaSqFt: number | null;
  minBedrooms: number | null;
  preferredFacing: FacingDirection | null;
  furnishingPreference: FurnishingStatus | null;
  urgencyLabel: string | null;
  additionalPreferences: string | null;
  disclosedStage: DisclosureStage;
  buyerIdentityRedacted: boolean;
  agentContactUnlocked: boolean;
  stage3Locked?: boolean;
  stage3LockedReason?: string;
  collaboratingAgent?: DisclosedAgentContact | null;
}

export interface CoreStage1AgentPreview {
  userId: string;
  fullName: string;
  avatarUrl: string | null;
  primaryCityName: string | null;
  generalServiceLocation: string;
  experienceYears: number;
  rankingScore: number;
  averageRating: number | null;
  verifiedCompletedDealsCount: number;
  verificationStatus: VerificationStatus;
  specialisations: string[];
}

export interface CoreOpportunityForRequirement {
  matchScore: number;
  matchReasons: string[];
  partialReasons?: string[];
  distanceKm?: number | null;
  agentPreview?: CoreStage1AgentPreview;
  inventoryStage1: DisclosedInventoryView;
}

export interface CoreOpportunityForInventory {
  matchScore: number;
  matchReasons: string[];
  partialReasons?: string[];
  distanceKm?: number | null;
  agentPreview?: CoreStage1AgentPreview;
  requirementStage1: DisclosedRequirementView;
}

export interface CoreCollaborationsResponse {
  matches: Array<{
    id: string;
    status: CoreMatchStatus;
    matchScore: number;
    matchReasons: string[];
    currentDisclosureStage: DisclosureStage;
    requestedByUserId: string | null;
    awaitingMyResponse: boolean;
    canCancelRequest?: boolean;
    expiresAt?: string | null;
    expiredAt?: string | null;
    cancelledAt?: string | null;
    interestState?: {
      myInterestedAt: string | null;
      partnerInterestedAt: string | null;
      interestExpiresAt: string | null;
      dealConfirmedAt: string | null;
    };
    collaboration: {
      id: string;
      status: CoreCollaborationStatus;
      currentDisclosureStage: DisclosureStage;
      stage3LockedReason: string;
    } | null;
    inventory: DisclosedInventoryView;
    requirement: DisclosedRequirementView;
  }>;
  collaborations: Array<{
    id: string;
    matchId: string;
    inventoryAgentUserId: string;
    requirementAgentUserId: string;
    status: CoreCollaborationStatus;
    currentDisclosureStage: DisclosureStage;
    stage3LockedReason: string;
    updatedAt: string;
    conversations: Array<{ id: string; lastMessageAt: string | null }>;
  }>;
}

export interface DisclosurePolicyStatus {
  policyCode: string;
  stage3ApprovedByClient: boolean;
  activeMode: string;
  isStage3Locked: boolean;
  notes: string | null;
  updatedAt: string;
}

export interface CoreStage3AccessRequestRow {
  id: string;
  collaborationId: string;
  requestedByUserId: string;
  sellerAgentUserId: string;
  status: 'PENDING_SELLER_APPROVAL' | 'SELLER_APPROVED' | 'SELLER_REJECTED';
  requestNote: string | null;
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface CoreCollaborationDisclosureResponse {
  collaborationId: string;
  status: CoreCollaborationStatus;
  effectiveStage: DisclosureStage;
  stage3Locked: boolean;
  stage3Policy: DisclosurePolicyStatus;
  isSellerAgent?: boolean;
  isBuyerAgent?: boolean;
  canSubmitStage3Request?: boolean;
  canDecideStage3Requests?: boolean;
  stage3Requests?: CoreStage3AccessRequestRow[];
  inventory: DisclosedInventoryView;
  requirement: DisclosedRequirementView;
}

export interface DisclosureAuditEventRow {
  id: string;
  actorUserId: string;
  inventoryId: string | null;
  requirementId: string | null;
  matchId: string | null;
  collaborationId: string | null;
  eventType: string;
  requestedStage: DisclosureStage;
  effectiveStage: DisclosureStage;
  allowed: boolean;
  reason: string;
  createdAt: string;
  actor?: { id: string; fullName: string; email: string };
}

export interface CoreConversationSummary {
  id: string;
  collaborationId: string | null;
  connectionId?: string | null;
  collaborationStatus: CoreCollaborationStatus;
  disclosureStage: DisclosureStage;
  counterpart: { id: string; fullName: string; slug: string | null };
  context: {
    inventory: { id: string; title: string; approxAreaLabel: string };
    requirement: { id: string; title: string };
  };
  lastMessage: { id: string; body: string; createdAt: string; senderUserId: string } | null;
  lastMessageAt: string | null;
  unreadCount?: number;
}

export interface CoreMessageItem {
  id: string;
  conversationId: string;
  senderUserId: string;
  body: string;
  isRead: boolean;
  createdAt: string;
  sender: { id: string; fullName: string; slug: string | null };
}

export interface CoreNotificationItem {
  id: string;
  userId: string;
  title: string;
  body: string;
  category: string;
  actionUrl: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface CoreNotificationsListResponse {
  items: CoreNotificationItem[];
  unreadCount: number;
}

export interface CoreNotificationPreferences {
  id: string;
  userId: string;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
  whatsappEnabled: boolean;
}

export interface AdminCoreOverviewResponse {
  agentsByApproval: Record<string, number>;
  agentsByVerification: Record<string, number>;
  inventoryByStatus: Record<string, number>;
  requirementsByStatus: Record<string, number>;
  collaborationsCount: number;
  disclosureAuditEventsCount: number;
  stage3Policy: DisclosurePolicyStatus;
}

export interface AdminCoreAgentRow extends CoreAgentProfile {
  user: {
    id: string;
    email: string;
    phone: string | null;
    fullName: string;
    status: 'ACTIVE' | 'SUSPENDED' | 'PENDING';
    emailVerified: boolean;
    createdAt: string;
    _count: {
      corePropertyInventories: number;
      coreBuyRequirements: number;
    };
  };
}

export interface AdminAgentReviewHistoryEntry {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  metadataJson: Record<string, unknown> | null;
  createdAt: string;
  actor: { id: string; fullName: string; email: string } | null;
}

export interface CoreApiTransport {
  get<T>(path: string, query?: Record<string, unknown>, organisationId?: string | null): Promise<{ data: T; meta?: PaginationMeta & Record<string, unknown> }>;
  post<T>(path: string, body?: unknown, organisationId?: string | null): Promise<{ data: T; meta?: PaginationMeta & Record<string, unknown> }>;
  patch<T>(path: string, body?: unknown, organisationId?: string | null): Promise<{ data: T; meta?: PaginationMeta & Record<string, unknown> }>;
}

export interface AdminUserRoleOption {
  id: string;
  code: string;
  name: string;
  description?: string | null;
}

export interface AdminUserRow {
  id: string;
  fullName: string;
  email: string;
  status: string;
  emailVerified: boolean;
  createdAt: string;
  userRoles: Array<{ role: { id: string; code: string; name: string } }>;
  organisationMemberships: Array<{ organisation: { id: string; name: string; type: string } }>;
}

export interface AdminUsersListResponse {
  users: AdminUserRow[];
  roles: AdminUserRoleOption[];
}

export function createCoreApi(client: CoreApiTransport) {
  return {
    agents: {
      register: (body: RegisterUnifiedAgentPayload) =>
        client.post<{ accessToken: string; user: AuthUserSession; agentProfile: CoreAgentProfile }>(
          '/core/agents/register',
          body,
        ),
      getDashboard: () => client.get<CoreDashboardResponse>('/core/agents/me/dashboard'),
      getRegistrationStatus: () => client.get<Record<string, unknown>>('/core/agents/me/status'),
      getProfile: () => client.get<CoreAgentProfileResponse>('/core/agents/me/profile'),
      updateProfile: (body: UpdateCoreAgentProfilePayload) =>
        client.patch<CoreAgentProfile>('/core/agents/me/profile', body),
      presignVerification: (body: {
        documentType: 'RERA_CERTIFICATE' | 'GOVERNMENT_ID';
        fileName: string;
        contentType: string;
        sizeBytes: number;
      }) => client.post<PresignResponse>('/core/agents/me/verification/presign', body),
      submitVerification: (body: {
        reraRegistrationNumber?: string;
        reraStateCode?: string;
        licenseNumber?: string;
        reraCertificateObjectKey?: string;
        reraCertificateFileName?: string;
        governmentIdObjectKey?: string;
        notes?: string;
      }) => client.post<CoreAgentProfile>('/core/agents/me/verification/submit', body),
      downloadOwnVerificationDoc: (docType: 'RERA_CERTIFICATE' | 'GOVERNMENT_ID') =>
        client.get<{ configured: boolean; downloadUrl: string; message: string }>(
          `/core/agents/me/verification/${docType}/download`,
        ),
      listDirectory: (query?: { stateId?: string; cityId?: string; search?: string; verifiedOnly?: boolean; page?: number; limit?: number }) =>
        client.get<CoreDirectoryAgentItem[]>('/core/agents/directory', query),
      listInventoryCities: (stateId?: string) =>
        client.get<
          Array<{ id: string; name: string; stateId: string; stateName: string; inventoryCount: number }>
        >('/core/agents/directory/inventory-cities', stateId ? { stateId } : undefined),
      listConnections: () =>
        client.get<
          Array<{
            id: string;
            status: 'PENDING' | 'ACCEPTED' | 'DECLINED';
            requesterUserId: string;
            recipientUserId: string;
            awaitingMyResponse: boolean;
            note: string | null;
            createdAt: string;
            conversationId: string | null;
            partnerProfile: {
              userId: string;
              fullName: string;
              avatarUrl: string | null;
              bio: string | null;
              verificationStatus: VerificationStatus;
              experienceYears: number;
              specialisations: string[];
              primaryCityName: string | null;
              agencyName: string | null;
              email: string | null;
              phone: string | null;
            };
          }>
        >('/core/agents/connections/mine'),
      requestConnection: (body: { recipientUserId: string; note?: string }) =>
        client.post<{ id: string; status: string }>('/core/agents/connections/request', body),
      respondConnection: (connectionId: string, body: { decision: 'ACCEPT' | 'DECLINE' }) =>
        client.post<{ connection: { id: string; status: string }; conversationId: string | null }>(
          `/core/agents/connections/${connectionId}/respond`,
          body,
        ),
      getPartnerProfile: (partnerUserId: string) =>
        client.get<{
          conversationId: string | null;
          agent: {
            userId: string;
            fullName: string;
            email: string;
            phone: string | null;
            avatarUrl: string | null;
            bio: string | null;
            verificationStatus: VerificationStatus;
            experienceYears: number;
            specialisations: string[];
            hasVerifiedRera: boolean;
            hasLicense: boolean;
            primaryCityName: string | null;
            agencyName: string | null;
          };
          inventories: Array<{
            id: string;
            title: string;
            summary: string;
            approxAreaLabel: string;
            askingPrice: number;
            currency: string;
            category: PropertyCategory;
            propertyType: PropertyTypeCode;
            purpose: ListingPurpose;
            bedrooms: number | null;
            builtUpAreaSqFt: number | null;
            collaborationId: string | null;
            media: Array<{ id: string; url: string; caption: string | null }>;
          }>;
          requirements: Array<{
            id: string;
            title: string;
            summary: string;
            category: PropertyCategory;
            propertyType: PropertyTypeCode;
            purpose: ListingPurpose;
            budgetMin: number;
            budgetMax: number;
            currency: string;
            minBedrooms: number | null;
            city: { name: string } | null;
            preferredLocalityNames: string[];
          }>;
        }>(`/core/agents/connections/${partnerUserId}/profile`),
    },
    inventory: {
      listMine: () => client.get<CoreInventoryOwnerItem[]>('/core/inventory/mine'),
      getOne: (id: string) => client.get<CoreInventoryOwnerItem>(`/core/inventory/${id}`),
      create: (body: CreateCoreInventoryPayload) =>
        client.post<CoreInventoryOwnerItem>('/core/inventory', body),
      update: (id: string, body: Partial<CreateCoreInventoryPayload>) =>
        client.patch<CoreInventoryOwnerItem>(`/core/inventory/${id}`, body),
      updateStatus: (id: string, body: { status: CoreInventoryStatus; reason?: string }) =>
        client.patch<CoreInventoryOwnerItem>(`/core/inventory/${id}/status`, body),
      presignUpload: (
        id: string,
        body: { kind: 'MEDIA' | 'DOCUMENT'; fileName: string; contentType: string; sizeBytes: number },
      ) => client.post<PresignResponse>(`/core/inventory/${id}/upload/presign`, body),
      attachMedia: (
        id: string,
        body: { mediaType?: 'IMAGE' | 'VIDEO' | 'FLOOR_PLAN'; objectKey: string; url: string; caption?: string; isRedactedForStage1?: boolean; sortOrder?: number },
      ) => client.post(`/core/inventory/${id}/media`, body),
      attachDocument: (
        id: string,
        body: { documentType: 'OWNERSHIP_PROOF' | 'RERA_DOC' | 'FLOOR_PLAN_PDF' | 'TAX_RECEIPT' | 'OTHER'; fileName: string; objectKey: string; contentType: string; sizeBytes: number },
      ) => client.post(`/core/inventory/${id}/documents`, body),
      downloadDocument: (id: string, docId: string) =>
        client.get<{ configured: boolean; downloadUrl: string; message: string }>(
          `/core/inventory/${id}/documents/${docId}/download`,
        ),
    },
    requirements: {
      listMine: () => client.get<CoreRequirementOwnerItem[]>('/core/requirements/mine'),
      getOne: (id: string) => client.get<CoreRequirementOwnerItem>(`/core/requirements/${id}`),
      create: (body: CreateCoreRequirementPayload) =>
        client.post<CoreRequirementOwnerItem>('/core/requirements', body),
      update: (id: string, body: Partial<CreateCoreRequirementPayload>) =>
        client.patch<CoreRequirementOwnerItem>(`/core/requirements/${id}`, body),
      updateStatus: (id: string, body: { status: CoreRequirementStatus; reason?: string }) =>
        client.patch<CoreRequirementOwnerItem>(`/core/requirements/${id}/status`, body),
    },
    matching: {
      forRequirement: (requirementId: string) =>
        client.get<CoreOpportunityForRequirement[]>(
          `/core/matching/opportunities/for-requirement/${requirementId}`,
        ),
      forInventory: (inventoryId: string) =>
        client.get<CoreOpportunityForInventory[]>(
          `/core/matching/opportunities/for-inventory/${inventoryId}`,
        ),
      requestCollaboration: (body: { inventoryId: string; requirementId: string; note?: string }) =>
        client.post<{ id: string; status: CoreMatchStatus }>('/core/matching/request', body),
    },
    collaborations: {
      listMine: () => client.get<CoreCollaborationsResponse>('/core/collaborations'),
      respondToMatch: (matchId: string, body: { decision: 'ACCEPT' | 'DECLINE'; note?: string }) =>
        client.post<{
          match: { id: string; status: CoreMatchStatus };
          collaboration: { id: string; status: CoreCollaborationStatus } | null;
          conversation?: { id: string } | null;
        }>(`/core/collaborations/matches/${matchId}/respond`, body),
      cancelMatch: (matchId: string, body?: { reason?: string }) =>
        client.post<{ id: string; status: CoreMatchStatus }>(`/core/collaborations/matches/${matchId}/cancel`, body ?? {}),
      notAFitAndRematch: (matchId: string, body?: { reason?: string }) =>
        client.post<{
          closedMatchId: string;
          newInventoryMatchCreated: boolean;
          newRequirementMatchCreated: boolean;
        }>(`/core/collaborations/matches/${matchId}/not-a-fit`, body ?? {}),
      markInterested: (matchId: string) =>
        client.post<{
          matchId: string;
          bothInterested: boolean;
        }>(`/core/collaborations/matches/${matchId}/interested`, {}),
      completeDeal: (matchId: string) =>
        client.post<{
          completed: boolean;
          matchId: string;
        }>(`/core/collaborations/matches/${matchId}/complete`, {}),
    },
    disclosure: {
      getPolicy: () => client.get<DisclosurePolicyStatus>('/core/disclosure/policy'),
      getCollaborationView: (collaborationId: string) =>
        client.get<CoreCollaborationDisclosureResponse>(
          `/core/disclosure/collaborations/${collaborationId}`,
        ),
      requestStage3Unlock: (collaborationId: string, confirmationNote?: string) =>
        client.post(`/core/disclosure/collaborations/${collaborationId}/stage3-request`, {
          ...(confirmationNote ? { confirmationNote } : {}),
        }),
      submitStage3AccessRequest: (collaborationId: string, confirmationNote?: string) =>
        client.post<CoreStage3AccessRequestRow>(
          `/core/disclosure/collaborations/${collaborationId}/stage3-access-requests`,
          { ...(confirmationNote ? { confirmationNote } : {}) },
        ),
      decideStage3AccessRequest: (
        requestId: string,
        body: { decision: 'APPROVE' | 'REJECT'; decisionNote?: string },
      ) =>
        client.post<CoreStage3AccessRequestRow>(
          `/core/disclosure/stage3-requests/${requestId}/decide`,
          body,
        ),
      listMyAuditLogs: () => client.get<DisclosureAuditEventRow[]>('/core/disclosure/audit-logs/mine'),
    },
    messaging: {
      listConversations: () => client.get<CoreConversationSummary[]>('/core/messaging/conversations'),
      getMessages: (conversationId: string) =>
        client.get<{ conversation: { id: string; collaborationId: string }; messages: CoreMessageItem[] }>(
          `/core/messaging/conversations/${conversationId}/messages`,
        ),
      sendMessage: (conversationId: string, body: string) =>
        client.post<CoreMessageItem>(`/core/messaging/conversations/${conversationId}/messages`, { body }),
      startDirectConversation: (recipientUserId: string) =>
        client.post<{ conversationId: string }>(`/core/messaging/direct/${recipientUserId}`),
    },
    notifications: {
      list: (unreadOnly = false) =>
        client.get<CoreNotificationsListResponse>('/core/notifications', unreadOnly ? { unreadOnly: 'true' } : undefined),
      markRead: (id: string) => client.patch<CoreNotificationItem>(`/core/notifications/${id}/read`),
      markAllRead: () => client.post<{ markedCount: number }>('/core/notifications/read-all'),
      getPreferences: () => client.get<CoreNotificationPreferences>('/core/notifications/preferences'),
      updatePreferences: (body: Partial<Omit<CoreNotificationPreferences, 'id' | 'userId'>>) =>
        client.patch<CoreNotificationPreferences>('/core/notifications/preferences', body),
    },
    admin: {
      getOverview: () => client.get<AdminCoreOverviewResponse>('/core/admin/overview'),
      listAgents: (query?: { approvalStatus?: string; verificationStatus?: string; accountStatus?: string; search?: string }) =>
        client.get<AdminCoreAgentRow[]>('/core/admin/agents', query),
      downloadAgentDoc: (userId: string, docType: 'RERA_CERTIFICATE' | 'GOVERNMENT_ID') =>
        client.get<{ configured: boolean; downloadUrl: string; message: string }>(
          `/core/admin/agents/${userId}/verification/${docType}/download`,
        ),
      reviewAgent: (
        userId: string,
        body: {
          decision: 'APPROVE' | 'REJECT' | 'REQUEST_CHANGES' | 'UNDER_REVIEW';
          verificationStatus?: 'VERIFIED' | 'REJECTED' | 'UNDER_REVIEW' | 'PENDING';
          notes: string;
        },
      ) => client.post<CoreAgentProfile>(`/core/admin/agents/${userId}/review`, body),
      getAgentHistory: (userId: string) =>
        client.get<AdminAgentReviewHistoryEntry[]>(`/core/admin/agents/${userId}/history`),
      updateAgentStatus: (userId: string, body: { accountStatus: 'ACTIVE' | 'SUSPENDED' | 'PENDING'; reason: string }) =>
        client.patch(`/core/admin/agents/${userId}/status`, body),
      listInventory: (status?: string) =>
        client.get<Array<CoreInventoryOwnerItem & { agent?: { id: string; fullName: string; email: string } }>>(
          '/core/admin/inventory',
          status ? { status } : undefined,
        ),
      verifyInventory: (id: string, body: { decision: 'VERIFY_AND_OPEN' | 'PAUSE' | 'REJECT' | 'ARCHIVE'; notes: string }) =>
        client.post(`/core/admin/inventory/${id}/verify`, body),
      listRequirements: () =>
        client.get<Array<CoreRequirementOwnerItem & { agent?: { id: string; fullName: string; email: string } }>>(
          '/core/admin/requirements',
        ),
      listAuditLogs: () => client.get<DisclosureAuditEventRow[]>('/core/admin/disclosure/audit-logs'),
      getDisclosurePolicy: () => client.get<DisclosurePolicyStatus>('/core/admin/disclosure/policy'),
      updateDisclosurePolicy: (body: {
        stage3ApprovedByClient: boolean;
        activeMode:
          | 'LOCKED_PENDING_CLIENT_POLICY'
          | 'MUTUAL_CONFIRMATION'
          | 'ADMIN_APPROVAL_REQUIRED'
          | 'DOCUMENT_PROOF_AND_MUTUAL';
        notes?: string;
      }) => client.patch<DisclosurePolicyStatus>('/core/admin/disclosure/policy', body),
      listUsers: (query?: { search?: string; role?: string }) =>
        client.get<AdminUsersListResponse>('/core/admin/users', query),
      updateUserRoles: (userId: string, roleCodes: string[]) =>
        client.patch<{ userId: string; roles: AdminUserRoleOption[] }>(`/core/admin/users/${userId}/roles`, {
          roleCodes,
        }),
      updateUserStatus: (userId: string, body: { status: 'ACTIVE' | 'SUSPENDED' | 'PENDING'; reason?: string }) =>
        client.patch<{ id: string; status: string }>(`/core/admin/users/${userId}/status`, body),
    },
  };
}
