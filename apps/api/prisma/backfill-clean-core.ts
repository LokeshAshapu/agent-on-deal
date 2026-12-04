import {
  CoreAgentApprovalStatus,
  CoreInventoryStatus,
  CoreRequirementStatus,
  DisclosurePolicyMode,
  ListingStatus,
  OrgMemberStatus,
  PrismaClient,
  VerificationStatus,
} from '@prisma/client';

const prisma = new PrismaClient();

function mapLegacyListingStatus(status: ListingStatus): CoreInventoryStatus {
  switch (status) {
    case ListingStatus.PUBLISHED:
    case ListingStatus.APPROVED:
      return CoreInventoryStatus.OPEN_FOR_MATCHING;
    case ListingStatus.SUBMITTED:
    case ListingStatus.UNDER_REVIEW:
    case ListingStatus.CHANGES_REQUESTED:
      return CoreInventoryStatus.PENDING_REVIEW;
    case ListingStatus.PAUSED:
      return CoreInventoryStatus.PAUSED;
    case ListingStatus.DRAFT:
      return CoreInventoryStatus.DRAFT;
    case ListingStatus.ARCHIVED:
      return CoreInventoryStatus.ARCHIVED;
    default:
      return CoreInventoryStatus.INACTIVE;
  }
}

function mapLegacyReqAvailability(status: string): CoreRequirementStatus {
  switch (status) {
    case 'OPEN_FOR_MATCHING':
    case 'FAILED_REOPENED':
      return CoreRequirementStatus.OPEN_FOR_MATCHING;
    case 'CLOSED':
      return CoreRequirementStatus.CLOSED;
    case 'PAUSED':
    default:
      return CoreRequirementStatus.PAUSED;
  }
}

