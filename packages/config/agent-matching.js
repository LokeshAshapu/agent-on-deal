'use strict';

function normalizePurposeGroup(purpose) {
  return ['RENT', 'LEASE'].includes(purpose) ? 'LEASE' : 'SALE';
}

function evaluateMatchCompatibility(input) {
  const { property, requirement, config } = input;

  if (property.verificationStatus !== 'VERIFIED' || requirement.verificationStatus !== 'VERIFIED') {
    return {
      compatible: false,
      compatibilityScore: 0,
      priceVariancePct: 0,
      matchingReasons: [],
      differences: ['Unverified submission'],
    };
  }

  const openStatuses = ['OPEN_FOR_MATCHING', 'FAILED_REOPENED'];
  if (!openStatuses.includes(property.matchingAvailability) || !openStatuses.includes(requirement.availabilityStatus)) {
    return {
      compatible: false,
      compatibilityScore: 0,
      priceVariancePct: 0,
      matchingReasons: [],
      differences: ['Not open for matching'],
    };
  }

  if (property.submittingAgentUserId === requirement.submittingAgentUserId) {
    return {
      compatible: false,
      compatibilityScore: 0,
      priceVariancePct: 0,
      matchingReasons: [],
      differences: ['Same submitting agent'],
    };
  }

  if (normalizePurposeGroup(property.purpose) !== normalizePurposeGroup(requirement.purpose)) {
    return {
      compatible: false,
      compatibilityScore: 0,
      priceVariancePct: 0,
      matchingReasons: [],
      differences: ['Purpose mismatch (Sale vs Lease)'],
    };
  }

  if (property.category !== requirement.propertyCategory) {
    return {
      compatible: false,
      compatibilityScore: 0,
      priceVariancePct: 0,
      matchingReasons: [],
      differences: ['Property category mismatch'],
    };
  }

  if (
    Array.isArray(requirement.preferredPropertyTypes) &&
    requirement.preferredPropertyTypes.length > 0 &&
    !requirement.preferredPropertyTypes.includes(property.propertyType)
  ) {
    return {
      compatible: false,
      compatibilityScore: 0,
      priceVariancePct: 0,
      matchingReasons: [],
      differences: ['Property type mismatch'],
    };
  }

  if (property.cityId !== requirement.cityId) {
    return {
      compatible: false,
      compatibilityScore: 0,
      priceVariancePct: 0,
      matchingReasons: [],
      differences: ['Different city'],
    };
  }

  let priceVariancePct = 0;
  const reasons = [];
  const differences = [];
  let score = 0;

  reasons.push(`Matching transaction purpose (${normalizePurposeGroup(property.purpose)}) & asset type (${property.propertyType})`);
  score += 25;

  if (Array.isArray(requirement.preferredLocalityIds) && requirement.preferredLocalityIds.includes(property.localityId)) {
    reasons.push('Preferred target locality matches property location');
    score += 20;
  } else {
    score += 8;
    differences.push('Same city but outside buyer primary selected localities');
  }

  if (property.price >= requirement.budgetMin && property.price <= requirement.budgetMax) {
    priceVariancePct = 0;
    reasons.push('Expected price lies directly inside buyer target budget band');
    score += 35;
  } else if (property.price > requirement.budgetMax && requirement.budgetMax > 0) {
    priceVariancePct = Number((((property.price - requirement.budgetMax) / requirement.budgetMax) * 100).toFixed(2));
    if (priceVariancePct > config.priceTolerancePct) {
      return {
        compatible: false,
        compatibilityScore: 0,
        priceVariancePct,
        matchingReasons: [],
        differences: [`+${priceVariancePct}% exceeds configured +${config.priceTolerancePct}% budget tolerance`],
      };
    }
    const proximityRatio = 1 - priceVariancePct / Math.max(1, config.priceTolerancePct);
    score += Math.round(18 + proximityRatio * 15);
    differences.push(`+${priceVariancePct}% above buyer max budget (within configured ±${config.priceTolerancePct}% tolerance)`);
  } else if (property.price < requirement.budgetMin && requirement.budgetMin > 0) {
    priceVariancePct = Number((((property.price - requirement.budgetMin) / requirement.budgetMin) * 100).toFixed(2));
    const absUnder = Math.abs(priceVariancePct);
    if (absUnder > config.priceTolerancePct) {
      return {
        compatible: false,
        compatibilityScore: 0,
        priceVariancePct,
        matchingReasons: [],
        differences: [`-${absUnder}% below minimum budget threshold`],
      };
    }
    score += 24;
    differences.push(`${priceVariancePct}% below buyer target minimum budget (within configured ±${config.priceTolerancePct}% tolerance)`);
  }

  if (requirement.minAreaSqFt && property.areaSqFt) {
    if (property.areaSqFt >= requirement.minAreaSqFt) {
      reasons.push(`Built-up area (${property.areaSqFt} sq.ft) meets minimum requirement`);
      score += 10;
    } else {
      const areaShortfallPct = ((requirement.minAreaSqFt - property.areaSqFt) / requirement.minAreaSqFt) * 100;
      if (areaShortfallPct <= config.areaTolerancePct) {
        score += 5;
        differences.push(`Area is ${areaShortfallPct.toFixed(1)}% smaller than target ${requirement.minAreaSqFt} sq.ft`);
      } else {
        differences.push(`Area (${property.areaSqFt} sq.ft) below desired ${requirement.minAreaSqFt} sq.ft`);
      }
    }
  } else {
    score += 10;
  }

  if (requirement.minBedrooms !== null && property.bedrooms !== null) {
    if (property.bedrooms >= requirement.minBedrooms) {
      reasons.push(`${property.bedrooms} BHK configuration satisfies minimum ${requirement.minBedrooms} BHK`);
      score += 10;
    } else {
      differences.push(`${property.bedrooms} BHK vs requested minimum ${requirement.minBedrooms} BHK`);
    }
  } else {
    score += 10;
  }

  const finalScore = Math.min(100, Math.max(0, Math.round(score)));
  if (finalScore < config.minCompatibilityScore) {
    return {
      compatible: false,
      compatibilityScore: finalScore,
      priceVariancePct,
      matchingReasons: reasons,
      differences: [...differences, `Score ${finalScore} below configured threshold ${config.minCompatibilityScore}`],
    };
  }

  return {
    compatible: true,
    compatibilityScore: finalScore,
    priceVariancePct,
    matchingReasons: reasons,
    differences,
  };
}

