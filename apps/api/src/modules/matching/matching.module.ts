import * as crypto from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  OnModuleDestroy,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  AgentMatchStatus,
  B2BMatchingAvailability,
  DealStage,
  Prisma,
  VerificationStatus,
} from '@prisma/client';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { PERMISSIONS, SystemRole } from '@aod/types';
import { respondMatchSchema, updateMatchingConfigSchema } from '@aod/validation';
import {
  evaluateMatchCompatibility,
  runAgentMatchingSweep,
  type MatchEvaluationInput,
  type MatchEvaluationOutput,
} from '@aod/config/agent-matching';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.module';
import {
  AuthenticatedRequestUser,
  CurrentUser,
  RequirePermissions,
  RequirePlatformRoles,
} from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AgentOnboardingModule } from '../agent-onboarding/agent-onboarding.module';
import { RealtimeGateway } from '../realtime/realtime.module';

export { evaluateMatchCompatibility, type MatchEvaluationInput, type MatchEvaluationOutput };

@Injectable()
export class MatchingService implements OnModuleDestroy {
  private readonly logger = new Logger(MatchingService.name);
  private matchingQueue: Queue | null = null;
  private redisConn: IORedis | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeGateway,
  ) {
    if (process.env.REDIS_URL && process.env.SKIP_REDIS_CONNECT !== 'true' && !process.env.JEST_WORKER_ID) {
      try {
        this.redisConn = new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: true });
        this.matchingQueue = new Queue('agent-matching', { connection: this.redisConn });
      } catch {
        this.logger.warn('BullMQ agent-matching queue unavailable; synchronous execution remains active.');
      }
    }
  }

  async onModuleDestroy() {
    await this.matchingQueue?.close().catch(() => undefined);
    await this.redisConn?.quit().catch(() => undefined);
  }

  async getOrCreateConfig() {
    let cfg = await this.prisma.matchingPlatformConfig.findUnique({ where: { configKey: 'DEFAULT' } });
    if (!cfg) {
      cfg = await this.prisma.matchingPlatformConfig.create({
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
      isAdvisorySuggestionOnly: true,
      neverOverridesAgreedTerms: true,
    };
  }

  async updateConfig(adminId: string, dto: ReturnType<typeof updateMatchingConfigSchema.parse>) {
    const updated = await this.prisma.matchingPlatformConfig.upsert({
      where: { configKey: 'DEFAULT' },
      update: {
        priceTolerancePct: dto.priceTolerancePct,
        areaTolerancePct: dto.areaTolerancePct,
        minCompatibilityScore: dto.minCompatibilityScore,
        suggestedPropertyAgentPct: dto.suggestedPropertyAgentPct ?? null,
        suggestedRequirementAgentPct: dto.suggestedRequirementAgentPct ?? null,
        suggestedPlatformFeePct: dto.suggestedPlatformFeePct ?? null,
        splitGuidanceNotes: dto.splitGuidanceNotes ?? null,
        updatedByUserId: adminId,
      },
      create: {
        configKey: 'DEFAULT',
        priceTolerancePct: dto.priceTolerancePct,
        areaTolerancePct: dto.areaTolerancePct,
        minCompatibilityScore: dto.minCompatibilityScore,
        suggestedPropertyAgentPct: dto.suggestedPropertyAgentPct ?? null,
        suggestedRequirementAgentPct: dto.suggestedRequirementAgentPct ?? null,
        suggestedPlatformFeePct: dto.suggestedPlatformFeePct ?? null,
        splitGuidanceNotes: dto.splitGuidanceNotes ?? null,
        updatedByUserId: adminId,
      },
    });
    await this.audit.log({
      actorUserId: adminId,
      action: 'MATCHING_CONFIG_UPDATED',
      resourceType: 'MATCHING_CONFIG',
      resourceId: updated.id,
      metadata: dto,
    });
    return this.getOrCreateConfig();
  }

  async enqueueAsyncMatchingRefresh(triggeredByUserId: string) {
    if (this.matchingQueue) {
      await this.matchingQueue
        .add('recompute-matches', { triggeredByUserId }, { attempts: 3, backoff: { type: 'exponential', delay: 2000 } })
        .catch(() => undefined);
    }
  }

  async runMatchingCycle(actorUserId: string) {
    const result = await runAgentMatchingSweep(this.prisma, {
      onMatchCreated: (match) => {
        this.realtime.emitToUser(match.propertyAgentUserId, 'match.created', match);
        this.realtime.emitToUser(match.requirementAgentUserId, 'match.created', match);
      },
    });
    await this.audit.log({
      actorUserId,
      action: 'MATCHING_CYCLE_EXECUTED',
      resourceType: 'AGENT_MATCH',
      metadata: result,
    });
    return result;
  }

  /**
   * Returns matches strictly to authorized participant agents while MASKING raw seller/buyer
   * direct contact PII from the counterparty agent!
   */
  async listMyMatches(userId: string) {
    const matches = await this.prisma.agentMatch.findMany({
      where: {
        OR: [{ propertyAgentUserId: userId }, { requirementAgentUserId: userId }],
      },
      include: {
        propertyEnquiry: {
          include: {
            listing: { include: { property: { include: { city: true, locality: true } } } },
          },
        },
        buyerRequirement: { include: { city: true } },
        propertyAgent: {
          select: {
            id: true,
            fullName: true,
            agentOnboardingProfile: {
              select: { rankingTier: true, rankingScore: true, track: true, reraVerificationStatus: true, legalEligible: true },
            },
          },
        },
        requirementAgent: {
          select: {
            id: true,
            fullName: true,
            agentOnboardingProfile: {
              select: { rankingTier: true, rankingScore: true, track: true, reraVerificationStatus: true, legalEligible: true },
            },
          },
        },
        deal: { select: { id: true, dealCode: true, stage: true } },
      },
      orderBy: [{ compatibilityScore: 'desc' }, { updatedAt: 'desc' }],
    });

    return matches.map((m) => {
      const isPropertyAgent = m.propertyAgentUserId === userId;
      const isRequirementAgent = m.requirementAgentUserId === userId;
      return {
        id: m.id,
        status: m.status,
        compatibilityScore: m.compatibilityScore,
        priceVariancePct: Number(m.priceVariancePct),
        toleranceAppliedPct: Number(m.toleranceAppliedPct),
        matchingReasons: (Array.isArray(m.matchingReasonsJson) ? m.matchingReasonsJson : []) as string[],
        differences: (Array.isArray(m.differencesJson) ? m.differencesJson : []) as string[],
        requestedByUserId: m.requestedByUserId,
        rejectionReason: m.rejectionReason,
        viewerRole: isPropertyAgent ? 'PROPERTY_AGENT' : 'REQUIREMENT_AGENT',
        propertySummary: {
          enquiryId: m.propertyEnquiry.id,
          referenceCode: m.propertyEnquiry.listing.referenceCode,
          title: m.propertyEnquiry.listing.title,
          purpose: m.propertyEnquiry.listing.purpose,
          propertyType: m.propertyEnquiry.listing.property.propertyType,
          price: Number(m.propertyEnquiry.listing.price),
          currency: m.propertyEnquiry.listing.currency,
          cityName: m.propertyEnquiry.listing.property.city.name,
          localityName: m.propertyEnquiry.listing.property.locality.name,
          builtUpAreaSqFt: m.propertyEnquiry.listing.property.builtUpAreaSqFt
            ? Number(m.propertyEnquiry.listing.property.builtUpAreaSqFt)
            : null,
          bedrooms: m.propertyEnquiry.listing.property.bedrooms,
          verificationStatus: m.propertyEnquiry.verificationStatus,
          availability: m.propertyEnquiry.matchingAvailability,
          // Strictly masked from counterparty agent!
          sellerPartyPrivate: isPropertyAgent
            ? { sellerName: m.propertyEnquiry.sellerName, sellerPhone: m.propertyEnquiry.sellerPhone }
            : null,
        },
        requirementSummary: {
          requirementId: m.buyerRequirement.id,
          referenceCode: m.buyerRequirement.referenceCode,
          purpose: m.buyerRequirement.purpose,
          preferredPropertyTypes: m.buyerRequirement.preferredPropertyTypes,
          budgetMin: Number(m.buyerRequirement.budgetMin),
          budgetMax: Number(m.buyerRequirement.budgetMax),
          currency: m.buyerRequirement.currency,
          cityName: m.buyerRequirement.city.name,
          requirementsSummary: m.buyerRequirement.requirementsSummary,
          urgencyLevel: m.buyerRequirement.urgencyLevel,
          verificationStatus: m.buyerRequirement.verificationStatus,
          availability: m.buyerRequirement.availabilityStatus,
          // Strictly masked from counterparty agent!
          buyerPartyPrivate: isRequirementAgent
            ? { buyerName: m.buyerRequirement.buyerName, buyerPhone: m.buyerRequirement.buyerPhone }
            : null,
        },
        propertyAgent: m.propertyAgent,
        requirementAgent: m.requirementAgent,
        deal: m.deal,
      };
    });
  }

  async respondToMatch(
    userId: string,
    matchId: string,
    dto: ReturnType<typeof respondMatchSchema.parse>,
  ) {
    const match = await this.prisma.agentMatch.findUnique({
      where: { id: matchId },
      include: { propertyEnquiry: true, buyerRequirement: true, deal: true },
    });
    if (!match) throw new NotFoundException('Agent match not found');
    const isPropertyAgent = match.propertyAgentUserId === userId;
    const isRequirementAgent = match.requirementAgentUserId === userId;
    if (!isPropertyAgent && !isRequirementAgent) {
      throw new ForbiddenException('You are not an authorized participant in this match');
    }

    const counterpartyId = isPropertyAgent ? match.requirementAgentUserId : match.propertyAgentUserId;

    if (dto.action === 'REJECT') {
      if (!dto.rejectionReason?.trim()) {
        throw new BadRequestException('Please provide a reason when rejecting collaboration');
      }
      const updated = await this.prisma.agentMatch.update({
        where: { id: matchId },
        data: {
          status: AgentMatchStatus.REJECTED,
          respondedByUserId: userId,
          respondedAt: new Date(),
          rejectionReason: dto.rejectionReason.trim(),
        },
      });
      await this.prisma.notification.create({
        data: {
          userId: counterpartyId,
          title: 'Match Collaboration Declined',
          body: `Counterparty agent declined match (${dto.rejectionReason.trim()}).`,
          category: 'MATCHING',
          actionUrl: '/matches',
        },
      });
      return { match: updated };
    }

    if (dto.action === 'REQUEST_COLLABORATION') {
      if (match.status !== AgentMatchStatus.SUGGESTED) {
        throw new BadRequestException('Collaboration can only be requested from SUGGESTED status');
      }
      const updated = await this.prisma.agentMatch.update({
        where: { id: matchId },
        data: {
          status: AgentMatchStatus.COLLABORATION_REQUESTED,
          requestedByUserId: userId,
          requestedAt: new Date(),
        },
      });
      await this.prisma.notification.create({
        data: {
          userId: counterpartyId,
          title: 'Collaboration Request Received',
          body: 'Another verified agent requested collaboration on your matched property/requirement.',
          category: 'COLLABORATION',
          actionUrl: '/matches',
        },
      });
      this.realtime.emitToUser(counterpartyId, 'collaboration.requested', updated);
      return { match: updated };
    }

    // ACCEPT -> counterparty accepts collaboration & creates Deal Room atomically!
    if (
      match.status === AgentMatchStatus.COLLABORATION_REQUESTED &&
      match.requestedByUserId === userId
    ) {
      throw new BadRequestException('Counterparty agent must accept your collaboration request');
    }
    if (!['SUGGESTED', 'COLLABORATION_REQUESTED'].includes(match.status)) {
      throw new BadRequestException(`Cannot accept match from status ${match.status}`);
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const updatedMatch = await tx.agentMatch.update({
        where: { id: matchId },
        data: {
          status: AgentMatchStatus.ACCEPTED,
          respondedByUserId: userId,
          respondedAt: new Date(),
        },
      });

      const conversation = await tx.conversation.create({
        data: {
          participantIds: [match.propertyAgentUserId, match.requirementAgentUserId],
          subject: `AOD Deal Room Collaboration`,
        },
      });

      const dealCode = `DEAL-${crypto.randomBytes(3).toString('hex').toUpperCase()}-${Date.now().toString().slice(-4)}`;
      const mentorUserId = match.propertyEnquiry.mentorUserId || match.buyerRequirement.mentorUserId || null;

      const deal = await tx.dealCollaboration.create({
        data: {
          dealCode,
          matchId: match.id,
          propertyEnquiryId: match.propertyEnquiryId,
          buyerRequirementId: match.buyerRequirementId,
          propertyAgentUserId: match.propertyAgentUserId,
          requirementAgentUserId: match.requirementAgentUserId,
          mentorUserId,
          conversationId: conversation.id,
          stage: DealStage.COLLABORATION_ACTIVE,
          activities: {
            create: {
              actorUserId: userId,
              entryType: 'STAGE_NOTE',
              title: 'Collaboration Accepted — Deal Room Opened',
              details: 'Both agents are connected inside the authorized AOD Deal Room.',
            },
          },
        },
      });

      await tx.agentPropertyEnquiry.update({
        where: { id: match.propertyEnquiryId },
        data: { matchingAvailability: B2BMatchingAvailability.IN_ACTIVE_DEAL },
      });
      await tx.buyerRequirement.update({
        where: { id: match.buyerRequirementId },
        data: { availabilityStatus: B2BMatchingAvailability.IN_ACTIVE_DEAL },
      });

      return { match: updatedMatch, deal };
    });

    await this.prisma.notification.create({
      data: {
        userId: counterpartyId,
        title: `Deal Room Active: ${result.deal.dealCode}`,
        body: 'Collaboration accepted! Enter Deal Room to negotiate terms and commission split.',
        category: 'DEALS',
        actionUrl: `/deals/${result.deal.id}`,
      },
    });
    this.realtime.emitToUser(counterpartyId, 'collaboration.accepted', result.deal);
    await this.audit.log({
      actorUserId: userId,
      action: 'MATCH_COLLABORATION_ACCEPTED',
      resourceType: 'DEAL_COLLABORATION',
      resourceId: result.deal.id,
      metadata: { matchId },
    });
    return result;
  }

  async adminListMatchesOverview() {
    const [config, matches] = await Promise.all([
      this.getOrCreateConfig(),
      this.prisma.agentMatch.findMany({
        include: {
          propertyEnquiry: { include: { listing: { select: { referenceCode: true, title: true, price: true } } } },
          buyerRequirement: { select: { referenceCode: true, budgetMin: true, budgetMax: true } },
          propertyAgent: { select: { id: true, fullName: true } },
          requirementAgent: { select: { id: true, fullName: true } },
          deal: { select: { id: true, dealCode: true, stage: true } },
        },
        orderBy: { updatedAt: 'desc' },
        take: 100,
      }),
    ]);
    return { config, matches };
  }
}

