-- CreateEnum
CREATE TYPE "CoreAgentApprovalStatus" AS ENUM ('PENDING', 'UNDER_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "CoreInventoryStatus" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'VERIFIED', 'OPEN_FOR_MATCHING', 'PAUSED', 'SOLD', 'UNAVAILABLE', 'INACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "CoreRequirementStatus" AS ENUM ('DRAFT', 'OPEN_FOR_MATCHING', 'PAUSED', 'FULFILLED', 'CLOSED', 'INACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "CoreMatchStatus" AS ENUM ('SUGGESTED', 'REQUESTED', 'STAGE2_ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DisclosureStage" AS ENUM ('STAGE_1_DISCOVERY', 'STAGE_2_MATCHED', 'STAGE_3_FULL_DISCLOSURE');

-- CreateEnum
CREATE TYPE "DisclosurePolicyMode" AS ENUM ('LOCKED_PENDING_CLIENT_POLICY', 'MUTUAL_CONFIRMATION', 'ADMIN_APPROVAL_REQUIRED', 'DOCUMENT_PROOF_AND_MUTUAL');

-- CreateEnum
CREATE TYPE "DisclosureAuditEventType" AS ENUM ('STAGE1_PREVIEW_VIEWED', 'STAGE2_GRANTED', 'STAGE2_DATA_ACCESSED', 'STAGE3_ACCESS_BLOCKED', 'STAGE3_GRANT_BLOCKED', 'STAGE3_POLICY_CHECKED', 'PRIVATE_DOCUMENT_BLOCKED', 'PRIVATE_DOCUMENT_ACCESSED');

-- CreateEnum
CREATE TYPE "CoreCollaborationStatus" AS ENUM ('ACTIVE', 'PAUSED', 'CLOSED', 'CANCELLED');

-- CreateTable
CREATE TABLE "agent_profiles" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "displayName" TEXT,
    "bio" TEXT,
    "avatarUrl" TEXT,
    "agencyOrganisationId" UUID,
    "primaryCityId" UUID,
    "licenseNumber" TEXT,
    "reraRegistrationNumber" TEXT,
    "reraStateCode" TEXT,
    "reraCertificateObjectKey" TEXT,
    "reraCertificateFileName" TEXT,
    "governmentIdObjectKey" TEXT,
    "experienceYears" INTEGER NOT NULL DEFAULT 0,
    "specialisations" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "languages" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'UNVERIFIED',
    "approvalStatus" "CoreAgentApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "approvalNotes" TEXT,
    "reviewedByUserId" UUID,
    "reviewedAt" TIMESTAMP(3),
    "submittedForVerificationAt" TIMESTAMP(3),
    "isNetworkDirectoryVisible" BOOLEAN NOT NULL DEFAULT true,
    "showCompanyNamePublicly" BOOLEAN NOT NULL DEFAULT true,
    "preferredContactChannel" TEXT NOT NULL DEFAULT 'IN_APP',
    "rankingScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_service_areas" (
    "id" UUID NOT NULL,
    "agentProfileId" UUID NOT NULL,
    "cityId" UUID NOT NULL,
    "localityId" UUID,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_service_areas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "property_inventories" (
    "id" UUID NOT NULL,
    "agentUserId" UUID NOT NULL,
    "agentProfileId" UUID,
    "organisationId" UUID,
    "legacyPropertyId" UUID,
    "legacyListingId" UUID,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "category" "PropertyCategory" NOT NULL,
    "propertyType" "PropertyTypeCode" NOT NULL,
    "purpose" "ListingPurpose" NOT NULL,
    "status" "CoreInventoryStatus" NOT NULL DEFAULT 'DRAFT',
    "stateId" UUID NOT NULL,
    "cityId" UUID NOT NULL,
    "localityId" UUID NOT NULL,
    "approxAreaLabel" TEXT NOT NULL,
    "askingPrice" DECIMAL(16,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "bedrooms" INTEGER,
    "bathrooms" INTEGER,
    "builtUpAreaSqFt" DECIMAL(12,2),
    "carpetAreaSqFt" DECIMAL(12,2),
    "plotAreaSqFt" DECIMAL(12,2),
    "facing" "FacingDirection",
    "furnishing" "FurnishingStatus",
    "possessionTimeline" TEXT,
    "commissionExpectationPct" DECIMAL(5,2),
    "connectivityHighlights" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "amenitiesJson" JSONB,
    "isAvailableForMatching" BOOLEAN NOT NULL DEFAULT true,
    "statusChangedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "property_inventories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "property_confidential_details" (
    "id" UUID NOT NULL,
    "inventoryId" UUID NOT NULL,
    "exactAddressLine" TEXT NOT NULL,
    "landmark" TEXT,
    "postalCode" TEXT,
    "unitNumberOrPlotCode" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "geoPoint" geography(Point, 4326),
    "nearbyConnectivityJson" JSONB,
    "sellerReferenceLabel" TEXT,
    "sellerClientName" TEXT,
    "sellerClientPhone" TEXT,
    "sellerClientEmail" TEXT,
    "ownerAuthorizationNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "property_confidential_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "property_inventory_media" (
    "id" UUID NOT NULL,
    "inventoryId" UUID NOT NULL,
    "mediaType" TEXT NOT NULL DEFAULT 'IMAGE',
    "objectKey" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "caption" TEXT,
    "isRedactedForStage1" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "property_inventory_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "property_inventory_documents" (
    "id" UUID NOT NULL,
    "inventoryId" UUID NOT NULL,
    "documentType" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "objectKey" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "isStage3Only" BOOLEAN NOT NULL DEFAULT true,
    "verifiedStatus" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "property_inventory_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "core_requirements" (
    "id" UUID NOT NULL,
    "agentUserId" UUID NOT NULL,
    "agentProfileId" UUID,
    "organisationId" UUID,
    "legacyRequirementId" UUID,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "category" "PropertyCategory" NOT NULL,
    "propertyType" "PropertyTypeCode" NOT NULL,
    "purpose" "ListingPurpose" NOT NULL,
    "status" "CoreRequirementStatus" NOT NULL DEFAULT 'OPEN_FOR_MATCHING',
    "cityId" UUID NOT NULL,
    "budgetMin" DECIMAL(16,2) NOT NULL,
    "budgetMax" DECIMAL(16,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "minAreaSqFt" DECIMAL(12,2),
    "maxAreaSqFt" DECIMAL(12,2),
    "minBedrooms" INTEGER,
    "preferredFacing" "FacingDirection",
    "furnishingPreference" "FurnishingStatus",
    "urgencyLabel" TEXT,
    "additionalPreferences" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "core_requirements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "core_requirement_localities" (
    "id" UUID NOT NULL,
    "requirementId" UUID NOT NULL,
    "localityId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "core_requirement_localities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "core_requirement_confidential" (
    "id" UUID NOT NULL,
    "requirementId" UUID NOT NULL,
    "buyerClientName" TEXT,
    "buyerClientPhone" TEXT,
    "buyerClientEmail" TEXT,
    "buyerFundingNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "core_requirement_confidential_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "disclosure_policies" (
    "id" UUID NOT NULL,
    "policyCode" TEXT NOT NULL DEFAULT 'DEFAULT_PLATFORM_POLICY',
    "stage3ApprovedByClient" BOOLEAN NOT NULL DEFAULT false,
    "activeMode" "DisclosurePolicyMode" NOT NULL DEFAULT 'LOCKED_PENDING_CLIENT_POLICY',
    "notes" TEXT,
    "updatedByUserId" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "disclosure_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "core_matches" (
    "id" UUID NOT NULL,
    "inventoryId" UUID NOT NULL,
    "requirementId" UUID NOT NULL,
    "inventoryAgentUserId" UUID NOT NULL,
    "requirementAgentUserId" UUID NOT NULL,
    "matchScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "matchReasonsJson" JSONB,
    "status" "CoreMatchStatus" NOT NULL DEFAULT 'SUGGESTED',
    "currentDisclosureStage" "DisclosureStage" NOT NULL DEFAULT 'STAGE_1_DISCOVERY',
    "requestedByUserId" UUID,
    "requestedAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "declinedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "core_matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "core_collaborations" (
    "id" UUID NOT NULL,
    "matchId" UUID NOT NULL,
    "inventoryAgentUserId" UUID NOT NULL,
    "requirementAgentUserId" UUID NOT NULL,
    "status" "CoreCollaborationStatus" NOT NULL DEFAULT 'ACTIVE',
    "currentDisclosureStage" "DisclosureStage" NOT NULL DEFAULT 'STAGE_2_MATCHED',
    "stage3LockedReason" TEXT NOT NULL DEFAULT 'LOCKED_PENDING_APPROVED_CONFIRMATION_POLICY',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "core_collaborations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "disclosure_grants" (
    "id" UUID NOT NULL,
    "collaborationId" UUID NOT NULL,
    "stage" "DisclosureStage" NOT NULL,
    "grantedToUserId" UUID NOT NULL,
    "grantedByUserId" UUID,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "policySnapshot" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "disclosure_grants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "disclosure_audit_events" (
    "id" UUID NOT NULL,
    "actorUserId" UUID NOT NULL,
    "inventoryId" UUID,
    "requirementId" UUID,
    "matchId" UUID,
    "collaborationId" UUID,
    "eventType" "DisclosureAuditEventType" NOT NULL,
    "requestedStage" "DisclosureStage" NOT NULL,
    "effectiveStage" "DisclosureStage" NOT NULL,
    "allowed" BOOLEAN NOT NULL,
    "reason" TEXT NOT NULL,
    "metadataJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "disclosure_audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "core_conversations" (
    "id" UUID NOT NULL,
    "collaborationId" UUID NOT NULL,
    "participantOneUserId" UUID NOT NULL,
    "participantTwoUserId" UUID NOT NULL,
    "lastMessageAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "core_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "core_messages" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "senderUserId" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "core_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "agent_profiles_userId_key" ON "agent_profiles"("userId");

-- CreateIndex
CREATE INDEX "agent_profiles_approvalStatus_verificationStatus_idx" ON "agent_profiles"("approvalStatus", "verificationStatus");

-- CreateIndex
CREATE INDEX "agent_profiles_primaryCityId_isNetworkDirectoryVisible_idx" ON "agent_profiles"("primaryCityId", "isNetworkDirectoryVisible");

-- CreateIndex
CREATE INDEX "agent_service_areas_agentProfileId_cityId_idx" ON "agent_service_areas"("agentProfileId", "cityId");

-- CreateIndex
CREATE INDEX "agent_service_areas_cityId_localityId_idx" ON "agent_service_areas"("cityId", "localityId");

-- CreateIndex
CREATE UNIQUE INDEX "property_inventories_legacyPropertyId_key" ON "property_inventories"("legacyPropertyId");

-- CreateIndex
CREATE UNIQUE INDEX "property_inventories_legacyListingId_key" ON "property_inventories"("legacyListingId");

-- CreateIndex
CREATE UNIQUE INDEX "property_inventories_slug_key" ON "property_inventories"("slug");

-- CreateIndex
CREATE INDEX "property_inventories_status_cityId_propertyType_idx" ON "property_inventories"("status", "cityId", "propertyType");

-- CreateIndex
CREATE INDEX "property_inventories_agentUserId_status_idx" ON "property_inventories"("agentUserId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "property_confidential_details_inventoryId_key" ON "property_confidential_details"("inventoryId");

-- CreateIndex
CREATE INDEX "property_inventory_media_inventoryId_sortOrder_idx" ON "property_inventory_media"("inventoryId", "sortOrder");

-- CreateIndex
CREATE INDEX "property_inventory_documents_inventoryId_idx" ON "property_inventory_documents"("inventoryId");

-- CreateIndex
CREATE UNIQUE INDEX "core_requirements_legacyRequirementId_key" ON "core_requirements"("legacyRequirementId");

-- CreateIndex
CREATE INDEX "core_requirements_status_cityId_propertyType_idx" ON "core_requirements"("status", "cityId", "propertyType");

-- CreateIndex
CREATE INDEX "core_requirements_agentUserId_status_idx" ON "core_requirements"("agentUserId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "core_requirement_localities_requirementId_localityId_key" ON "core_requirement_localities"("requirementId", "localityId");

-- CreateIndex
CREATE UNIQUE INDEX "core_requirement_confidential_requirementId_key" ON "core_requirement_confidential"("requirementId");

-- CreateIndex
CREATE UNIQUE INDEX "disclosure_policies_policyCode_key" ON "disclosure_policies"("policyCode");

-- CreateIndex
CREATE INDEX "core_matches_inventoryAgentUserId_status_idx" ON "core_matches"("inventoryAgentUserId", "status");

-- CreateIndex
CREATE INDEX "core_matches_requirementAgentUserId_status_idx" ON "core_matches"("requirementAgentUserId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "core_matches_inventoryId_requirementId_key" ON "core_matches"("inventoryId", "requirementId");

-- CreateIndex
CREATE UNIQUE INDEX "core_collaborations_matchId_key" ON "core_collaborations"("matchId");

-- CreateIndex
CREATE INDEX "core_collaborations_inventoryAgentUserId_status_idx" ON "core_collaborations"("inventoryAgentUserId", "status");

-- CreateIndex
CREATE INDEX "core_collaborations_requirementAgentUserId_status_idx" ON "core_collaborations"("requirementAgentUserId", "status");

-- CreateIndex
CREATE INDEX "disclosure_grants_collaborationId_grantedToUserId_stage_isA_idx" ON "disclosure_grants"("collaborationId", "grantedToUserId", "stage", "isActive");

-- CreateIndex
CREATE INDEX "disclosure_audit_events_actorUserId_createdAt_idx" ON "disclosure_audit_events"("actorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "disclosure_audit_events_collaborationId_createdAt_idx" ON "disclosure_audit_events"("collaborationId", "createdAt");

-- CreateIndex
CREATE INDEX "core_conversations_collaborationId_idx" ON "core_conversations"("collaborationId");

-- CreateIndex
CREATE INDEX "core_messages_conversationId_createdAt_idx" ON "core_messages"("conversationId", "createdAt");

-- AddForeignKey
ALTER TABLE "agent_profiles" ADD CONSTRAINT "agent_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_profiles" ADD CONSTRAINT "agent_profiles_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_profiles" ADD CONSTRAINT "agent_profiles_agencyOrganisationId_fkey" FOREIGN KEY ("agencyOrganisationId") REFERENCES "organisations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_profiles" ADD CONSTRAINT "agent_profiles_primaryCityId_fkey" FOREIGN KEY ("primaryCityId") REFERENCES "cities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_service_areas" ADD CONSTRAINT "agent_service_areas_agentProfileId_fkey" FOREIGN KEY ("agentProfileId") REFERENCES "agent_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_service_areas" ADD CONSTRAINT "agent_service_areas_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "cities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_service_areas" ADD CONSTRAINT "agent_service_areas_localityId_fkey" FOREIGN KEY ("localityId") REFERENCES "localities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_inventories" ADD CONSTRAINT "property_inventories_agentUserId_fkey" FOREIGN KEY ("agentUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_inventories" ADD CONSTRAINT "property_inventories_agentProfileId_fkey" FOREIGN KEY ("agentProfileId") REFERENCES "agent_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_inventories" ADD CONSTRAINT "property_inventories_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "organisations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_inventories" ADD CONSTRAINT "property_inventories_stateId_fkey" FOREIGN KEY ("stateId") REFERENCES "states"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_inventories" ADD CONSTRAINT "property_inventories_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "cities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_inventories" ADD CONSTRAINT "property_inventories_localityId_fkey" FOREIGN KEY ("localityId") REFERENCES "localities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_confidential_details" ADD CONSTRAINT "property_confidential_details_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "property_inventories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_inventory_media" ADD CONSTRAINT "property_inventory_media_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "property_inventories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_inventory_documents" ADD CONSTRAINT "property_inventory_documents_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "property_inventories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_requirements" ADD CONSTRAINT "core_requirements_agentUserId_fkey" FOREIGN KEY ("agentUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_requirements" ADD CONSTRAINT "core_requirements_agentProfileId_fkey" FOREIGN KEY ("agentProfileId") REFERENCES "agent_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_requirements" ADD CONSTRAINT "core_requirements_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "organisations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_requirements" ADD CONSTRAINT "core_requirements_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "cities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_requirement_localities" ADD CONSTRAINT "core_requirement_localities_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "core_requirements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_requirement_localities" ADD CONSTRAINT "core_requirement_localities_localityId_fkey" FOREIGN KEY ("localityId") REFERENCES "localities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_requirement_confidential" ADD CONSTRAINT "core_requirement_confidential_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "core_requirements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disclosure_policies" ADD CONSTRAINT "disclosure_policies_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_matches" ADD CONSTRAINT "core_matches_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "property_inventories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_matches" ADD CONSTRAINT "core_matches_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "core_requirements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_matches" ADD CONSTRAINT "core_matches_inventoryAgentUserId_fkey" FOREIGN KEY ("inventoryAgentUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_matches" ADD CONSTRAINT "core_matches_requirementAgentUserId_fkey" FOREIGN KEY ("requirementAgentUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_matches" ADD CONSTRAINT "core_matches_requestedByUserId_fkey" FOREIGN KEY ("requestedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_collaborations" ADD CONSTRAINT "core_collaborations_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "core_matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_collaborations" ADD CONSTRAINT "core_collaborations_inventoryAgentUserId_fkey" FOREIGN KEY ("inventoryAgentUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_collaborations" ADD CONSTRAINT "core_collaborations_requirementAgentUserId_fkey" FOREIGN KEY ("requirementAgentUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disclosure_grants" ADD CONSTRAINT "disclosure_grants_collaborationId_fkey" FOREIGN KEY ("collaborationId") REFERENCES "core_collaborations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disclosure_grants" ADD CONSTRAINT "disclosure_grants_grantedToUserId_fkey" FOREIGN KEY ("grantedToUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disclosure_grants" ADD CONSTRAINT "disclosure_grants_grantedByUserId_fkey" FOREIGN KEY ("grantedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disclosure_audit_events" ADD CONSTRAINT "disclosure_audit_events_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disclosure_audit_events" ADD CONSTRAINT "disclosure_audit_events_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "property_inventories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disclosure_audit_events" ADD CONSTRAINT "disclosure_audit_events_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "core_requirements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disclosure_audit_events" ADD CONSTRAINT "disclosure_audit_events_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "core_matches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disclosure_audit_events" ADD CONSTRAINT "disclosure_audit_events_collaborationId_fkey" FOREIGN KEY ("collaborationId") REFERENCES "core_collaborations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_conversations" ADD CONSTRAINT "core_conversations_collaborationId_fkey" FOREIGN KEY ("collaborationId") REFERENCES "core_collaborations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_conversations" ADD CONSTRAINT "core_conversations_participantOneUserId_fkey" FOREIGN KEY ("participantOneUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_conversations" ADD CONSTRAINT "core_conversations_participantTwoUserId_fkey" FOREIGN KEY ("participantTwoUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_messages" ADD CONSTRAINT "core_messages_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "core_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_messages" ADD CONSTRAINT "core_messages_senderUserId_fkey" FOREIGN KEY ("senderUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- PostGIS GeoPoint trigger and spatial/trigram indexes for confidential clean core inventory
DROP TRIGGER IF EXISTS trg_property_confidential_sync_geopoint ON property_confidential_details;
CREATE TRIGGER trg_property_confidential_sync_geopoint
BEFORE INSERT OR UPDATE OF latitude, longitude ON property_confidential_details
FOR EACH ROW
EXECUTE FUNCTION sync_property_geopoint();

CREATE INDEX IF NOT EXISTS idx_property_confidential_geopoint_gist
  ON property_confidential_details USING GIST ("geoPoint");

CREATE INDEX IF NOT EXISTS idx_property_inventories_title_trgm
  ON property_inventories USING GIN (title gin_trgm_ops);

-- Default Stage 3 Disclosure Policy (strictly locked pending approved client confirmation rule)
INSERT INTO "disclosure_policies" ("id", "policyCode", "stage3ApprovedByClient", "activeMode", "notes", "updatedAt")
VALUES (
  '00000000-0000-4000-8000-000000000301',
  'DEFAULT_PLATFORM_POLICY',
  false,
  'LOCKED_PENDING_CLIENT_POLICY',
  'Stage 3 complete address, exact map pins, private property documents, and client identity remain locked until an approved confirmation policy is authorized.',
  CURRENT_TIMESTAMP
)
ON CONFLICT ("policyCode") DO NOTHING;