export async function runCleanCoreBackfill() {
  const preCounts = {
    users: await prisma.user.count(),
    propertyListings: await prisma.propertyListing.count(),
    properties: await prisma.property.count(),
    buyerRequirements: await prisma.buyerRequirement.count(),
    agentOnboardingProfiles: await prisma.agentOnboardingProfile.count(),
    notifications: await prisma.notification.count(),
  };

  // 1. Ensure Stage 3 Disclosure Policy exists in strict locked mode
  await prisma.disclosurePolicy.upsert({
    where: { policyCode: 'DEFAULT_PLATFORM_POLICY' },
    update: {},
    create: {
      policyCode: 'DEFAULT_PLATFORM_POLICY',
      stage3ApprovedByClient: false,
      activeMode: DisclosurePolicyMode.LOCKED_PENDING_CLIENT_POLICY,
      notes:
        'Stage 3 complete address, exact map pins, private property documents, and client identity remain locked until an approved confirmation policy is authorized.',
    },
  });

  // 2. Backfill consolidated AgentProfile + AgentServiceArea without modifying legacy tables
  const agentRoleCodes = new Set(['AGENT', 'INDEPENDENT_AGENT', 'AGENCY_AGENT', 'AGENCY_MANAGER', 'AGENCY_OWNER']);
  const users = await prisma.user.findMany({
    where: { deletedAt: null },
    include: {
      userRoles: { include: { role: true } },
      profile: true,
      agentOnboardingProfile: true,
      organisationMemberships: {
        where: { status: OrgMemberStatus.ACTIVE },
        orderBy: { createdAt: 'asc' },
        take: 1,
      },
    },
  });

  let agentsProcessed = 0;
  for (const user of users) {
    const hasAgentRole = user.userRoles.some((ur) => agentRoleCodes.has(ur.role.code));
    if (!hasAgentRole && !user.agentOnboardingProfile) {
      continue;
    }

    const legacyProfile = user.profile;
    const legacyOnboarding = user.agentOnboardingProfile;
    const verificationStatus: VerificationStatus =
      legacyOnboarding?.reraVerificationStatus ??
      legacyProfile?.verificationStatus ??
      VerificationStatus.UNVERIFIED;

    const approvalStatus: CoreAgentApprovalStatus =
      user.status === 'ACTIVE' &&
      user.emailVerified &&
      (verificationStatus === VerificationStatus.VERIFIED || Boolean(legacyOnboarding?.legalEligible))
        ? CoreAgentApprovalStatus.APPROVED
        : verificationStatus === VerificationStatus.REJECTED
          ? CoreAgentApprovalStatus.REJECTED
          : verificationStatus === VerificationStatus.UNDER_REVIEW
            ? CoreAgentApprovalStatus.UNDER_REVIEW
            : CoreAgentApprovalStatus.PENDING;

    const cityIds = Array.from(
      new Set<string>([
        ...(legacyProfile?.cityId ? [legacyProfile.cityId] : []),
        ...(legacyProfile?.serviceCityIds ?? []),
        ...(legacyOnboarding?.serviceCityIds ?? []),
      ]),
    );

    const agentProfile = await prisma.agentProfile.upsert({
      where: { userId: user.id },
      update: {
        displayName: user.fullName,
        agencyOrganisationId: user.organisationMemberships[0]?.organisationId ?? undefined,
        primaryCityId: legacyProfile?.cityId ?? cityIds[0] ?? undefined,
      },
      create: {
        userId: user.id,
        displayName: user.fullName,
        bio: legacyOnboarding?.bio ?? legacyProfile?.bio ?? null,
        avatarUrl: legacyProfile?.avatarUrl ?? null,
        agencyOrganisationId: user.organisationMemberships[0]?.organisationId ?? null,
        primaryCityId: legacyProfile?.cityId ?? cityIds[0] ?? null,
        reraRegistrationNumber:
          legacyOnboarding?.reraRegistrationNumber ?? legacyProfile?.reraAgentRegistration ?? null,
        reraStateCode: legacyOnboarding?.reraStateCode ?? null,
        reraCertificateObjectKey: legacyOnboarding?.reraCertificateObjectKey ?? null,
        reraCertificateFileName: legacyOnboarding?.reraCertificateFileName ?? null,
        experienceYears:
          legacyOnboarding?.yearsExperienceDeclared ?? legacyProfile?.experienceYears ?? 0,
        specialisations: legacyProfile?.specialisations ?? [],
        languages: legacyProfile?.languages ?? [],
        verificationStatus,
        approvalStatus,
        reviewedAt: legacyProfile?.verifiedAt ?? legacyOnboarding?.reraVerifiedAt ?? null,
        preferredContactChannel: legacyProfile?.preferredContactChannel ?? 'IN_APP',
        rankingScore: legacyOnboarding?.rankingScore ?? 0,
      },
    });

    for (let idx = 0; idx < cityIds.length; idx += 1) {
      const cityId = cityIds[idx]!;
      const existingArea = await prisma.agentServiceArea.findFirst({
        where: { agentProfileId: agentProfile.id, cityId, localityId: null },
      });
      if (!existingArea) {
        const cityExists = await prisma.city.findUnique({ where: { id: cityId }, select: { id: true } });
        if (cityExists) {
          await prisma.agentServiceArea.create({
            data: {
              agentProfileId: agentProfile.id,
              cityId,
              isPrimary: idx === 0,
            },
          });
        }
      }
    }

    agentsProcessed += 1;
  }

  // 3. Backfill PropertyInventory + PropertyConfidentialDetail + Media + Documents
  const listings = await prisma.propertyListing.findMany({
    where: { deletedAt: null },
    include: {
      property: { include: { city: true, locality: true } },
      media: true,
      documents: true,
    },
  });

  let inventoriesBackfilled = 0;
  for (const listing of listings) {
    const existing = await prisma.propertyInventory.findUnique({
      where: { legacyListingId: listing.id },
      select: { id: true },
    });
    if (existing) continue;

    const ownerProfile = await prisma.agentProfile.findUnique({
      where: { userId: listing.createdByUserId },
      select: { id: true },
    });

    const coreSlug = `core-${listing.slug}`.slice(0, 140);
    const createdInventory = await prisma.propertyInventory.create({
      data: {
        agentUserId: listing.createdByUserId,
        agentProfileId: ownerProfile?.id ?? null,
        organisationId: listing.organisationId ?? null,
        legacyPropertyId: listing.propertyId,
        legacyListingId: listing.id,
        title: listing.title,
        slug: coreSlug,
        summary: listing.description,
        category: listing.property.category,
        propertyType: listing.property.propertyType,
        purpose: listing.purpose,
        status: mapLegacyListingStatus(listing.listingStatus),
        stateId: listing.property.stateId,
        cityId: listing.property.cityId,
        localityId: listing.property.localityId,
        approxAreaLabel: `${listing.property.locality.name}, ${listing.property.city.name}`,
        askingPrice: listing.price,
        currency: listing.currency,
        bedrooms: listing.property.bedrooms,
        bathrooms: listing.property.bathrooms,
        builtUpAreaSqFt: listing.property.builtUpAreaSqFt,
        carpetAreaSqFt: listing.property.carpetAreaSqFt,
        plotAreaSqFt: listing.property.plotAreaSqFt,
        facing: listing.property.facing,
        furnishing: listing.property.furnishing,
        isAvailableForMatching: listing.listingStatus === ListingStatus.PUBLISHED,
        confidentialDetail: {
          create: {
            exactAddressLine: listing.property.addressLine,
            landmark: listing.property.landmark,
            postalCode: listing.property.postalCode,
            latitude: listing.property.latitude,
            longitude: listing.property.longitude,
            sellerReferenceLabel: `REF-${listing.referenceCode}`,
          },
        },
        media: {
          create: listing.media.map((m) => ({
            mediaType: m.mediaType,
            objectKey: m.objectKey,
            url: m.url,
            caption: m.altText,
            isRedactedForStage1: false,
            sortOrder: m.sortOrder,
          })),
        },
        documents: {
          create: listing.documents.map((d) => ({
            documentType: d.docType,
            fileName: d.title,
            objectKey: d.objectKey,
            contentType: d.mimeType ?? 'application/pdf',
            sizeBytes: d.sizeBytes ?? 0,
            isStage3Only: d.isPrivate,
            verifiedStatus: listing.verificationStatus,
          })),
        },
      },
    });

    if (createdInventory.id) {
      inventoriesBackfilled += 1;
    }
  }

  // 4. Backfill CoreRequirement + CoreRequirementLocality + CoreRequirementConfidential
  const legacyRequirements = await prisma.buyerRequirement.findMany({
    include: { city: true },
  });

  let requirementsBackfilled = 0;
  for (const req of legacyRequirements) {
    const existing = await prisma.coreRequirement.findUnique({
      where: { legacyRequirementId: req.id },
      select: { id: true },
    });
    if (existing) continue;

    const agentProfile = await prisma.agentProfile.findUnique({
      where: { userId: req.submittingAgentUserId },
      select: { id: true, agencyOrganisationId: true },
    });

    const validLocalities =
      req.preferredLocalityIds.length > 0
        ? await prisma.locality.findMany({
            where: { id: { in: req.preferredLocalityIds }, cityId: req.cityId },
            select: { id: true },
          })
        : [];

    await prisma.coreRequirement.create({
      data: {
        agentUserId: req.submittingAgentUserId,
        agentProfileId: agentProfile?.id ?? null,
        organisationId: agentProfile?.agencyOrganisationId ?? null,
        legacyRequirementId: req.id,
        title: `${req.preferredPropertyTypes[0] ?? 'APARTMENT'} requirement in ${req.city.name}`,
        summary: req.requirementsSummary,
        category: req.propertyCategory,
        propertyType: req.preferredPropertyTypes[0] ?? 'APARTMENT',
        purpose: req.purpose,
        status: mapLegacyReqAvailability(req.availabilityStatus),
        cityId: req.cityId,
        budgetMin: req.budgetMin,
        budgetMax: req.budgetMax,
        currency: req.currency,
        minAreaSqFt: req.minAreaSqFt,
        maxAreaSqFt: req.maxAreaSqFt,
        minBedrooms: req.minBedrooms,
        urgencyLabel: req.urgencyLevel,
        preferredLocalities: {
          create: validLocalities.map((loc) => ({ localityId: loc.id })),
        },
        confidentialDetail: {
          create: {
            buyerClientName: req.buyerName,
            buyerClientPhone: req.buyerPhone,
            buyerClientEmail: req.buyerEmail,
          },
        },
      },
    });

    requirementsBackfilled += 1;
  }

  const postCounts = {
    users: await prisma.user.count(),
    propertyListings: await prisma.propertyListing.count(),
    properties: await prisma.property.count(),
    buyerRequirements: await prisma.buyerRequirement.count(),
    agentOnboardingProfiles: await prisma.agentOnboardingProfile.count(),
    notifications: await prisma.notification.count(),
    coreAgentProfiles: await prisma.agentProfile.count(),
    coreAgentServiceAreas: await prisma.agentServiceArea.count(),
    corePropertyInventories: await prisma.propertyInventory.count(),
    corePropertyConfidentialDetails: await prisma.propertyConfidentialDetail.count(),
    coreRequirements: await prisma.coreRequirement.count(),
    disclosurePolicies: await prisma.disclosurePolicy.count(),
  };

  console.log(
    JSON.stringify(
      {
        status: 'BACKFILL_COMPLETE',
        preCounts,
        migratedThisRun: {
          agentsProcessed,
          inventoriesBackfilled,
          requirementsBackfilled,
        },
        postCounts,
      },
      null,
      2,
    ),
  );
}

if (require.main === module) {
  runCleanCoreBackfill()
    .catch((err) => {
      console.error('Clean core backfill failed:', err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
