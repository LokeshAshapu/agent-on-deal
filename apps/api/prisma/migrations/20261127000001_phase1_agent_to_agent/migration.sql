-- CreateEnum
CREATE TYPE "AgentOnboardingTrack" AS ENUM ('NEW_NO_RERA', 'EXPERIENCED_NO_RERA', 'EXPERIENCED_RERA');

-- CreateEnum
CREATE TYPE "AgentTrainingStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "AgentLegalEligibilityStatus" AS ENUM ('PENDING_REQUIREMENTS', 'LEGAL_ELIGIBLE', 'EXEMPT_NON_RERA_JURISDICTION', 'RESTRICTED');

-- CreateEnum
CREATE TYPE "AgentMentorshipStatus" AS ENUM ('NOT_REQUIRED', 'PENDING_ASSIGNMENT', 'ACTIVE', 'MILESTONE_COMPLETED');

-- CreateEnum
CREATE TYPE "TrainingMediaType" AS ENUM ('AUDIO_PODCAST', 'VIDEO_LESSON', 'STUDY_GUIDE');

-- CreateEnum
CREATE TYPE "B2BMatchingAvailability" AS ENUM ('OPEN_FOR_MATCHING', 'IN_ACTIVE_DEAL', 'PAUSED', 'CLOSED', 'FAILED_REOPENED');

