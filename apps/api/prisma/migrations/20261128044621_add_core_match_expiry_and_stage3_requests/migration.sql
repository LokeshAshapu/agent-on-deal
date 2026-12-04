-- CreateEnum
CREATE TYPE "CoreStage3RequestStatus" AS ENUM ('PENDING_SELLER_APPROVAL', 'SELLER_APPROVED', 'SELLER_REJECTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DisclosureAuditEventType" ADD VALUE 'STAGE3_ACCESS_REQUESTED';
ALTER TYPE "DisclosureAuditEventType" ADD VALUE 'STAGE3_ACCESS_APPROVED';
ALTER TYPE "DisclosureAuditEventType" ADD VALUE 'STAGE3_ACCESS_REJECTED';

-- DropIndex
DROP INDEX "idx_cities_name_trgm";

-- DropIndex
DROP INDEX "idx_localities_name_trgm";

-- DropIndex
DROP INDEX "idx_properties_geopoint_gist";

-- DropIndex
DROP INDEX "idx_property_confidential_geopoint_gist";

-- DropIndex
DROP INDEX "idx_property_inventories_title_trgm";

-- DropIndex
DROP INDEX "idx_property_listings_title_trgm";

-- AlterTable
ALTER TABLE "core_matches" ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "expiredAt" TIMESTAMP(3),
ADD COLUMN     "expiresAt" TIMESTAMP(3),
ADD COLUMN     "responseNote" TEXT;

-- AlterTable
ALTER TABLE "matching_platform_configs" ADD COLUMN     "matchExpiryHours" INTEGER NOT NULL DEFAULT 8;

-- CreateTable
CREATE TABLE "core_stage3_access_requests" (
    "id" UUID NOT NULL,
    "collaborationId" UUID NOT NULL,
    "requestedByUserId" UUID NOT NULL,
    "approvingAgentUserId" UUID NOT NULL,
    "status" "CoreStage3RequestStatus" NOT NULL DEFAULT 'PENDING_SELLER_APPROVAL',
    "requestNote" TEXT,
    "decisionNote" TEXT,
    "policyBlockedSnapshot" BOOLEAN NOT NULL DEFAULT true,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "core_stage3_access_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "core_stage3_access_requests_collaborationId_status_idx" ON "core_stage3_access_requests"("collaborationId", "status");

-- CreateIndex
CREATE INDEX "core_stage3_access_requests_approvingAgentUserId_status_idx" ON "core_stage3_access_requests"("approvingAgentUserId", "status");

-- CreateIndex
CREATE INDEX "core_matches_status_expiresAt_idx" ON "core_matches"("status", "expiresAt");

-- AddForeignKey
ALTER TABLE "core_stage3_access_requests" ADD CONSTRAINT "core_stage3_access_requests_collaborationId_fkey" FOREIGN KEY ("collaborationId") REFERENCES "core_collaborations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_stage3_access_requests" ADD CONSTRAINT "core_stage3_access_requests_requestedByUserId_fkey" FOREIGN KEY ("requestedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_stage3_access_requests" ADD CONSTRAINT "core_stage3_access_requests_approvingAgentUserId_fkey" FOREIGN KEY ("approvingAgentUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