@ApiTags('Agent-to-Agent Configurable Matching Engine')
@ApiBearerAuth()
@Controller('matching')
export class MatchingController {
  constructor(private readonly service: MatchingService) {}

  @Get('config')
  getConfig() {
    return this.service.getOrCreateConfig();
  }

  @Post('run')
  runMatching(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.service.runMatchingCycle(user.userId);
  }

  @Get('mine')
  listMyMatches(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.service.listMyMatches(user.userId);
  }

  @Post(':matchId/respond')
  respond(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('matchId', new ParseUUIDPipe()) matchId: string,
    @Body(new ZodValidationPipe(respondMatchSchema)) dto: ReturnType<typeof respondMatchSchema.parse>,
  ) {
    return this.service.respondToMatch(user.userId, matchId, dto);
  }

  // Super Admin Matching Controls
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.MODERATION_STAFF, SystemRole.SUPPORT_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_AUDIT_VIEW)
  @Get('admin/overview')
  adminOverview() {
    return this.service.adminListMatchesOverview();
  }

  @RequirePlatformRoles(SystemRole.SUPER_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE)
  @Patch('admin/config')
  updateConfig(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(updateMatchingConfigSchema))
    dto: ReturnType<typeof updateMatchingConfigSchema.parse>,
  ) {
    return this.service.updateConfig(user.userId, dto);
  }
}

@Module({
  imports: [AgentOnboardingModule],
  controllers: [MatchingController],
  providers: [MatchingService],
  exports: [MatchingService],
})
export class MatchingModule {}