-- CreateEnum
CREATE TYPE "AgentMatchStatus" AS ENUM ('SUGGESTED', 'COLLABORATION_REQUESTED', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "DealStage" AS ENUM ('COLLABORATION_ACTIVE', 'NEGOTIATION', 'TERMS_AGREED', 'ADVANCE_PENDING', 'ADVANCE_VERIFIED', 'REGISTRATION_SCHEDULED', 'REGISTRATION_DELAYED', 'REGISTERED', 'COMMISSION_PENDING', 'COMMISSION_VERIFIED', 'SETTLEMENT_PENDING', 'DEAL_CLOSED', 'DEAL_FAILED', 'AGENT_REPLACED');

-- CreateEnum
CREATE TYPE "CommissionAgreementStatus" AS ENUM ('PROPOSED', 'REVISION_REQUESTED', 'MUTUALLY_AGREED');

-- CreateEnum
CREATE TYPE "DealPaymentVerificationStatus" AS ENUM ('PENDING_UPLOAD', 'SUBMITTED', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "DealSettlementStatus" AS ENUM ('NOT_READY', 'READY_FOR_PAYOUT', 'PARTIALLY_SETTLED', 'SETTLED', 'ON_HOLD');

-- CreateEnum
CREATE TYPE "AgentComplaintStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED');





-- CreateTable
CREATE TABLE "agent_onboarding_profiles" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "track" "AgentOnboardingTrack" NOT NULL DEFAULT 'NEW_NO_RERA',
    "trainingStatus" "AgentTrainingStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "completedModulesCount" INTEGER NOT NULL DEFAULT 0,
    "requiredModulesCount" INTEGER NOT NULL DEFAULT 0,
    "averageAssessmentScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "trainingCompletedAt" TIMESTAMP(3),
    "requiresReraRegistration" BOOLEAN NOT NULL DEFAULT true,
    "reraRegistrationNumber" TEXT,
    "reraStateCode" TEXT,
    "reraCertificateObjectKey" TEXT,
    "reraCertificateFileName" TEXT,
    "reraVerificationStatus" "VerificationStatus" NOT NULL DEFAULT 'UNVERIFIED',
    "reraVerifiedAt" TIMESTAMP(3),
    "reraReviewerUserId" UUID,
    "reraReviewerNotes" TEXT,
    "mentorshipStatus" "AgentMentorshipStatus" NOT NULL DEFAULT 'PENDING_ASSIGNMENT',
    "assistedDealsCount" INTEGER NOT NULL DEFAULT 0,
    "assistedDealsMilestoneTarget" INTEGER NOT NULL DEFAULT 5,
    "mentorshipMilestoneCompleted" BOOLEAN NOT NULL DEFAULT false,
    "mentorshipMilestoneCompletedAt" TIMESTAMP(3),
    "legalEligibilityStatus" "AgentLegalEligibilityStatus" NOT NULL DEFAULT 'PENDING_REQUIREMENTS',
    "legalEligible" BOOLEAN NOT NULL DEFAULT false,
    "independentWorkEligible" BOOLEAN NOT NULL DEFAULT false,
    "eligibilityNotes" TEXT,
    "rankingScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "rankingTier" TEXT NOT NULL DEFAULT 'BRONZE',
    "serviceCityIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "serviceLocalityIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "yearsExperienceDeclared" INTEGER NOT NULL DEFAULT 0,
    "bio" TEXT,
    "isApprovedSeniorMentor" BOOLEAN NOT NULL DEFAULT false,
    "maxMenteeCapacity" INTEGER NOT NULL DEFAULT 5,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_onboarding_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_modules" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "mediaType" "TrainingMediaType" NOT NULL DEFAULT 'AUDIO_PODCAST',
    "mediaUrl" TEXT NOT NULL,
    "studyNotes" TEXT NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 15,
    "applicableTracks" "AgentOnboardingTrack"[] DEFAULT ARRAY['NEW_NO_RERA', 'EXPERIENCED_NO_RERA', 'EXPERIENCED_RERA']::"AgentOnboardingTrack"[],
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isRequired" BOOLEAN NOT NULL DEFAULT true,
    "passingScorePct" INTEGER NOT NULL DEFAULT 70,
    "questionsJson" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "training_modules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_progress" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "moduleId" UUID NOT NULL,
    "mediaCompleted" BOOLEAN NOT NULL DEFAULT false,
    "lastScorePct" DOUBLE PRECISION,
    "passed" BOOLEAN NOT NULL DEFAULT false,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "completedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "training_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_attempts" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "moduleId" UUID NOT NULL,
    "answersJson" JSONB NOT NULL,
    "scorePct" DOUBLE PRECISION NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assessment_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mentorship_assignments" (
    "id" UUID NOT NULL,
    "mentorUserId" UUID NOT NULL,
    "menteeUserId" UUID NOT NULL,
    "assignedByUserId" UUID,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "mentorship_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assisted_deal_records" (
    "id" UUID NOT NULL,
    "menteeUserId" UUID NOT NULL,
    "mentorUserId" UUID NOT NULL,
    "dealCollaborationId" UUID,
    "propertyListingId" UUID,
    "buyerRequirementId" UUID,
    "summary" TEXT NOT NULL,
    "mentorSignedOff" BOOLEAN NOT NULL DEFAULT false,
    "adminVerified" BOOLEAN NOT NULL DEFAULT false,
    "signedOffAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assisted_deal_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_property_enquiries" (
    "id" UUID NOT NULL,
    "propertyListingId" UUID NOT NULL,
    "submittingAgentUserId" UUID NOT NULL,
    "mentorUserId" UUID,
    "requiresMentorSupervision" BOOLEAN NOT NULL DEFAULT false,
    "mentorApproved" BOOLEAN NOT NULL DEFAULT false,
    "mentorApprovedAt" TIMESTAMP(3),
    "sellerName" TEXT NOT NULL,
    "sellerPhone" TEXT NOT NULL,
    "sellerWhatsapp" TEXT,
    "sellerEmail" TEXT,
    "sellerOwnershipNote" TEXT,
    "checklistTemplateCode" TEXT NOT NULL DEFAULT 'GENERAL_RESIDENTIAL',
    "checklistItemsJson" JSONB NOT NULL DEFAULT '[]',
    "allRequiredChecklistPassed" BOOLEAN NOT NULL DEFAULT false,
    "missingDocsAdviceSummary" TEXT,
    "expectedDocCompletionDate" TIMESTAMP(3),
    "commissionMandateAccepted" BOOLEAN NOT NULL DEFAULT false,
    "commissionMandateConsentAt" TIMESTAMP(3),
    "commissionMandateTermsText" TEXT NOT NULL,
    "commissionMandateDocKey" TEXT,
    "disclaimerAccepted" BOOLEAN NOT NULL DEFAULT false,
    "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "verifiedByUserId" UUID,
    "verifiedAt" TIMESTAMP(3),
    "verificationNotes" TEXT,
    "matchingAvailability" "B2BMatchingAvailability" NOT NULL DEFAULT 'PAUSED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_property_enquiries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "buyer_requirements" (
    "id" UUID NOT NULL,
    "referenceCode" TEXT NOT NULL,
    "submittingAgentUserId" UUID NOT NULL,
    "mentorUserId" UUID,
    "requiresMentorSupervision" BOOLEAN NOT NULL DEFAULT false,
    "mentorApproved" BOOLEAN NOT NULL DEFAULT false,
    "buyerName" TEXT NOT NULL,
    "buyerPhone" TEXT NOT NULL,
    "buyerWhatsapp" TEXT,
    "buyerEmail" TEXT,
    "purpose" "ListingPurpose" NOT NULL,
    "propertyCategory" "PropertyCategory" NOT NULL DEFAULT 'RESIDENTIAL',
    "preferredPropertyTypes" "PropertyTypeCode"[] DEFAULT ARRAY['APARTMENT']::"PropertyTypeCode"[],
    "cityId" UUID NOT NULL,
    "preferredLocalityIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "budgetMin" DECIMAL(16,2) NOT NULL,
    "budgetMax" DECIMAL(16,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "minAreaSqFt" DECIMAL(14,2),
    "maxAreaSqFt" DECIMAL(14,2),
    "minBedrooms" INTEGER,
    "requirementsSummary" TEXT NOT NULL,
    "urgencyLevel" TEXT NOT NULL DEFAULT 'STANDARD',
    "genuinityValidated" BOOLEAN NOT NULL DEFAULT false,
    "genuinityChecklistJson" JSONB NOT NULL DEFAULT '[]',
    "genuinityNotes" TEXT,
    "commissionMandateAccepted" BOOLEAN NOT NULL DEFAULT false,
    "commissionMandateConsentAt" TIMESTAMP(3),
    "commissionMandateTermsText" TEXT NOT NULL,
    "commissionMandateDocKey" TEXT,
    "disclaimerAccepted" BOOLEAN NOT NULL DEFAULT false,
    "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "verifiedByUserId" UUID,
    "verifiedAt" TIMESTAMP(3),
    "verificationNotes" TEXT,
    "availabilityStatus" "B2BMatchingAvailability" NOT NULL DEFAULT 'PAUSED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "buyer_requirements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matching_platform_configs" (
    "id" UUID NOT NULL,
    "configKey" TEXT NOT NULL DEFAULT 'DEFAULT',
    "priceTolerancePct" DECIMAL(5,2) NOT NULL DEFAULT 15.00,
    "areaTolerancePct" DECIMAL(5,2) NOT NULL DEFAULT 20.00,
    "minCompatibilityScore" INTEGER NOT NULL DEFAULT 50,
    "suggestedPropertyAgentPct" DECIMAL(5,2),
    "suggestedRequirementAgentPct" DECIMAL(5,2),
    "suggestedPlatformFeePct" DECIMAL(5,2),
    "splitGuidanceNotes" TEXT,
    "updatedByUserId" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "matching_platform_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_matches" (
    "id" UUID NOT NULL,
    "propertyEnquiryId" UUID NOT NULL,
    "buyerRequirementId" UUID NOT NULL,
    "propertyAgentUserId" UUID NOT NULL,
    "requirementAgentUserId" UUID NOT NULL,
    "compatibilityScore" DOUBLE PRECISION NOT NULL,
    "priceVariancePct" DECIMAL(6,2) NOT NULL,
    "toleranceAppliedPct" DECIMAL(5,2) NOT NULL,
    "matchingReasonsJson" JSONB NOT NULL DEFAULT '[]',
    "differencesJson" JSONB NOT NULL DEFAULT '[]',
    "status" "AgentMatchStatus" NOT NULL DEFAULT 'SUGGESTED',
    "requestedByUserId" UUID,
    "requestedAt" TIMESTAMP(3),
    "respondedByUserId" UUID,
    "respondedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deal_collaborations" (
    "id" UUID NOT NULL,
    "dealCode" TEXT NOT NULL,
    "matchId" UUID NOT NULL,
    "propertyEnquiryId" UUID NOT NULL,
    "buyerRequirementId" UUID NOT NULL,
    "propertyAgentUserId" UUID NOT NULL,
    "requirementAgentUserId" UUID NOT NULL,
    "mentorUserId" UUID,
    "conversationId" UUID,
    "stage" "DealStage" NOT NULL DEFAULT 'COLLABORATION_ACTIVE',
    "agreedPrice" DECIMAL(16,2),
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "agreedTermsSummary" TEXT,
    "assistedCreditGranted" BOOLEAN NOT NULL DEFAULT false,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deal_collaborations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deal_activity_entries" (
    "id" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "actorUserId" UUID NOT NULL,
    "entryType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "payloadJson" JSONB,
    "acknowledgedByCounterparty" BOOLEAN NOT NULL DEFAULT false,
    "acknowledgedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deal_activity_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deal_advance_payments" (
    "id" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "uploadedByUserId" UUID NOT NULL,
    "amount" DECIMAL(16,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "paymentMode" TEXT NOT NULL,
    "transactionReference" TEXT NOT NULL,
    "paymentDate" TIMESTAMP(3) NOT NULL,
    "proofObjectKey" TEXT NOT NULL,
    "proofFileName" TEXT NOT NULL,
    "proposedRegistrationDate" TIMESTAMP(3),
    "verificationStatus" "DealPaymentVerificationStatus" NOT NULL DEFAULT 'SUBMITTED',
    "verifiedByUserId" UUID,
    "verifiedAt" TIMESTAMP(3),
    "verificationNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deal_advance_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deal_registration_milestones" (
    "id" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "proposedDate" TIMESTAMP(3) NOT NULL,
    "actualRegistrationDate" TIMESTAMP(3),
    "registrarOffice" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "delayReasonsJson" JSONB NOT NULL DEFAULT '[]',
    "completionProofObjectKey" TEXT,
    "completionProofFileName" TEXT,
    "propertyAgentPresent" BOOLEAN NOT NULL DEFAULT false,
    "requirementAgentPresent" BOOLEAN NOT NULL DEFAULT false,
    "verifiedByUserId" UUID,
    "verifiedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deal_registration_milestones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deal_commission_split_agreements" (
    "id" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "proposedByUserId" UUID NOT NULL,
    "propertyAgentSharePct" DECIMAL(5,2) NOT NULL,
    "requirementAgentSharePct" DECIMAL(5,2) NOT NULL,
    "platformFeePct" DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    "totalExpectedCommission" DECIMAL(16,2),
    "splitNotes" TEXT,
    "propertyAgentAgreed" BOOLEAN NOT NULL DEFAULT false,
    "propertyAgentAgreedAt" TIMESTAMP(3),
    "requirementAgentAgreed" BOOLEAN NOT NULL DEFAULT false,
    "requirementAgentAgreedAt" TIMESTAMP(3),
    "status" "CommissionAgreementStatus" NOT NULL DEFAULT 'PROPOSED',
    "lockedTermsSnapshotJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deal_commission_split_agreements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deal_commission_settlements" (
    "id" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "sellerCommissionAmount" DECIMAL(16,2) NOT NULL,
    "sellerBankTransferRef" TEXT,
    "sellerProofObjectKey" TEXT,
    "sellerPaymentStatus" "DealPaymentVerificationStatus" NOT NULL DEFAULT 'PENDING_UPLOAD',
    "buyerCommissionAmount" DECIMAL(16,2) NOT NULL,
    "buyerBankTransferRef" TEXT,
    "buyerProofObjectKey" TEXT,
    "buyerPaymentStatus" "DealPaymentVerificationStatus" NOT NULL DEFAULT 'PENDING_UPLOAD',
    "verifiedByUserId" UUID,
    "verifiedAt" TIMESTAMP(3),
    "computedPropertyAgentPayout" DECIMAL(16,2),
    "computedRequirementAgentPayout" DECIMAL(16,2),
    "computedPlatformFee" DECIMAL(16,2),
    "settlementStatus" "DealSettlementStatus" NOT NULL DEFAULT 'NOT_READY',
    "settledAt" TIMESTAMP(3),
    "settlementNotes" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deal_commission_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deal_failure_records" (
    "id" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "reportedByUserId" UUID NOT NULL,
    "failureCategory" TEXT NOT NULL,
    "reasonDetails" TEXT NOT NULL,
    "reopenProperty" BOOLEAN NOT NULL DEFAULT true,
    "reopenRequirement" BOOLEAN NOT NULL DEFAULT true,
    "replacementRequestedFor" TEXT NOT NULL DEFAULT 'NONE',
    "replacementReason" TEXT,
    "adminReviewedByUserId" UUID,
    "adminReviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deal_failure_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_complaints" (
    "id" UUID NOT NULL,
    "complaintNumber" TEXT NOT NULL,
    "complainantUserId" UUID NOT NULL,
    "respondentUserId" UUID,
    "dealId" UUID,
    "matchId" UUID,
    "category" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "evidenceKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "AgentComplaintStatus" NOT NULL DEFAULT 'OPEN',
    "reviewedByUserId" UUID,
    "resolutionNotes" TEXT,
    "rankingImpactApplied" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_complaints_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "agent_onboarding_profiles_userId_key" ON "agent_onboarding_profiles"("userId");

-- CreateIndex
CREATE INDEX "agent_onboarding_profiles_track_independentWorkEligible_ran_idx" ON "agent_onboarding_profiles"("track", "independentWorkEligible", "rankingScore");

-- CreateIndex
CREATE INDEX "agent_onboarding_profiles_reraVerificationStatus_idx" ON "agent_onboarding_profiles"("reraVerificationStatus");

-- CreateIndex
CREATE UNIQUE INDEX "training_modules_code_key" ON "training_modules"("code");

-- CreateIndex
CREATE INDEX "training_modules_sortOrder_isActive_idx" ON "training_modules"("sortOrder", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "training_progress_userId_moduleId_key" ON "training_progress"("userId", "moduleId");

-- CreateIndex
CREATE INDEX "assessment_attempts_userId_moduleId_submittedAt_idx" ON "assessment_attempts"("userId", "moduleId", "submittedAt");

-- CreateIndex
CREATE INDEX "mentorship_assignments_menteeUserId_status_idx" ON "mentorship_assignments"("menteeUserId", "status");

-- CreateIndex
CREATE INDEX "mentorship_assignments_mentorUserId_status_idx" ON "mentorship_assignments"("mentorUserId", "status");

-- CreateIndex
CREATE INDEX "assisted_deal_records_menteeUserId_adminVerified_idx" ON "assisted_deal_records"("menteeUserId", "adminVerified");

-- CreateIndex
CREATE UNIQUE INDEX "agent_property_enquiries_propertyListingId_key" ON "agent_property_enquiries"("propertyListingId");

-- CreateIndex
CREATE INDEX "agent_property_enquiries_verificationStatus_matchingAvailab_idx" ON "agent_property_enquiries"("verificationStatus", "matchingAvailability");

-- CreateIndex
CREATE INDEX "agent_property_enquiries_submittingAgentUserId_idx" ON "agent_property_enquiries"("submittingAgentUserId");

-- CreateIndex
CREATE UNIQUE INDEX "buyer_requirements_referenceCode_key" ON "buyer_requirements"("referenceCode");

-- CreateIndex
CREATE INDEX "buyer_requirements_verificationStatus_availabilityStatus_pu_idx" ON "buyer_requirements"("verificationStatus", "availabilityStatus", "purpose");

-- CreateIndex
CREATE INDEX "buyer_requirements_cityId_propertyCategory_idx" ON "buyer_requirements"("cityId", "propertyCategory");

-- CreateIndex
CREATE INDEX "buyer_requirements_submittingAgentUserId_idx" ON "buyer_requirements"("submittingAgentUserId");

-- CreateIndex
CREATE UNIQUE INDEX "matching_platform_configs_configKey_key" ON "matching_platform_configs"("configKey");

-- CreateIndex
CREATE INDEX "agent_matches_propertyAgentUserId_status_idx" ON "agent_matches"("propertyAgentUserId", "status");

-- CreateIndex
CREATE INDEX "agent_matches_requirementAgentUserId_status_idx" ON "agent_matches"("requirementAgentUserId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "agent_matches_propertyEnquiryId_buyerRequirementId_key" ON "agent_matches"("propertyEnquiryId", "buyerRequirementId");

-- CreateIndex
CREATE UNIQUE INDEX "deal_collaborations_dealCode_key" ON "deal_collaborations"("dealCode");

-- CreateIndex
CREATE UNIQUE INDEX "deal_collaborations_matchId_key" ON "deal_collaborations"("matchId");

-- CreateIndex
CREATE UNIQUE INDEX "deal_collaborations_conversationId_key" ON "deal_collaborations"("conversationId");

-- CreateIndex
CREATE INDEX "deal_collaborations_stage_updatedAt_idx" ON "deal_collaborations"("stage", "updatedAt");

-- CreateIndex
CREATE INDEX "deal_collaborations_propertyAgentUserId_stage_idx" ON "deal_collaborations"("propertyAgentUserId", "stage");

-- CreateIndex
CREATE INDEX "deal_collaborations_requirementAgentUserId_stage_idx" ON "deal_collaborations"("requirementAgentUserId", "stage");

-- CreateIndex
CREATE INDEX "deal_activity_entries_dealId_createdAt_idx" ON "deal_activity_entries"("dealId", "createdAt");

-- CreateIndex
CREATE INDEX "deal_advance_payments_dealId_verificationStatus_idx" ON "deal_advance_payments"("dealId", "verificationStatus");

-- CreateIndex
CREATE UNIQUE INDEX "deal_registration_milestones_dealId_key" ON "deal_registration_milestones"("dealId");

-- CreateIndex
CREATE UNIQUE INDEX "deal_commission_split_agreements_dealId_key" ON "deal_commission_split_agreements"("dealId");

-- CreateIndex
CREATE UNIQUE INDEX "deal_commission_settlements_dealId_key" ON "deal_commission_settlements"("dealId");

-- CreateIndex
CREATE INDEX "deal_failure_records_dealId_idx" ON "deal_failure_records"("dealId");

-- CreateIndex
CREATE UNIQUE INDEX "agent_complaints_complaintNumber_key" ON "agent_complaints"("complaintNumber");

-- CreateIndex
CREATE INDEX "agent_complaints_status_createdAt_idx" ON "agent_complaints"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "agent_onboarding_profiles" ADD CONSTRAINT "agent_onboarding_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_progress" ADD CONSTRAINT "training_progress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_progress" ADD CONSTRAINT "training_progress_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "training_modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_attempts" ADD CONSTRAINT "assessment_attempts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_attempts" ADD CONSTRAINT "assessment_attempts_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "training_modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mentorship_assignments" ADD CONSTRAINT "mentorship_assignments_mentorUserId_fkey" FOREIGN KEY ("mentorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mentorship_assignments" ADD CONSTRAINT "mentorship_assignments_menteeUserId_fkey" FOREIGN KEY ("menteeUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assisted_deal_records" ADD CONSTRAINT "assisted_deal_records_menteeUserId_fkey" FOREIGN KEY ("menteeUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assisted_deal_records" ADD CONSTRAINT "assisted_deal_records_mentorUserId_fkey" FOREIGN KEY ("mentorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assisted_deal_records" ADD CONSTRAINT "assisted_deal_records_dealCollaborationId_fkey" FOREIGN KEY ("dealCollaborationId") REFERENCES "deal_collaborations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_property_enquiries" ADD CONSTRAINT "agent_property_enquiries_propertyListingId_fkey" FOREIGN KEY ("propertyListingId") REFERENCES "property_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_property_enquiries" ADD CONSTRAINT "agent_property_enquiries_submittingAgentUserId_fkey" FOREIGN KEY ("submittingAgentUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_property_enquiries" ADD CONSTRAINT "agent_property_enquiries_mentorUserId_fkey" FOREIGN KEY ("mentorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buyer_requirements" ADD CONSTRAINT "buyer_requirements_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "cities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buyer_requirements" ADD CONSTRAINT "buyer_requirements_submittingAgentUserId_fkey" FOREIGN KEY ("submittingAgentUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buyer_requirements" ADD CONSTRAINT "buyer_requirements_mentorUserId_fkey" FOREIGN KEY ("mentorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_matches" ADD CONSTRAINT "agent_matches_propertyEnquiryId_fkey" FOREIGN KEY ("propertyEnquiryId") REFERENCES "agent_property_enquiries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_matches" ADD CONSTRAINT "agent_matches_buyerRequirementId_fkey" FOREIGN KEY ("buyerRequirementId") REFERENCES "buyer_requirements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_matches" ADD CONSTRAINT "agent_matches_propertyAgentUserId_fkey" FOREIGN KEY ("propertyAgentUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_matches" ADD CONSTRAINT "agent_matches_requirementAgentUserId_fkey" FOREIGN KEY ("requirementAgentUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_collaborations" ADD CONSTRAINT "deal_collaborations_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "agent_matches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_collaborations" ADD CONSTRAINT "deal_collaborations_propertyEnquiryId_fkey" FOREIGN KEY ("propertyEnquiryId") REFERENCES "agent_property_enquiries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_collaborations" ADD CONSTRAINT "deal_collaborations_buyerRequirementId_fkey" FOREIGN KEY ("buyerRequirementId") REFERENCES "buyer_requirements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_collaborations" ADD CONSTRAINT "deal_collaborations_propertyAgentUserId_fkey" FOREIGN KEY ("propertyAgentUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_collaborations" ADD CONSTRAINT "deal_collaborations_requirementAgentUserId_fkey" FOREIGN KEY ("requirementAgentUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_collaborations" ADD CONSTRAINT "deal_collaborations_mentorUserId_fkey" FOREIGN KEY ("mentorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_collaborations" ADD CONSTRAINT "deal_collaborations_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "conversations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_activity_entries" ADD CONSTRAINT "deal_activity_entries_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "deal_collaborations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_advance_payments" ADD CONSTRAINT "deal_advance_payments_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "deal_collaborations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_registration_milestones" ADD CONSTRAINT "deal_registration_milestones_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "deal_collaborations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_commission_split_agreements" ADD CONSTRAINT "deal_commission_split_agreements_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "deal_collaborations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_commission_settlements" ADD CONSTRAINT "deal_commission_settlements_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "deal_collaborations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_failure_records" ADD CONSTRAINT "deal_failure_records_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "deal_collaborations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_complaints" ADD CONSTRAINT "agent_complaints_complainantUserId_fkey" FOREIGN KEY ("complainantUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_complaints" ADD CONSTRAINT "agent_complaints_respondentUserId_fkey" FOREIGN KEY ("respondentUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_complaints" ADD CONSTRAINT "agent_complaints_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "deal_collaborations"("id") ON DELETE SET NULL ON UPDATE CASCADE;


ALTER TABLE "matching_platform_configs" ADD CONSTRAINT "chk_matching_price_tolerance_10_20" CHECK ("priceTolerancePct" >= 10 AND "priceTolerancePct" <= 20);
