import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CoreAgentApprovalStatus,
  CoreCollaborationStatus,
  CoreInventoryStatus,
  CoreMatchStatus,
  CoreRequirementStatus,
  DisclosureAuditEventType,
  DisclosureStage,
  Prisma,
} from '@prisma/client';
import { requestCoreCollaborationSchema } from '@aod/validation';
import { AuthenticatedRequestUser, CurrentUser } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AgentsModule, AgentsService } from '../agents/agents.module';
import { DisclosureModule, DisclosureService } from '../disclosure/disclosure.module';
import { NotificationsService } from '../notifications/notifications.module';
import { RealtimeGateway } from '../realtime/realtime.module';

@Injectable()
export class CoreMatchingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly agents: AgentsService,
    private readonly disclosure: DisclosureService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
  ) { }

  private async getMatchExpiryHours(): Promise<number> {
    const cfg = await this.prisma.matchingPlatformConfig.findUnique({
      where: { configKey: 'DEFAULT' },
      select: { matchExpiryHours: true },
    });
    const envHours = Number(process.env.CORE_MATCH_EXPIRY_HOURS || 8);
    const configured = cfg?.matchExpiryHours ?? (Number.isFinite(envHours) && envHours > 0 ? envHours : 8);
    return Math.max(1, Math.min(168, configured));
  }

  private scoreCandidate(
    inv: {
      propertyType: string;
      askingPrice: unknown;
      localityId: string;
      facing: string | null;
      bedrooms: number | null;
      builtUpAreaSqFt?: unknown;
      plotAreaSqFt?: unknown;
    },
    req: {
      propertyType: string;
      budgetMin: unknown;
      budgetMax: unknown;
      preferredLocalityIds: string[];
      preferredFacing: string | null;
      minBedrooms: number | null;
      minAreaSqFt?: unknown;
      maxAreaSqFt?: unknown;
    },
  ) {
    let score = 35;
    const reasons: string[] = ['City & category aligned'];
    const partialReasons: string[] = [];

    if (inv.propertyType === req.propertyType) {
      score += 15;
      reasons.push('Exact property type match');
    } else {
      partialReasons.push(`Alternative property type (${inv.propertyType})`);
    }

    if (req.preferredLocalityIds.includes(inv.localityId)) {
      score += 20;
      reasons.push('Preferred locality match');
    } else {
      score += 8;
      partialReasons.push('Same city proximity band outside primary locality selection');
    }

    const price = Number(inv.askingPrice);
    const min = Number(req.budgetMin);
    const max = Number(req.budgetMax);
    if (price >= min && price <= max) {
      score += 15;
      reasons.push('Within stated budget range');
    } else if (price <= max * 1.15 && price >= min * 0.85) {
      score += 8;
      partialReasons.push('Budget within ±15% flexibility tolerance');
    }

    const invArea = Number(inv.builtUpAreaSqFt ?? inv.plotAreaSqFt ?? 0);
    const reqMinArea = req.minAreaSqFt ? Number(req.minAreaSqFt) : 0;
    const reqMaxArea = req.maxAreaSqFt ? Number(req.maxAreaSqFt) : 0;
    if (invArea > 0 && reqMinArea > 0) {
      const withinUpper = reqMaxArea > 0 ? invArea <= reqMaxArea * 1.15 : true;
      if (invArea >= reqMinArea && withinUpper) {
        score += 10;
        reasons.push('Area specification matches target range');
      } else if (invArea >= reqMinArea * 0.8) {
        score += 5;
        partialReasons.push('Area within 20% tolerance of minimum requirement');
      }
    }

    if (req.minBedrooms && inv.bedrooms && inv.bedrooms >= req.minBedrooms) {
      score += 5;
      reasons.push('Bedroom count satisfies minimum requirement');
    }
    if (req.preferredFacing && inv.facing === req.preferredFacing) {
      score += 5;
      reasons.push('Preferred facing matches');
    }
    return { score: Math.min(100, score), reasons, partialReasons };
  }

  private haversineKm(
    lat1?: number | null,
    lon1?: number | null,
    lat2?: number | null,
    lon2?: number | null,
  ): number | null {
    if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return null;
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Number((R * c).toFixed(1));
  }

  async findOpportunitiesForRequirement(userId: string, requirementId: string) {
    await this.agents.assertApprovedActiveAgent(userId);
    const req = await this.prisma.coreRequirement.findUnique({
      where: { id: requirementId },
      include: {
        city: { select: { id: true, name: true, latitude: true, longitude: true } },
        preferredLocalities: {
          include: { locality: { select: { id: true, name: true, latitude: true, longitude: true } } },
        },
      },
    });
    if (!req || req.deletedAt) throw new NotFoundException('Buyer requirement not found');
    if (req.agentUserId !== userId) {
      throw new ForbiddenException('You can only query matches for your own requirement');
    }

    const existingMatches = await this.prisma.coreMatch.findMany({
      where: { requirementId },
      select: { inventoryId: true },
    });
    const excludedInventoryIds = existingMatches.map((m) => m.inventoryId);

    const minFloor = Number(req.budgetMin) * 0.85;
    const maxCeil = Number(req.budgetMax) * 1.15;
    const prefLocs = req.preferredLocalities.map((l) => l.localityId);

    const candidates = await this.prisma.propertyInventory.findMany({
      where: {
        deletedAt: null,
        ...(excludedInventoryIds.length > 0 ? { id: { notIn: excludedInventoryIds } } : {}),
        agentUserId: { not: userId },
        agent: {
          status: 'ACTIVE',
          deletedAt: null,
          coreAgentProfile: { approvalStatus: CoreAgentApprovalStatus.APPROVED },
        },
        status: CoreInventoryStatus.OPEN_FOR_MATCHING,
        isAvailableForMatching: true,
        category: req.category,
        purpose: req.purpose,
        cityId: req.cityId,
        askingPrice: { gte: minFloor, lte: maxCeil },
      },
      include: {
        state: { select: { id: true, name: true, code: true } },
        city: { select: { id: true, name: true, slug: true, latitude: true, longitude: true } },
        locality: { select: { id: true, name: true, slug: true, latitude: true, longitude: true } },
        media: { orderBy: { sortOrder: 'asc' } },
        agent: {
          select: {
            id: true,
            fullName: true,
            coreAgentProfile: {
              select: {
                displayName: true,
                avatarUrl: true,
                experienceYears: true,
                rankingScore: true,
                verificationStatus: true,
                specialisations: true,
                primaryCity: { select: { name: true } },
              },
            },
          },
        },
      },
      take: 25,
    });

    const statsMap = await this.agents.getAgentReputationStats(
      Array.from(new Set(candidates.map((c) => c.agentUserId))),
    );

    await Promise.all(
      candidates.slice(0, 10).map((inv) =>
        this.disclosure.recordAuditEvent({
          actorUserId: userId,
          inventoryId: inv.id,
          requirementId: req.id,
          requestedStage: DisclosureStage.STAGE_1_DISCOVERY,
          effectiveStage: DisclosureStage.STAGE_1_DISCOVERY,
          eventType: DisclosureAuditEventType.STAGE1_PREVIEW_VIEWED,
          allowed: true,
          reason: 'OPPORTUNITY_STAGE1_DISCOVERY',
        }),
      ),
    );

    return candidates
      .map((inv) => {
        const scored = this.scoreCandidate(inv, {
          propertyType: req.propertyType,
          budgetMin: req.budgetMin,
          budgetMax: req.budgetMax,
          preferredLocalityIds: prefLocs,
          preferredFacing: req.preferredFacing,
          minBedrooms: req.minBedrooms,
          minAreaSqFt: req.minAreaSqFt,
          maxAreaSqFt: req.maxAreaSqFt,
        });
        const prof = inv.agent?.coreAgentProfile;
        const stats = statsMap.get(inv.agentUserId);
        const targetLoc = req.preferredLocalities[0]?.locality;
        const originLat = targetLoc?.latitude ?? req.city?.latitude ?? null;
        const originLng = targetLoc?.longitude ?? req.city?.longitude ?? null;
        const candLat = inv.locality?.latitude ?? inv.city?.latitude ?? null;
        const candLng = inv.locality?.longitude ?? inv.city?.longitude ?? null;
        const distanceKm =
          inv.localityId && prefLocs.includes(inv.localityId)
            ? 0
            : this.haversineKm(originLat, originLng, candLat, candLng);
        return {
          matchScore: scored.score,
          matchReasons: scored.reasons,
          partialReasons: scored.partialReasons,
          distanceKm,
          agentPreview: {
            userId: inv.agentUserId,
            fullName: prof?.displayName || inv.agent?.fullName || 'Verified Partner Agent',
            avatarUrl: prof?.avatarUrl ?? null,
            primaryCityName: prof?.primaryCity?.name ?? inv.city?.name ?? null,
            generalServiceLocation: inv.approxAreaLabel,
            experienceYears: prof?.experienceYears ?? 0,
            rankingScore: prof?.rankingScore ?? 0,
            averageRating: stats?.averageRating ?? null,
            verifiedCompletedDealsCount: stats?.verifiedCompletedDealsCount ?? 0,
            verificationStatus: prof?.verificationStatus ?? 'PENDING',
            specialisations: prof?.specialisations ?? [],
          },
          inventoryStage1: this.disclosure.projectInventoryByStage(
            inv,
            DisclosureStage.STAGE_1_DISCOVERY,
          ),
        };
      })
      .sort((a, b) => b.matchScore - a.matchScore);
  }

  async findOpportunitiesForInventory(userId: string, inventoryId: string) {
    await this.agents.assertApprovedActiveAgent(userId);
    const inv = await this.prisma.propertyInventory.findUnique({
      where: { id: inventoryId },
      include: {
        city: { select: { latitude: true, longitude: true } },
        locality: { select: { latitude: true, longitude: true } },
      },
    });
    if (!inv || inv.deletedAt) throw new NotFoundException('Property inventory not found');
    if (inv.agentUserId !== userId) {
      throw new ForbiddenException('You can only query matches for your own property inventory');
    }

    const existingMatches = await this.prisma.coreMatch.findMany({
      where: { inventoryId },
      select: { requirementId: true },
    });
    const excludedReqIds = existingMatches.map((m) => m.requirementId);

    const asking = Number(inv.askingPrice);
    const candidates = await this.prisma.coreRequirement.findMany({
      where: {
        deletedAt: null,
        ...(excludedReqIds.length > 0 ? { id: { notIn: excludedReqIds } } : {}),
        agentUserId: { not: userId },
        agent: {
          status: 'ACTIVE',
          deletedAt: null,
          coreAgentProfile: { approvalStatus: CoreAgentApprovalStatus.APPROVED },
        },
        status: CoreRequirementStatus.OPEN_FOR_MATCHING,
        category: inv.category,
        purpose: inv.purpose,
        cityId: inv.cityId,
        budgetMin: { lte: asking * 1.15 },
        budgetMax: { gte: asking * 0.85 },
      },
      include: {
        city: { select: { id: true, name: true, latitude: true, longitude: true } },
        preferredLocalities: {
          include: { locality: { select: { id: true, name: true, latitude: true, longitude: true } } },
        },
        agent: {
          select: {
            id: true,
            fullName: true,
            coreAgentProfile: {
              select: {
                displayName: true,
                avatarUrl: true,
                experienceYears: true,
                rankingScore: true,
                verificationStatus: true,
                specialisations: true,
                primaryCity: { select: { name: true } },
              },
            },
          },
        },
      },
      take: 25,
    });

    const statsMap = await this.agents.getAgentReputationStats(
      Array.from(new Set(candidates.map((c) => c.agentUserId))),
    );

    await Promise.all(
      candidates.slice(0, 10).map((req) =>
        this.disclosure.recordAuditEvent({
          actorUserId: userId,
          inventoryId: inv.id,
          requirementId: req.id,
          requestedStage: DisclosureStage.STAGE_1_DISCOVERY,
          effectiveStage: DisclosureStage.STAGE_1_DISCOVERY,
          eventType: DisclosureAuditEventType.STAGE1_PREVIEW_VIEWED,
          allowed: true,
          reason: 'OPPORTUNITY_STAGE1_DISCOVERY',
        }),
      ),
    );

    return candidates
      .map((req) => {
        const scored = this.scoreCandidate(inv, {
          propertyType: req.propertyType,
          budgetMin: req.budgetMin,
          budgetMax: req.budgetMax,
          preferredLocalityIds: req.preferredLocalities.map((l) => l.localityId),
          preferredFacing: req.preferredFacing,
          minBedrooms: req.minBedrooms,
          minAreaSqFt: req.minAreaSqFt,
          maxAreaSqFt: req.maxAreaSqFt,
        });
        const prof = req.agent?.coreAgentProfile;
        const stats = statsMap.get(req.agentUserId);
        const targetLoc = req.preferredLocalities[0]?.locality;
        const candLat = targetLoc?.latitude ?? req.city?.latitude ?? null;
        const candLng = targetLoc?.longitude ?? req.city?.longitude ?? null;
        const invLat = inv.locality?.latitude ?? inv.city?.latitude ?? null;
        const invLng = inv.locality?.longitude ?? inv.city?.longitude ?? null;
        const distanceKm =
          inv.localityId && req.preferredLocalities.some((l) => l.localityId === inv.localityId)
            ? 0
            : this.haversineKm(invLat, invLng, candLat, candLng);
        return {
          matchScore: scored.score,
          matchReasons: scored.reasons,
          partialReasons: scored.partialReasons,
          distanceKm,
          agentPreview: {
            userId: req.agentUserId,
            fullName: prof?.displayName || req.agent?.fullName || 'Verified Partner Agent',
            avatarUrl: prof?.avatarUrl ?? null,
            primaryCityName: prof?.primaryCity?.name ?? req.city?.name ?? null,
            generalServiceLocation: req.city?.name ?? 'Operating Market',
            experienceYears: prof?.experienceYears ?? 0,
            rankingScore: prof?.rankingScore ?? 0,
            averageRating: stats?.averageRating ?? null,
            verifiedCompletedDealsCount: stats?.verifiedCompletedDealsCount ?? 0,
            verificationStatus: prof?.verificationStatus ?? 'PENDING',
            specialisations: prof?.specialisations ?? [],
          },
          requirementStage1: this.disclosure.projectRequirementByStage(
            req,
            DisclosureStage.STAGE_1_DISCOVERY,
          ),
        };
      })
      .sort((a, b) => b.matchScore - a.matchScore);
  }

  async requestCollaboration(
    userId: string,
    dto: ReturnType<typeof requestCoreCollaborationSchema.parse>,
  ) {
    await this.agents.assertApprovedActiveAgent(userId);
    const [inv, req, expiryHours] = await Promise.all([
      this.prisma.propertyInventory.findUnique({ where: { id: dto.inventoryId } }),
      this.prisma.coreRequirement.findUnique({
        where: { id: dto.requirementId },
        include: { preferredLocalities: true },
      }),
      this.getMatchExpiryHours(),
    ]);

    if (!inv || inv.deletedAt || !inv.isAvailableForMatching) {
      throw new NotFoundException('Available sell inventory not found');
    }
    if (!req || req.deletedAt || req.status !== CoreRequirementStatus.OPEN_FOR_MATCHING) {
      throw new NotFoundException('Open buyer requirement not found');
    }
    if (inv.agentUserId !== userId && req.agentUserId !== userId) {
      throw new ForbiddenException('You must own either the inventory or requirement to request matching');
    }
    if (inv.agentUserId === req.agentUserId) {
      throw new BadRequestException({
        code: 'SELF_MATCH_NOT_ALLOWED',
        message: 'Cannot request collaboration against your own counterpart record',
      });
    }

    const scored = this.scoreCandidate(inv, {
      propertyType: req.propertyType,
      budgetMin: req.budgetMin,
      budgetMax: req.budgetMax,
      preferredLocalityIds: req.preferredLocalities.map((l) => l.localityId),
      preferredFacing: req.preferredFacing,
      minBedrooms: req.minBedrooms,
      minAreaSqFt: req.minAreaSqFt,
      maxAreaSqFt: req.maxAreaSqFt,
    });

    const requestedAt = new Date();
    const expiresAt = new Date(requestedAt.getTime() + expiryHours * 3600_000);

    const match = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.coreMatch.findUnique({
        where: {
          inventoryId_requirementId: {
            inventoryId: inv.id,
            requirementId: req.id,
          },
        },
      });
      if (existing) {
        throw new ConflictException({
          code: 'ONE_TIME_RECOMMENDATION_EXISTS',
          message: `This opportunity pair is already tracked under one-time recommendation lifecycle (${existing.status}).`,
        });
      }

      return tx.coreMatch.create({
        data: {
          inventoryId: inv.id,
          requirementId: req.id,
          inventoryAgentUserId: inv.agentUserId,
          requirementAgentUserId: req.agentUserId,
          matchScore: scored.score,
          matchReasonsJson: scored.reasons as Prisma.InputJsonValue,
          status: CoreMatchStatus.REQUESTED,
          currentDisclosureStage: DisclosureStage.STAGE_1_DISCOVERY,
          requestedByUserId: userId,
          requestedAt,
          expiresAt,
        },
      });
    });

    const targetAgentUserId = userId === inv.agentUserId ? req.agentUserId : inv.agentUserId;
    await this.notifications.notifyUser({
      userId: targetAgentUserId,
      title: 'New Agent Collaboration Match Request',
      body: `A verified partner agent requested collaboration matching (${inv.approxAreaLabel}). Respond within ${expiryHours} hours.`,
      category: 'CORE_MATCH_REQUEST',
      actionUrl: '/matches?tab=collaborations',
    });

    try {
      this.realtime.emitToUser(targetAgentUserId, 'core:match:updated', {
        matchId: match.id,
        status: match.status,
      });
    } catch {
      // Best-effort realtime notification
    }

    return match;
  }

  private async createAutoMatchPair(
    inv: {
      id: string;
      agentUserId: string;
      title: string;
      approxAreaLabel: string;
      propertyType: string;
      purpose: string;
      agent: { id: string; fullName: string; email: string | null };
    },
    req: {
      id: string;
      agentUserId: string;
      title: string;
      propertyType: string;
      purpose: string;
      agent: { id: string; fullName: string; email: string | null };
    },
    scored: { score: number; reasons: string[]; partialReasons: string[] },
    triggeredByUserId: string,
  ) {
    const now = new Date();
    const expiryHours = await this.getMatchExpiryHours();
    const expiresAt = new Date(now.getTime() + expiryHours * 3600 * 1000);

    const created = await this.prisma.$transaction(async (tx) => {
      const match = await tx.coreMatch.create({
        data: {
          inventoryId: inv.id,
          requirementId: req.id,
          inventoryAgentUserId: inv.agentUserId,
          requirementAgentUserId: req.agentUserId,
          matchScore: scored.score,
          matchReasonsJson: [...scored.reasons, ...scored.partialReasons] as Prisma.InputJsonValue,
          status: CoreMatchStatus.STAGE2_ACCEPTED,
          currentDisclosureStage: DisclosureStage.STAGE_2_MATCHED,
          requestedByUserId: triggeredByUserId,
          requestedAt: now,
          acceptedAt: now,
          expiresAt,
        },
      });

      const collaboration = await tx.coreCollaboration.create({
        data: {
          matchId: match.id,
          inventoryAgentUserId: inv.agentUserId,
          requirementAgentUserId: req.agentUserId,
          status: CoreCollaborationStatus.ACTIVE,
          currentDisclosureStage: DisclosureStage.STAGE_2_MATCHED,
          stage3LockedReason: 'AGENT_COMMUNICATION_ONLY',
        },
      });

      const conversation = await tx.coreConversation.create({
        data: {
          collaborationId: collaboration.id,
          participantOneUserId: inv.agentUserId,
          participantTwoUserId: req.agentUserId,
          lastMessageAt: now,
        },
      });

      const introBody = `[System Auto-Match · ${scored.score}% Compatibility] Our internal matching engine paired a Seller Mandate (${inv.approxAreaLabel}, ${inv.propertyType}) with a Buyer Requirement (${req.propertyType}). Please discuss deal fit directly here. If it does not work, click "Not a Fit — Find Next Match" to get paired with another agent.`;

      const message = await tx.coreMessage.create({
        data: {
          conversationId: conversation.id,
          senderUserId: triggeredByUserId,
          body: introBody,
        },
      });

      return { match, collaboration, conversation, message };
    });

    const msgUrl = `/messages?conversationId=${created.conversation.id}`;
    const emailSubject = `Agent On Deal: New Internal Match Found (${scored.score}% Compatibility)`;

    await Promise.all([
      this.notifications.notifyUser({
        userId: inv.agentUserId,
        title: `New Buyer Match Found (${scored.score}%)`,
        body: `System matched your mandate in ${inv.approxAreaLabel} with ${req.agent.fullName}'s buyer requirement. Open Messages to discuss.`,
        category: 'CORE_AUTO_MATCH',
        actionUrl: msgUrl,
      }),
      this.notifications.notifyUser({
        userId: req.agentUserId,
        title: `New Property Match Found (${scored.score}%)`,
        body: `System matched your buyer requirement with ${inv.agent.fullName}'s mandate in ${inv.approxAreaLabel}. Open Messages to discuss.`,
        category: 'CORE_AUTO_MATCH',
        actionUrl: msgUrl,
      }),
      this.notifications.sendMatchEmail({
        userId: inv.agentUserId,
        toEmail: inv.agent.email,
        subject: emailSubject,
        text: `Hi ${inv.agent.fullName},\n\nOur internal matching engine found a ${scored.score}% compatible buyer requirement from ${req.agent.fullName} for your mandate in ${inv.approxAreaLabel}.\n\nLog in to Agent On Deal and open Messages to communicate directly. If this deal is not a fit, click "Not a Fit — Find Next Match" to be paired with the next matching agent.`,
      }),
      this.notifications.sendMatchEmail({
        userId: req.agentUserId,
        toEmail: req.agent.email,
        subject: emailSubject,
        text: `Hi ${req.agent.fullName},\n\nOur internal matching engine found a ${scored.score}% compatible property mandate in ${inv.approxAreaLabel} from ${inv.agent.fullName} for your buyer requirement.\n\nLog in to Agent On Deal and open Messages to communicate directly. If this deal is not a fit, click "Not a Fit — Find Next Match" to be paired with the next matching agent.`,
      }),
    ]);

    try {
      for (const uid of [inv.agentUserId, req.agentUserId]) {
        this.realtime.emitToUser(uid, 'core:match:updated', {
          matchId: created.match.id,
          status: created.match.status,
        });
        this.realtime.emitToUser(uid, 'core:message:created', {
          conversationId: created.conversation.id,
          id: created.message.id,
          senderUserId: created.message.senderUserId,
          body: created.message.body,
          createdAt: created.message.createdAt,
        });
      }
    } catch {
      // Best-effort realtime notification
    }

    return created;
  }

  async autoMatchForInventory(inventoryId: string) {
    const inv = await this.prisma.propertyInventory.findFirst({
      where: {
        id: inventoryId,
        deletedAt: null,
        status: CoreInventoryStatus.OPEN_FOR_MATCHING,
        isAvailableForMatching: true,
      },
      include: {
        agent: { select: { id: true, fullName: true, email: true } },
      },
    });
    if (!inv) return null;

    const existingActive = await this.prisma.coreMatch.findFirst({
      where: {
        inventoryId: inv.id,
        status: { in: [CoreMatchStatus.REQUESTED, CoreMatchStatus.STAGE2_ACCEPTED] },
      },
      select: { id: true },
    });
    if (existingActive) return null;

    const existingPairs = await this.prisma.coreMatch.findMany({
      where: { inventoryId: inv.id },
      select: { requirementId: true },
    });
    const excludedReqIds = new Set(existingPairs.map((p) => p.requirementId));

    const candidates = await this.prisma.coreRequirement.findMany({
      where: {
        agentUserId: { not: inv.agentUserId },
        cityId: inv.cityId,
        category: inv.category,
        purpose: inv.purpose,
        status: CoreRequirementStatus.OPEN_FOR_MATCHING,
        deletedAt: null,
        agent: {
          status: 'ACTIVE',
          deletedAt: null,
          coreAgentProfile: {
            approvalStatus: CoreAgentApprovalStatus.APPROVED,
          },
        },
      },
      include: {
        agent: { select: { id: true, fullName: true, email: true } },
        preferredLocalities: { select: { localityId: true } },
      },
      take: 50,
    });

    const eligible = candidates
      .filter((req) => !excludedReqIds.has(req.id))
      .map((req) => ({
        req,
        scored: this.scoreCandidate(inv, {
          propertyType: req.propertyType,
          budgetMin: req.budgetMin,
          budgetMax: req.budgetMax,
          preferredLocalityIds: req.preferredLocalities.map((pl) => pl.localityId),
          preferredFacing: req.preferredFacing,
          minBedrooms: req.minBedrooms,
          minAreaSqFt: req.minAreaSqFt,
          maxAreaSqFt: req.maxAreaSqFt,
        }),
      }))
      .filter((entry) => entry.scored.score >= 45)
      .sort((a, b) => b.scored.score - a.scored.score);

    for (const best of eligible) {
      const reqActive = await this.prisma.coreMatch.findFirst({
        where: {
          requirementId: best.req.id,
          status: { in: [CoreMatchStatus.REQUESTED, CoreMatchStatus.STAGE2_ACCEPTED] },
        },
        select: { id: true },
      });
      if (reqActive) continue;
      return this.createAutoMatchPair(inv, best.req, best.scored, inv.agentUserId);
    }

    return null;
  }

  async autoMatchForRequirement(requirementId: string) {
    const req = await this.prisma.coreRequirement.findFirst({
      where: {
        id: requirementId,
        deletedAt: null,
        status: CoreRequirementStatus.OPEN_FOR_MATCHING,
      },
      include: {
        agent: { select: { id: true, fullName: true, email: true } },
        preferredLocalities: { select: { localityId: true } },
      },
    });
    if (!req) return null;

    const existingActive = await this.prisma.coreMatch.findFirst({
      where: {
        requirementId: req.id,
        status: { in: [CoreMatchStatus.REQUESTED, CoreMatchStatus.STAGE2_ACCEPTED] },
      },
      select: { id: true },
    });
    if (existingActive) return null;

    const existingPairs = await this.prisma.coreMatch.findMany({
      where: { requirementId: req.id },
      select: { inventoryId: true },
    });
    const excludedInvIds = new Set(existingPairs.map((p) => p.inventoryId));

    const candidates = await this.prisma.propertyInventory.findMany({
      where: {
        agentUserId: { not: req.agentUserId },
        cityId: req.cityId,
        category: req.category,
        purpose: req.purpose,
        status: CoreInventoryStatus.OPEN_FOR_MATCHING,
        isAvailableForMatching: true,
        deletedAt: null,
        agent: {
          status: 'ACTIVE',
          deletedAt: null,
          coreAgentProfile: {
            approvalStatus: CoreAgentApprovalStatus.APPROVED,
          },
        },
      },
      include: {
        agent: { select: { id: true, fullName: true, email: true } },
      },
      take: 50,
    });

    const preferredLocalityIds = req.preferredLocalities.map((pl) => pl.localityId);
    const eligible = candidates
      .filter((inv) => !excludedInvIds.has(inv.id))
      .map((inv) => ({
        inv,
        scored: this.scoreCandidate(inv, {
          propertyType: req.propertyType,
          budgetMin: req.budgetMin,
          budgetMax: req.budgetMax,
          preferredLocalityIds,
          preferredFacing: req.preferredFacing,
          minBedrooms: req.minBedrooms,
          minAreaSqFt: req.minAreaSqFt,
          maxAreaSqFt: req.maxAreaSqFt,
        }),
      }))
      .filter((entry) => entry.scored.score >= 45)
      .sort((a, b) => b.scored.score - a.scored.score);

    for (const best of eligible) {
      const invActive = await this.prisma.coreMatch.findFirst({
        where: {
          inventoryId: best.inv.id,
          status: { in: [CoreMatchStatus.REQUESTED, CoreMatchStatus.STAGE2_ACCEPTED] },
        },
        select: { id: true },
      });
      if (invActive) continue;
      return this.createAutoMatchPair(best.inv, req, best.scored, req.agentUserId);
    }

    return null;
  }
}

@ApiTags('core-matching')
@ApiBearerAuth()
@Controller('core/matching')
export class CoreMatchingController {
  constructor(private readonly matching: CoreMatchingService) { }

  @Get('opportunities/for-requirement/:requirementId')
  forRequirement(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('requirementId', ParseUUIDPipe) requirementId: string,
  ) {
    return this.matching.findOpportunitiesForRequirement(user.userId, requirementId);
  }

  @Get('opportunities/for-inventory/:inventoryId')
  forInventory(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('inventoryId', ParseUUIDPipe) inventoryId: string,
  ) {
    return this.matching.findOpportunitiesForInventory(user.userId, inventoryId);
  }

  @Post('request')
  requestCollaboration(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(requestCoreCollaborationSchema))
    dto: ReturnType<typeof requestCoreCollaborationSchema.parse>,
  ) {
    return this.matching.requestCollaboration(user.userId, dto);
  }
}

@Module({
  imports: [AgentsModule, DisclosureModule],
  controllers: [CoreMatchingController],
  providers: [CoreMatchingService],
  exports: [CoreMatchingService],
})
export class CoreMatchingModule { }