async function getOrCreateMatchingConfig(prisma) {
  let cfg = await prisma.matchingPlatformConfig.findUnique({ where: { configKey: 'DEFAULT' } });
  if (!cfg) {
    cfg = await prisma.matchingPlatformConfig.create({
      data: {
        configKey: 'DEFAULT',
        priceTolerancePct: 15.0,
        areaTolerancePct: 20.0,
        minCompatibilityScore: 50,
        splitGuidanceNotes:
          'Optional starting suggestion only. Collaborating agents agree exact per-deal percentages inside Deal Rooms.',
      },
    });
  }
  return {
    ...cfg,
    priceTolerancePct: Number(cfg.priceTolerancePct),
    areaTolerancePct: Number(cfg.areaTolerancePct),
    suggestedPropertyAgentPct: cfg.suggestedPropertyAgentPct ? Number(cfg.suggestedPropertyAgentPct) : null,
    suggestedRequirementAgentPct: cfg.suggestedRequirementAgentPct ? Number(cfg.suggestedRequirementAgentPct) : null,
    suggestedPlatformFeePct: cfg.suggestedPlatformFeePct ? Number(cfg.suggestedPlatformFeePct) : null,
  };
}

async function runAgentMatchingSweep(prisma, options) {
  const onMatchCreated = options && typeof options.onMatchCreated === 'function' ? options.onMatchCreated : null;

  const executeSweep = async (db) => {
    const config = await getOrCreateMatchingConfig(db);
    const [enquiries, requirements] = await Promise.all([
      db.agentPropertyEnquiry.findMany({
        where: {
          verificationStatus: 'VERIFIED',
          matchingAvailability: { in: ['OPEN_FOR_MATCHING', 'FAILED_REOPENED'] },
        },
        include: { listing: { include: { property: true } } },
      }),
      db.buyerRequirement.findMany({
        where: {
          verificationStatus: 'VERIFIED',
          availabilityStatus: { in: ['OPEN_FOR_MATCHING', 'FAILED_REOPENED'] },
        },
      }),
    ]);

    let createdCount = 0;
    let updatedCount = 0;
    const createdEvents = [];

    for (const enq of enquiries) {
      const prop = enq.listing.property;
      for (const req of requirements) {
        const evalResult = evaluateMatchCompatibility({
          property: {
            id: enq.id,
            submittingAgentUserId: enq.submittingAgentUserId,
            verificationStatus: enq.verificationStatus,
            matchingAvailability: enq.matchingAvailability,
            purpose: enq.listing.purpose,
            category: prop.category,
            propertyType: prop.propertyType,
            cityId: prop.cityId,
            localityId: prop.localityId,
            price: Number(enq.listing.price),
            areaSqFt: prop.builtUpAreaSqFt
              ? Number(prop.builtUpAreaSqFt)
              : prop.carpetAreaSqFt
                ? Number(prop.carpetAreaSqFt)
                : null,
            bedrooms: prop.bedrooms,
          },
          requirement: {
            id: req.id,
            submittingAgentUserId: req.submittingAgentUserId,
            verificationStatus: req.verificationStatus,
            availabilityStatus: req.availabilityStatus,
            purpose: req.purpose,
            propertyCategory: req.propertyCategory,
            preferredPropertyTypes: req.preferredPropertyTypes,
            cityId: req.cityId,
            preferredLocalityIds: req.preferredLocalityIds,
            budgetMin: Number(req.budgetMin),
            budgetMax: Number(req.budgetMax),
            minAreaSqFt: req.minAreaSqFt ? Number(req.minAreaSqFt) : null,
            maxAreaSqFt: req.maxAreaSqFt ? Number(req.maxAreaSqFt) : null,
            minBedrooms: req.minBedrooms,
          },
          config: {
            priceTolerancePct: config.priceTolerancePct,
            areaTolerancePct: config.areaTolerancePct,
            minCompatibilityScore: config.minCompatibilityScore,
          },
        });

        const existing = await db.agentMatch.findUnique({
          where: { propertyEnquiryId_buyerRequirementId: { propertyEnquiryId: enq.id, buyerRequirementId: req.id } },
        });

        if (!evalResult.compatible) {
          if (existing && existing.status === 'SUGGESTED') {
            await db.agentMatch.update({
              where: { id: existing.id },
              data: { status: 'EXPIRED' },
            });
          }
          continue;
        }

        if (!existing) {
          const match = await db.agentMatch.create({
            data: {
              propertyEnquiryId: enq.id,
              buyerRequirementId: req.id,
              propertyAgentUserId: enq.submittingAgentUserId,
              requirementAgentUserId: req.submittingAgentUserId,
              compatibilityScore: evalResult.compatibilityScore,
              priceVariancePct: evalResult.priceVariancePct,
              toleranceAppliedPct: config.priceTolerancePct,
              matchingReasonsJson: evalResult.matchingReasons,
              differencesJson: evalResult.differences,
              status: 'SUGGESTED',
            },
          });
          createdCount += 1;

          await db.notification.createMany({
            data: [
              {
                userId: enq.submittingAgentUserId,
                title: `New ${evalResult.compatibilityScore}% Property Match Found`,
                body: `A verified buyer requirement matches "${enq.listing.title}". Review and request collaboration.`,
                category: 'MATCHING',
                actionUrl: '/matches',
              },
              {
                userId: req.submittingAgentUserId,
                title: `New ${evalResult.compatibilityScore}% Requirement Match Found`,
                body: `Property "${enq.listing.title}" matches requirement ${req.referenceCode}.`,
                category: 'MATCHING',
                actionUrl: '/matches',
              },
            ],
          });

          createdEvents.push({ match, enq, req, evalResult });
        } else if (existing.status === 'SUGGESTED') {
          await db.agentMatch.update({
            where: { id: existing.id },
            data: {
              compatibilityScore: evalResult.compatibilityScore,
              priceVariancePct: evalResult.priceVariancePct,
              toleranceAppliedPct: config.priceTolerancePct,
              matchingReasonsJson: evalResult.matchingReasons,
              differencesJson: evalResult.differences,
            },
          });
          updatedCount += 1;
        }
      }
    }

    return { result: { createdCount, updatedCount, priceTolerancePct: config.priceTolerancePct }, createdEvents };
  };

  // Serialize sweeps across API and BullMQ workers with a transaction-level PostgreSQL advisory lock
  // so an older queued sweep never evaluates stale config after a newer tolerance update.
  const outcome =
    typeof prisma.$transaction === 'function' && typeof prisma.$executeRawUnsafe === 'function'
      ? await prisma.$transaction(
          async (tx) => {
            await tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock(88421001)');
            return executeSweep(tx);
          },
          { timeout: 30000 },
        )
      : await executeSweep(prisma);

  if (onMatchCreated) {
    for (const evt of outcome.createdEvents) {
      onMatchCreated(evt.match, evt.enq, evt.req, evt.evalResult);
    }
  }

  return outcome.result;
}

module.exports = {
  evaluateMatchCompatibility,
  getOrCreateMatchingConfig,
  runAgentMatchingSweep,
};
