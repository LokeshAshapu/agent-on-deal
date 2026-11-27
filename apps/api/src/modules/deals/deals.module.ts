import * as crypto from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Module,
  NotFoundException,
  Optional,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  AgentComplaintStatus,
  AgentMatchStatus,
  B2BMatchingAvailability,
  CommissionAgreementStatus,
  DealPaymentVerificationStatus,
  DealSettlementStatus,
  DealStage,
  Prisma,
} from '@prisma/client';
import { getOrCreateMatchingConfig } from '@aod/config/agent-matching';
import { PERMISSIONS, SystemRole } from '@aod/types';
import {
  assignReplacementAgentSchema,
  completeRegistrationSchema,
  createAgentComplaintSchema,
  delayRegistrationSchema,
  failDealSchema,
  lockAgreedTermsSchema,
  postDealActivitySchema,
  postDealMessageSchema,
  presignDealProofSchema,
  proposeCommissionSplitSchema,
  resolveAgentComplaintSchema,
  respondCommissionSplitSchema,
  reviewDealPaymentSchema,
  scheduleRegistrationSchema,
  submitAdvancePaymentSchema,
  uploadCommissionBankProofSchema,
  verifyCommissionSettlementSchema,
} from '@aod/validation';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.module';
import {
  AuthenticatedRequestUser,
  CurrentUser,
  RequirePermissions,
  RequirePlatformRoles,
} from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AgentOnboardingModule, AgentOnboardingService } from '../agent-onboarding/agent-onboarding.module';
import { IntegrationsModule, IntegrationsService } from '../integrations/integrations.module';
import { MatchingModule, MatchingService } from '../matching/matching.module';
import { RealtimeGateway } from '../realtime/realtime.module';

const DEAL_ADMIN_ROLES: SystemRole[] = [
  SystemRole.SUPER_ADMIN,
  SystemRole.SUPPORT_ADMIN,
  SystemRole.MODERATION_STAFF,
];

function computeSplitPayouts(input: {
  sellerCommissionAmount: number;
  buyerCommissionAmount: number;
  propertyAgentSharePct: number;
  requirementAgentSharePct: number;
  platformFeePct: number;
}) {
  const totalPool = Number((input.sellerCommissionAmount + input.buyerCommissionAmount).toFixed(2));
  const computedPropertyAgentPayout = Number(((totalPool * input.propertyAgentSharePct) / 100).toFixed(2));
  const computedRequirementAgentPayout = Number(((totalPool * input.requirementAgentSharePct) / 100).toFixed(2));
  const computedPlatformFee = Number((totalPool - computedPropertyAgentPayout - computedRequirementAgentPayout).toFixed(2));
  return {
    totalPool,
    computedPropertyAgentPayout,
    computedRequirementAgentPayout,
    computedPlatformFee,
  };
}

export { computeSplitPayouts };

@Injectable()
export class DealsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly integrations: IntegrationsService,
    private readonly realtime: RealtimeGateway,
    private readonly onboarding: AgentOnboardingService,
    @Optional() private readonly matching?: MatchingService,
  ) {}

  private isPlatformDealAdmin(user: AuthenticatedRequestUser): boolean {
    return user.roles.some((r) => DEAL_ADMIN_ROLES.includes(r as SystemRole));
  }

  private assertSafeDealObjectKey(dealId: string, objectKey: string): string {
    const clean = objectKey.replace(/\\/g, '/').replace(/^\/+/, '').trim();
    if (!clean || clean.includes('..')) {
      throw new BadRequestException({ code: 'INVALID_OBJECT_KEY', message: 'Invalid private proof objectKey' });
    }
    if (!clean.startsWith(`deals/${dealId}/`)) {
      throw new ForbiddenException({
        code: 'INVALID_DEAL_DOCUMENT_SCOPE',
        message: `Proof document key must stay strictly under deals/${dealId}/`,
      });
    }
    return clean;
  }

  private async loadAndAuthorizeDeal(user: AuthenticatedRequestUser, dealId: string) {
    const deal = await this.prisma.dealCollaboration.findUnique({
      where: { id: dealId },
      include: {
        match: true,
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
            agentOnboardingProfile: { select: { track: true, rankingTier: true, rankingScore: true, reraVerificationStatus: true, legalEligible: true } },
          },
        },
        requirementAgent: {
          select: {
            id: true,
            fullName: true,
            agentOnboardingProfile: { select: { track: true, rankingTier: true, rankingScore: true, reraVerificationStatus: true, legalEligible: true } },
          },
        },
        mentor: { select: { id: true, fullName: true } },
        conversation: {
          include: {
            messages: {
              include: { sender: { select: { id: true, fullName: true } } },
              orderBy: { createdAt: 'asc' },
              take: 200,
            },
          },
        },
        activities: { orderBy: { createdAt: 'desc' }, take: 100 },
        advancePayments: { orderBy: { createdAt: 'desc' } },
        registration: true,
        commissionSplit: true,
        settlement: true,
        failures: { orderBy: { createdAt: 'desc' } },
        complaints: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!deal) throw new NotFoundException('Deal Room not found');

    const isPropertyAgent = deal.propertyAgentUserId === user.userId;
    const isRequirementAgent = deal.requirementAgentUserId === user.userId;
    const isMentor = deal.mentorUserId === user.userId;
    const isAdmin = this.isPlatformDealAdmin(user);

    if (!isPropertyAgent && !isRequirementAgent && !isMentor && !isAdmin) {
      throw new ForbiddenException({
        code: 'DEAL_ACCESS_DENIED',
        message: 'You are not an authorized collaborator on this Deal Room',
      });
    }

    return { deal, isPropertyAgent, isRequirementAgent, isMentor, isAdmin };
  }

  private maskDealPayload(
    deal: Awaited<ReturnType<DealsService['loadAndAuthorizeDeal']>>['deal'],
    flags: { isPropertyAgent: boolean; isRequirementAgent: boolean; isMentor: boolean; isAdmin: boolean },
    advisoryConfig?: Awaited<ReturnType<typeof getOrCreateMatchingConfig>>,
  ) {
    const canSeeSeller = flags.isPropertyAgent || flags.isAdmin;
    const canSeeBuyer = flags.isRequirementAgent || flags.isAdmin;
    const viewerRole = flags.isAdmin
      ? 'ADMIN'
      : flags.isPropertyAgent
        ? 'PROPERTY_AGENT'
        : flags.isRequirementAgent
          ? 'REQUIREMENT_AGENT'
          : 'MENTOR';

    return {
      id: deal.id,
      dealCode: deal.dealCode,
      matchId: deal.matchId,
      stage: deal.stage,
      agreedPrice: deal.agreedPrice ? Number(deal.agreedPrice) : null,
      currency: deal.currency,
      agreedTermsSummary: deal.agreedTermsSummary,
      assistedCreditGranted: deal.assistedCreditGranted,
      closedAt: deal.closedAt,
      createdAt: deal.createdAt,
      updatedAt: deal.updatedAt,
      viewerRole,
      propertyAgent: deal.propertyAgent,
      requirementAgent: deal.requirementAgent,
      mentor: deal.mentor,
      propertySummary: {
        enquiryId: deal.propertyEnquiry.id,
        referenceCode: deal.propertyEnquiry.listing.referenceCode,
        title: deal.propertyEnquiry.listing.title,
        purpose: deal.propertyEnquiry.listing.purpose,
        propertyType: deal.propertyEnquiry.listing.property.propertyType,
        listingPrice: Number(deal.propertyEnquiry.listing.price),
        cityName: deal.propertyEnquiry.listing.property.city.name,
        localityName: deal.propertyEnquiry.listing.property.locality.name,
        sellerPartyPrivate: canSeeSeller
          ? {
              sellerName: deal.propertyEnquiry.sellerName,
              sellerPhone: deal.propertyEnquiry.sellerPhone,
            }
          : null,
      },
      requirementSummary: {
        requirementId: deal.buyerRequirement.id,
        referenceCode: deal.buyerRequirement.referenceCode,
        purpose: deal.buyerRequirement.purpose,
        budgetMin: Number(deal.buyerRequirement.budgetMin),
        budgetMax: Number(deal.buyerRequirement.budgetMax),
        cityName: deal.buyerRequirement.city.name,
        requirementsSummary: deal.buyerRequirement.requirementsSummary,
        buyerPartyPrivate: canSeeBuyer
          ? {
              buyerName: deal.buyerRequirement.buyerName,
              buyerPhone: deal.buyerRequirement.buyerPhone,
            }
          : null,
      },
      messages: deal.conversation?.messages ?? [],
      activities: deal.activities,
      advancePayments: deal.advancePayments.map((p) => ({ ...p, amount: Number(p.amount) })),
      registration: deal.registration,
      commissionSplit: deal.commissionSplit
        ? {
            ...deal.commissionSplit,
            propertyAgentSharePct: Number(deal.commissionSplit.propertyAgentSharePct),
            requirementAgentSharePct: Number(deal.commissionSplit.requirementAgentSharePct),
            platformFeePct: Number(deal.commissionSplit.platformFeePct),
            totalExpectedCommission: deal.commissionSplit.totalExpectedCommission
              ? Number(deal.commissionSplit.totalExpectedCommission)
              : null,
          }
        : null,
      settlement: deal.settlement
        ? {
            ...deal.settlement,
            sellerCommissionAmount: Number(deal.settlement.sellerCommissionAmount),
            buyerCommissionAmount: Number(deal.settlement.buyerCommissionAmount),
            computedPropertyAgentPayout: deal.settlement.computedPropertyAgentPayout
              ? Number(deal.settlement.computedPropertyAgentPayout)
              : null,
            computedRequirementAgentPayout: deal.settlement.computedRequirementAgentPayout
              ? Number(deal.settlement.computedRequirementAgentPayout)
              : null,
            computedPlatformFee: deal.settlement.computedPlatformFee
              ? Number(deal.settlement.computedPlatformFee)
              : null,
          }
        : null,
      failures: deal.failures,
      complaints: deal.complaints,
      advisoryGuidance: advisoryConfig
        ? {
            isAdvisoryOnly: true,
            neverOverridesAgreedSplit: true,
            suggestedPropertyAgentPct: advisoryConfig.suggestedPropertyAgentPct,
            suggestedRequirementAgentPct: advisoryConfig.suggestedRequirementAgentPct,
            suggestedPlatformFeePct: advisoryConfig.suggestedPlatformFeePct,
            splitGuidanceNotes: advisoryConfig.splitGuidanceNotes,
          }
        : undefined,
    };
  }

  private assertCanSignDealTerms(userId: string, deal: { propertyAgentUserId: string; requirementAgentUserId: string }) {
    if (deal.propertyAgentUserId !== userId && deal.requirementAgentUserId !== userId) {
      throw new ForbiddenException('Only the collaborating Property Agent or Requirement Agent can negotiate/sign terms');
    }
  }

  private emitDealUpdate(
    deal: { id: string; propertyAgentUserId: string; requirementAgentUserId: string; mentorUserId: string | null },
    event: string,
    payload: unknown,
  ) {
    this.realtime.emitToUser(deal.propertyAgentUserId, event, payload);
    this.realtime.emitToUser(deal.requirementAgentUserId, event, payload);
    if (deal.mentorUserId) {
      this.realtime.emitToUser(deal.mentorUserId, event, payload);
    }
  }

  async listMyDeals(user: AuthenticatedRequestUser) {
    const deals = await this.prisma.dealCollaboration.findMany({
      where: {
        OR: [
          { propertyAgentUserId: user.userId },
          { requirementAgentUserId: user.userId },
          { mentorUserId: user.userId },
        ],
      },
      include: {
        propertyEnquiry: {
          include: { listing: { include: { property: { include: { city: true, locality: true } } } } },
        },
        buyerRequirement: { include: { city: true } },
        propertyAgent: { select: { id: true, fullName: true } },
        requirementAgent: { select: { id: true, fullName: true } },
        commissionSplit: true,
        settlement: true,
      },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });

    const isAdmin = this.isPlatformDealAdmin(user);
    return deals.map((d) => {
      const isPropertyAgent = d.propertyAgentUserId === user.userId;
      const isRequirementAgent = d.requirementAgentUserId === user.userId;
      return {
        id: d.id,
        dealCode: d.dealCode,
        stage: d.stage,
        agreedPrice: d.agreedPrice ? Number(d.agreedPrice) : null,
        currency: d.currency,
        viewerRole: isPropertyAgent ? 'PROPERTY_AGENT' : isRequirementAgent ? 'REQUIREMENT_AGENT' : 'MENTOR',
        propertyTitle: d.propertyEnquiry.listing.title,
        propertyCode: d.propertyEnquiry.listing.referenceCode,
        requirementCode: d.buyerRequirement.referenceCode,
        cityName: d.propertyEnquiry.listing.property.city.name,
        propertyAgent: d.propertyAgent,
        requirementAgent: d.requirementAgent,
        commissionSplitStatus: d.commissionSplit?.status ?? 'UNSET',
        propertyAgentSharePct: d.commissionSplit ? Number(d.commissionSplit.propertyAgentSharePct) : null,
        requirementAgentSharePct: d.commissionSplit ? Number(d.commissionSplit.requirementAgentSharePct) : null,
        settlementStatus: d.settlement?.settlementStatus ?? 'NOT_READY',
        sellerPartyPrivate: isPropertyAgent || isAdmin ? { sellerName: d.propertyEnquiry.sellerName } : null,
        buyerPartyPrivate: isRequirementAgent || isAdmin ? { buyerName: d.buyerRequirement.buyerName } : null,
        updatedAt: d.updatedAt,
      };
    });
  }

  async getDealRoom(user: AuthenticatedRequestUser, dealId: string) {
    const auth = await this.loadAndAuthorizeDeal(user, dealId);
    const advisory = await getOrCreateMatchingConfig(this.prisma);
    return this.maskDealPayload(auth.deal, auth, advisory);
  }

  async presignDealProof(
    user: AuthenticatedRequestUser,
    dealId: string,
    dto: ReturnType<typeof presignDealProofSchema.parse>,
  ) {
    await this.loadAndAuthorizeDeal(user, dealId);
    const cleanName = dto.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const objectKey = `deals/${dealId}/${dto.proofCategory.toLowerCase()}-${user.userId}-${Date.now()}-${cleanName}`;
    return this.integrations.createPresignedUpload({
      objectKey,
      contentType: dto.contentType,
      visibility: 'private',
    });
  }

  async postMessage(
    user: AuthenticatedRequestUser,
    dealId: string,
    dto: ReturnType<typeof postDealMessageSchema.parse>,
  ) {
    const { deal } = await this.loadAndAuthorizeDeal(user, dealId);
    if (!deal.conversationId) {
      throw new BadRequestException('Deal conversation thread not initialized');
    }
    const msg = await this.prisma.message.create({
      data: {
        conversationId: deal.conversationId,
        senderUserId: user.userId,
        body: dto.content,
      },
      include: { sender: { select: { id: true, fullName: true } } },
    });
    this.emitDealUpdate(deal, 'deal.message', { dealId: deal.id, message: msg });
    return msg;
  }

  async recordActivity(
    user: AuthenticatedRequestUser,
    dealId: string,
    dto: ReturnType<typeof postDealActivitySchema.parse>,
  ) {
    const { deal } = await this.loadAndAuthorizeDeal(user, dealId);
    const nextStage = deal.stage === DealStage.COLLABORATION_ACTIVE ? DealStage.NEGOTIATION : deal.stage;

    const activity = await this.prisma.$transaction(async (tx) => {
      const created = await tx.dealActivityEntry.create({
        data: {
          dealId,
          actorUserId: user.userId,
          entryType: dto.entryType,
          title: dto.title,
          details: dto.details,
          payloadJson: (dto.proposedPrice || dto.proposedTermsSummary
            ? { proposedPrice: dto.proposedPrice ?? null, proposedTermsSummary: dto.proposedTermsSummary ?? null }
            : Prisma.JsonNull) as Prisma.InputJsonValue,
        },
      });
      if (nextStage !== deal.stage) {
        await tx.dealCollaboration.update({ where: { id: dealId }, data: { stage: nextStage } });
      }
      return created;
    });

    this.emitDealUpdate(deal, 'deal.stage_updated', { dealId, stage: nextStage, activityId: activity.id });
    return activity;
  }

  async acknowledgeActivity(user: AuthenticatedRequestUser, dealId: string, activityId: string) {
    const { deal } = await this.loadAndAuthorizeDeal(user, dealId);
    const activity = await this.prisma.dealActivityEntry.findUnique({ where: { id: activityId } });
    if (!activity || activity.dealId !== dealId) throw new NotFoundException('Deal activity entry not found');
    if (activity.actorUserId === user.userId) {
      throw new BadRequestException('Counterparty agent must acknowledge another party activity entry');
    }
    const updated = await this.prisma.dealActivityEntry.update({
      where: { id: activityId },
      data: { acknowledgedByCounterparty: true, acknowledgedAt: new Date() },
    });
    this.emitDealUpdate(deal, 'deal.stage_updated', { dealId, activityId: updated.id });
    return updated;
  }

  async lockAgreedTerms(
    user: AuthenticatedRequestUser,
    dealId: string,
    dto: ReturnType<typeof lockAgreedTermsSchema.parse>,
  ) {
    const { deal } = await this.loadAndAuthorizeDeal(user, dealId);
    this.assertCanSignDealTerms(user.userId, deal);
    if (['DEAL_CLOSED', 'DEAL_FAILED'].includes(deal.stage)) {
      throw new BadRequestException('Cannot modify terms on a finalized or failed deal');
    }

    const nextStage = ['COLLABORATION_ACTIVE', 'NEGOTIATION'].includes(deal.stage)
      ? DealStage.TERMS_AGREED
      : deal.stage;

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.dealCollaboration.update({
        where: { id: dealId },
        data: {
          agreedPrice: dto.agreedPrice,
          agreedTermsSummary: dto.agreedTermsSummary,
          stage: nextStage,
        },
      });
      await tx.dealActivityEntry.create({
        data: {
          dealId,
          actorUserId: user.userId,
          entryType: 'TERMS_AGREED',
          title: 'Transaction Price & Terms Recorded',
          details: dto.agreedTermsSummary,
          payloadJson: { agreedPrice: dto.agreedPrice } as Prisma.InputJsonValue,
        },
      });
      return next;
    });

    await this.audit.log({
      actorUserId: user.userId,
      action: 'DEAL_TERMS_RECORDED',
      resourceType: 'DEAL_COLLABORATION',
      resourceId: dealId,
      metadata: { agreedPrice: dto.agreedPrice },
    });
    this.emitDealUpdate(deal, 'deal.stage_updated', { dealId, stage: nextStage });
    return updated;
  }

  /**
   * Proposes explicit per-deal commission split percentages. Never injects any hardcoded universal default.
   */
  async proposeCommissionSplit(
    user: AuthenticatedRequestUser,
    dealId: string,
    dto: ReturnType<typeof proposeCommissionSplitSchema.parse>,
  ) {
    const { deal, isPropertyAgent, isRequirementAgent } = await this.loadAndAuthorizeDeal(user, dealId);
    this.assertCanSignDealTerms(user.userId, deal);

    if (deal.commissionSplit?.status === CommissionAgreementStatus.MUTUALLY_AGREED) {
      throw new BadRequestException({
        code: 'COMMISSION_SPLIT_LOCKED',
        message: 'Agreed commission split terms are already mutually locked and preserved for this deal.',
      });
    }

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const split = await tx.dealCommissionSplitAgreement.upsert({
        where: { dealId },
        update: {
          proposedByUserId: user.userId,
          propertyAgentSharePct: dto.propertyAgentSharePct,
          requirementAgentSharePct: dto.requirementAgentSharePct,
          platformFeePct: dto.platformFeePct,
          totalExpectedCommission: dto.totalExpectedCommission ?? null,
          splitNotes: dto.splitNotes ?? null,
          propertyAgentAgreed: isPropertyAgent,
          propertyAgentAgreedAt: isPropertyAgent ? now : null,
          requirementAgentAgreed: isRequirementAgent,
          requirementAgentAgreedAt: isRequirementAgent ? now : null,
          status: CommissionAgreementStatus.PROPOSED,
        },
        create: {
          dealId,
          proposedByUserId: user.userId,
          propertyAgentSharePct: dto.propertyAgentSharePct,
          requirementAgentSharePct: dto.requirementAgentSharePct,
          platformFeePct: dto.platformFeePct,
          totalExpectedCommission: dto.totalExpectedCommission ?? null,
          splitNotes: dto.splitNotes ?? null,
          propertyAgentAgreed: isPropertyAgent,
          propertyAgentAgreedAt: isPropertyAgent ? now : null,
          requirementAgentAgreed: isRequirementAgent,
          requirementAgentAgreedAt: isRequirementAgent ? now : null,
          status: CommissionAgreementStatus.PROPOSED,
        },
      });
      await tx.dealActivityEntry.create({
        data: {
          dealId,
          actorUserId: user.userId,
          entryType: 'COMMISSION_PROPOSAL',
          title: `Commission Split Proposed (${dto.propertyAgentSharePct}% / ${dto.requirementAgentSharePct}%)`,
          details: dto.splitNotes || 'Custom per-deal commission split proposed for mutual agreement.',
          payloadJson: {
            propertyAgentSharePct: dto.propertyAgentSharePct,
            requirementAgentSharePct: dto.requirementAgentSharePct,
            platformFeePct: dto.platformFeePct,
          } as Prisma.InputJsonValue,
        },
      });
      return split;
    });

    const counterpartyId = isPropertyAgent ? deal.requirementAgentUserId : deal.propertyAgentUserId;
    await this.prisma.notification.create({
      data: {
        userId: counterpartyId,
        title: `Commission Split Proposed on ${deal.dealCode}`,
        body: `Counterparty proposed ${dto.propertyAgentSharePct}% / ${dto.requirementAgentSharePct}% split. Review in Deal Room.`,
        category: 'DEALS',
        actionUrl: `/deals/${dealId}`,
      },
    });
    this.emitDealUpdate(deal, 'deal.stage_updated', { dealId, splitStatus: updated.status });
    return {
      ...updated,
      propertyAgentSharePct: Number(updated.propertyAgentSharePct),
      requirementAgentSharePct: Number(updated.requirementAgentSharePct),
      platformFeePct: Number(updated.platformFeePct),
    };
  }

  async respondToCommissionSplit(
    user: AuthenticatedRequestUser,
    dealId: string,
    dto: ReturnType<typeof respondCommissionSplitSchema.parse>,
  ) {
    const { deal, isPropertyAgent, isRequirementAgent } = await this.loadAndAuthorizeDeal(user, dealId);
    this.assertCanSignDealTerms(user.userId, deal);

    const existing = deal.commissionSplit;
    if (!existing) throw new NotFoundException('No commission split proposal exists on this deal yet');
    if (existing.status === CommissionAgreementStatus.MUTUALLY_AGREED) {
      throw new BadRequestException({
        code: 'COMMISSION_SPLIT_LOCKED',
        message: 'Agreed commission split terms are already locked and preserved.',
      });
    }

    if (dto.action === 'AGREE') {
      if (existing.proposedByUserId === user.userId) {
        throw new BadRequestException({
          code: 'COUNTERPARTY_AGREEMENT_REQUIRED',
          message: 'Counterparty collaborating agent must review and agree to your proposed commission split.',
        });
      }

      const now = new Date();
      const snapshot = {
        agreedAt: now.toISOString(),
        propertyAgentUserId: deal.propertyAgentUserId,
        requirementAgentUserId: deal.requirementAgentUserId,
        proposedByUserId: existing.proposedByUserId,
        acceptedByUserId: user.userId,
        propertyAgentSharePct: Number(existing.propertyAgentSharePct),
        requirementAgentSharePct: Number(existing.requirementAgentSharePct),
        platformFeePct: Number(existing.platformFeePct),
        totalExpectedCommission: existing.totalExpectedCommission ? Number(existing.totalExpectedCommission) : null,
        agreedPrice: deal.agreedPrice ? Number(deal.agreedPrice) : null,
      };
      const nextStage = ['COLLABORATION_ACTIVE', 'NEGOTIATION'].includes(deal.stage)
        ? DealStage.TERMS_AGREED
        : deal.stage;

      const updated = await this.prisma.$transaction(async (tx) => {
        const split = await tx.dealCommissionSplitAgreement.update({
          where: { dealId },
          data: {
            propertyAgentAgreed: true,
            propertyAgentAgreedAt: existing.propertyAgentAgreedAt ?? now,
            requirementAgentAgreed: true,
            requirementAgentAgreedAt: existing.requirementAgentAgreedAt ?? now,
            status: CommissionAgreementStatus.MUTUALLY_AGREED,
            lockedTermsSnapshotJson: snapshot as unknown as Prisma.InputJsonValue,
          },
        });
        await tx.dealCollaboration.update({
          where: { id: dealId },
          data: { stage: nextStage },
        });
        await tx.dealActivityEntry.create({
          data: {
            dealId,
            actorUserId: user.userId,
            entryType: 'COMMISSION_MUTUALLY_AGREED',
            title: `Commission Split Mutually Agreed & Locked (${snapshot.propertyAgentSharePct}% / ${snapshot.requirementAgentSharePct}%)`,
            details: 'Both collaborating agents explicitly agreed to the deal-specific commission terms.',
            acknowledgedByCounterparty: true,
            acknowledgedAt: now,
            payloadJson: snapshot as unknown as Prisma.InputJsonValue,
          },
        });
        return split;
      });

      await this.audit.log({
        actorUserId: user.userId,
        action: 'DEAL_COMMISSION_SPLIT_LOCKED',
        resourceType: 'DEAL_COMMISSION_SPLIT',
        resourceId: updated.id,
        metadata: snapshot,
      });
      this.emitDealUpdate(deal, 'deal.stage_updated', { dealId, stage: nextStage, splitStatus: updated.status });
      return {
        ...updated,
        propertyAgentSharePct: Number(updated.propertyAgentSharePct),
        requirementAgentSharePct: Number(updated.requirementAgentSharePct),
        platformFeePct: Number(updated.platformFeePct),
      };
    }

    // COUNTER
    const now = new Date();
    const updated = await this.prisma.dealCommissionSplitAgreement.update({
      where: { dealId },
      data: {
        proposedByUserId: user.userId,
        propertyAgentSharePct: dto.propertyAgentSharePct!,
        requirementAgentSharePct: dto.requirementAgentSharePct!,
        platformFeePct: dto.platformFeePct ?? 0,
        totalExpectedCommission: dto.totalExpectedCommission ?? existing.totalExpectedCommission,
        splitNotes: dto.splitNotes ?? existing.splitNotes,
        propertyAgentAgreed: isPropertyAgent,
        propertyAgentAgreedAt: isPropertyAgent ? now : null,
        requirementAgentAgreed: isRequirementAgent,
        requirementAgentAgreedAt: isRequirementAgent ? now : null,
        status: CommissionAgreementStatus.REVISION_REQUESTED,
      },
    });
    this.emitDealUpdate(deal, 'deal.stage_updated', { dealId, splitStatus: updated.status });
    return updated;
  }

  // Stage 6: Advance Payments
  async submitAdvancePayment(
    user: AuthenticatedRequestUser,
    dealId: string,
    dto: ReturnType<typeof submitAdvancePaymentSchema.parse>,
  ) {
    const { deal } = await this.loadAndAuthorizeDeal(user, dealId);
    const cleanProof = this.assertSafeDealObjectKey(dealId, dto.proofObjectKey);
    const nextStage = ['COLLABORATION_ACTIVE', 'NEGOTIATION', 'TERMS_AGREED'].includes(deal.stage)
      ? DealStage.ADVANCE_PENDING
      : deal.stage;

    const payment = await this.prisma.$transaction(async (tx) => {
      const created = await tx.dealAdvancePayment.create({
        data: {
          dealId,
          uploadedByUserId: user.userId,
          amount: dto.amount,
          currency: dto.currency,
          paymentMode: dto.paymentMode,
          transactionReference: dto.transactionReference,
          paymentDate: dto.paymentDate,
          proofObjectKey: cleanProof,
          proofFileName: dto.proofFileName,
          proposedRegistrationDate: dto.proposedRegistrationDate ?? null,
          verificationStatus: DealPaymentVerificationStatus.SUBMITTED,
        },
      });
      await tx.dealCollaboration.update({ where: { id: dealId }, data: { stage: nextStage } });
      if (dto.proposedRegistrationDate) {
        await tx.dealRegistrationMilestone.upsert({
          where: { dealId },
          update: { proposedDate: dto.proposedRegistrationDate },
          create: { dealId, proposedDate: dto.proposedRegistrationDate, status: 'PROPOSED' },
        });
      }
      await tx.dealActivityEntry.create({
        data: {
          dealId,
          actorUserId: user.userId,
          entryType: 'ADVANCE_PAYMENT_SUBMITTED',
          title: `Advance Payment Proof Submitted (${dto.paymentMode} Ref: ${dto.transactionReference})`,
          details: `Amount ${dto.currency} ${dto.amount} submitted for Admin verification.`,
        },
      });
      return created;
    });

    this.emitDealUpdate(deal, 'deal.stage_updated', { dealId, stage: nextStage });
    return { ...payment, amount: Number(payment.amount) };
  }

  async adminReviewAdvancePayment(
    adminId: string,
    paymentId: string,
    dto: ReturnType<typeof reviewDealPaymentSchema.parse>,
  ) {
    const payment = await this.prisma.dealAdvancePayment.findUnique({
      where: { id: paymentId },
      include: { deal: true },
    });
    if (!payment) throw new NotFoundException('Advance payment record not found');

    const updated = await this.prisma.dealAdvancePayment.update({
      where: { id: paymentId },
      data: {
        verificationStatus:
          dto.status === 'VERIFIED' ? DealPaymentVerificationStatus.VERIFIED : DealPaymentVerificationStatus.REJECTED,
        verifiedByUserId: adminId,
        verifiedAt: new Date(),
        verificationNotes: dto.verificationNotes,
      },
    });
    if (dto.status === 'VERIFIED' && payment.deal.stage === DealStage.ADVANCE_PENDING) {
      await this.prisma.dealCollaboration.update({
        where: { id: payment.dealId },
        data: { stage: DealStage.ADVANCE_VERIFIED },
      });
    }

    await this.audit.log({
      actorUserId: adminId,
      action: `DEAL_ADVANCE_PAYMENT_${dto.status}`,
      resourceType: 'DEAL_ADVANCE_PAYMENT',
      resourceId: paymentId,
      metadata: { dealId: payment.dealId, verificationNotes: dto.verificationNotes },
    });
    await this.prisma.notification.createMany({
      data: [
        {
          userId: payment.deal.propertyAgentUserId,
          title: `Advance Payment ${dto.status} on ${payment.deal.dealCode}`,
          body: dto.verificationNotes,
          category: 'DEALS',
          actionUrl: `/deals/${payment.dealId}`,
        },
        {
          userId: payment.deal.requirementAgentUserId,
          title: `Advance Payment ${dto.status} on ${payment.deal.dealCode}`,
          body: dto.verificationNotes,
          category: 'DEALS',
          actionUrl: `/deals/${payment.dealId}`,
        },
      ],
    });
    this.emitDealUpdate(payment.deal, 'deal.stage_updated', { dealId: payment.dealId });
    return updated;
  }

  // Stage 6: Registration Tracking
  async scheduleRegistration(
    user: AuthenticatedRequestUser,
    dealId: string,
    dto: ReturnType<typeof scheduleRegistrationSchema.parse>,
  ) {
    const { deal } = await this.loadAndAuthorizeDeal(user, dealId);
    const nextStage = ['COLLABORATION_ACTIVE', 'NEGOTIATION', 'TERMS_AGREED', 'ADVANCE_PENDING', 'ADVANCE_VERIFIED'].includes(deal.stage)
      ? DealStage.REGISTRATION_SCHEDULED
      : deal.stage;

    const milestone = await this.prisma.$transaction(async (tx) => {
      const m = await tx.dealRegistrationMilestone.upsert({
        where: { dealId },
        update: {
          proposedDate: dto.proposedDate,
          registrarOffice: dto.registrarOffice ?? undefined,
          status: 'SCHEDULED',
        },
        create: {
          dealId,
          proposedDate: dto.proposedDate,
          registrarOffice: dto.registrarOffice ?? null,
          status: 'SCHEDULED',
        },
      });
      await tx.dealCollaboration.update({ where: { id: dealId }, data: { stage: nextStage } });
      await tx.dealActivityEntry.create({
        data: {
          dealId,
          actorUserId: user.userId,
          entryType: 'REGISTRATION_SCHEDULED',
          title: `Registration Scheduled for ${dto.proposedDate.toISOString().slice(0, 10)}`,
          details: dto.registrarOffice ? `Sub-Registrar Office: ${dto.registrarOffice}` : 'Registration slot logged.',
        },
      });
      return m;
    });

    this.emitDealUpdate(deal, 'deal.stage_updated', { dealId, stage: nextStage });
    return milestone;
  }

  async logRegistrationDelay(
    user: AuthenticatedRequestUser,
    dealId: string,
    dto: ReturnType<typeof delayRegistrationSchema.parse>,
  ) {
    const { deal } = await this.loadAndAuthorizeDeal(user, dealId);
    const existing = deal.registration;
    if (!existing) throw new NotFoundException('Registration schedule must be created before logging a delay');

    const prevDelays = Array.isArray(existing.delayReasonsJson) ? existing.delayReasonsJson : [];
    const nextDelays = [
      ...prevDelays,
      {
        reason: dto.reason,
        actorUserId: user.userId,
        recordedAt: new Date().toISOString(),
        previousProposedDate: existing.proposedDate.toISOString(),
        newProposedDate: dto.newProposedDate ? dto.newProposedDate.toISOString() : null,
      },
    ];

    const updated = await this.prisma.$transaction(async (tx) => {
      const m = await tx.dealRegistrationMilestone.update({
        where: { dealId },
        data: {
          status: 'DELAYED',
          proposedDate: dto.newProposedDate ?? existing.proposedDate,
          delayReasonsJson: nextDelays as unknown as Prisma.InputJsonValue,
        },
      });
      await tx.dealCollaboration.update({
        where: { id: dealId },
        data: {
          stage: deal.stage === DealStage.REGISTRATION_SCHEDULED ? DealStage.REGISTRATION_DELAYED : deal.stage,
        },
      });
      await tx.dealActivityEntry.create({
        data: {
          dealId,
          actorUserId: user.userId,
          entryType: 'REGISTRATION_DELAYED',
          title: 'Registration Delay Logged',
          details: dto.reason,
        },
      });
      return m;
    });
    this.emitDealUpdate(deal, 'deal.stage_updated', { dealId });
    return updated;
  }

  async completeRegistration(
    user: AuthenticatedRequestUser,
    dealId: string,
    dto: ReturnType<typeof completeRegistrationSchema.parse>,
  ) {
    const { deal } = await this.loadAndAuthorizeDeal(user, dealId);
    const cleanProof = this.assertSafeDealObjectKey(dealId, dto.completionProofObjectKey);

    const updated = await this.prisma.$transaction(async (tx) => {
      const m = await tx.dealRegistrationMilestone.upsert({
        where: { dealId },
        update: {
          actualRegistrationDate: dto.actualRegistrationDate,
          registrarOffice: dto.registrarOffice ?? undefined,
          completionProofObjectKey: cleanProof,
          completionProofFileName: dto.completionProofFileName,
          propertyAgentPresent: dto.propertyAgentPresent,
          requirementAgentPresent: dto.requirementAgentPresent,
          status: 'REGISTERED',
        },
        create: {
          dealId,
          proposedDate: dto.actualRegistrationDate,
          actualRegistrationDate: dto.actualRegistrationDate,
          registrarOffice: dto.registrarOffice ?? null,
          completionProofObjectKey: cleanProof,
          completionProofFileName: dto.completionProofFileName,
          propertyAgentPresent: dto.propertyAgentPresent,
          requirementAgentPresent: dto.requirementAgentPresent,
          status: 'REGISTERED',
        },
      });
      await tx.dealCollaboration.update({ where: { id: dealId }, data: { stage: DealStage.REGISTERED } });
      await tx.dealActivityEntry.create({
        data: {
          dealId,
          actorUserId: user.userId,
          entryType: 'REGISTRATION_COMPLETED',
          title: 'Property Registration Completed',
          details: `Registered on ${dto.actualRegistrationDate.toISOString().slice(0, 10)}. Proof uploaded (${dto.completionProofFileName}).`,
        },
      });
      return m;
    });

    this.emitDealUpdate(deal, 'deal.stage_updated', { dealId, stage: DealStage.REGISTERED });
    return updated;
  }

  // Stage 6: Commission Bank Transfer Proofs & Verified Settlement
  async uploadCommissionBankProof(
    user: AuthenticatedRequestUser,
    dealId: string,
    dto: ReturnType<typeof uploadCommissionBankProofSchema.parse>,
  ) {
    const { deal } = await this.loadAndAuthorizeDeal(user, dealId);
    if (!deal.commissionSplit || deal.commissionSplit.status !== CommissionAgreementStatus.MUTUALLY_AGREED) {
      throw new BadRequestException({
        code: 'COMMISSION_SPLIT_NOT_AGREED',
        message: 'Both collaborating agents must mutually agree to the commission split before submitting payment proofs.',
      });
    }
    const cleanProof = this.assertSafeDealObjectKey(dealId, dto.proofObjectKey);

    const existing = deal.settlement;
    const isSeller = dto.party === 'SELLER_SIDE';

    const updated = await this.prisma.dealCommissionSettlement.upsert({
      where: { dealId },
      update: isSeller
        ? {
            sellerCommissionAmount: dto.commissionAmount,
            sellerBankTransferRef: dto.bankTransferRef,
            sellerProofObjectKey: cleanProof,
            sellerPaymentStatus: DealPaymentVerificationStatus.SUBMITTED,
            settlementStatus: DealSettlementStatus.NOT_READY,
          }
        : {
            buyerCommissionAmount: dto.commissionAmount,
            buyerBankTransferRef: dto.bankTransferRef,
            buyerProofObjectKey: cleanProof,
            buyerPaymentStatus: DealPaymentVerificationStatus.SUBMITTED,
            settlementStatus: DealSettlementStatus.NOT_READY,
          },
      create: {
        dealId,
        sellerCommissionAmount: isSeller ? dto.commissionAmount : 0,
        sellerBankTransferRef: isSeller ? dto.bankTransferRef : null,
        sellerProofObjectKey: isSeller ? cleanProof : null,
        sellerPaymentStatus: isSeller ? DealPaymentVerificationStatus.SUBMITTED : DealPaymentVerificationStatus.PENDING_UPLOAD,
        buyerCommissionAmount: !isSeller ? dto.commissionAmount : 0,
        buyerBankTransferRef: !isSeller ? dto.bankTransferRef : null,
        buyerProofObjectKey: !isSeller ? cleanProof : null,
        buyerPaymentStatus: !isSeller ? DealPaymentVerificationStatus.SUBMITTED : DealPaymentVerificationStatus.PENDING_UPLOAD,
        settlementStatus: DealSettlementStatus.NOT_READY,
      },
    });

    await this.prisma.dealCollaboration.update({
      where: { id: dealId },
      data: {
        stage:
          deal.stage === DealStage.REGISTERED || deal.stage === DealStage.COMMISSION_PENDING
            ? DealStage.COMMISSION_PENDING
            : deal.stage,
      },
    });
    this.emitDealUpdate(deal, 'deal.stage_updated', { dealId });
    return updated;
  }

  async adminVerifyCommissionSettlement(
    adminId: string,
    dealId: string,
    dto: ReturnType<typeof verifyCommissionSettlementSchema.parse>,
  ) {
    const deal = await this.prisma.dealCollaboration.findUnique({
      where: { id: dealId },
      include: { commissionSplit: true, settlement: true, propertyEnquiry: true },
    });
    if (!deal) throw new NotFoundException('Deal not found');
    if (!deal.commissionSplit || deal.commissionSplit.status !== CommissionAgreementStatus.MUTUALLY_AGREED) {
      throw new BadRequestException({
        code: 'COMMISSION_SPLIT_NOT_AGREED',
        message: 'Cannot settle commission without mutually agreed per-deal split terms.',
      });
    }
    if (!deal.settlement) {
      throw new BadRequestException({
        code: 'PAYMENT_PROOF_REQUIRED',
        message: 'No commission payment proofs have been submitted yet.',
      });
    }

    const sellerAmt = Number(deal.settlement.sellerCommissionAmount);
    const buyerAmt = Number(deal.settlement.buyerCommissionAmount);
    const nextSellerStatus = dto.verifySellerPayment
      ? DealPaymentVerificationStatus.VERIFIED
      : deal.settlement.sellerPaymentStatus;
    const nextBuyerStatus = dto.verifyBuyerPayment
      ? DealPaymentVerificationStatus.VERIFIED
      : deal.settlement.buyerPaymentStatus;

    if (dto.finalizeSettlement) {
      if (sellerAmt + buyerAmt <= 0) {
        throw new BadRequestException({
          code: 'PAYMENT_VERIFICATION_REQUIRED',
          message: 'Total verified commission received must exceed zero before settlement.',
        });
      }
      if (sellerAmt > 0 && nextSellerStatus !== DealPaymentVerificationStatus.VERIFIED) {
        throw new BadRequestException({
          code: 'SELLER_PAYMENT_NOT_VERIFIED',
          message: 'Seller-side bank transfer must be verified before commission settlement.',
        });
      }
      if (buyerAmt > 0 && nextBuyerStatus !== DealPaymentVerificationStatus.VERIFIED) {
        throw new BadRequestException({
          code: 'BUYER_PAYMENT_NOT_VERIFIED',
          message: 'Buyer-side bank transfer must be verified before commission settlement.',
        });
      }
    }

    const lockedSnapshot = (deal.commissionSplit.lockedTermsSnapshotJson || {}) as {
      propertyAgentSharePct?: number;
      requirementAgentSharePct?: number;
      platformFeePct?: number;
    };
    const propertySharePct = Number(lockedSnapshot.propertyAgentSharePct ?? deal.commissionSplit.propertyAgentSharePct);
    const reqSharePct = Number(lockedSnapshot.requirementAgentSharePct ?? deal.commissionSplit.requirementAgentSharePct);
    const platformPct = Number(lockedSnapshot.platformFeePct ?? deal.commissionSplit.platformFeePct);

    const payouts = computeSplitPayouts({
      sellerCommissionAmount: sellerAmt,
      buyerCommissionAmount: buyerAmt,
      propertyAgentSharePct: propertySharePct,
      requirementAgentSharePct: reqSharePct,
      platformFeePct: platformPct,
    });

    const now = new Date();
    const settled = await this.prisma.$transaction(async (tx) => {
      const updatedSettlement = await tx.dealCommissionSettlement.update({
        where: { dealId },
        data: {
          sellerPaymentStatus: nextSellerStatus,
          buyerPaymentStatus: nextBuyerStatus,
          verifiedByUserId: adminId,
          verifiedAt: now,
          computedPropertyAgentPayout: payouts.computedPropertyAgentPayout,
          computedRequirementAgentPayout: payouts.computedRequirementAgentPayout,
          computedPlatformFee: payouts.computedPlatformFee,
          settlementNotes: dto.settlementNotes,
          settlementStatus: dto.finalizeSettlement
            ? DealSettlementStatus.SETTLED
            : DealSettlementStatus.READY_FOR_PAYOUT,
          settledAt: dto.finalizeSettlement ? now : null,
        },
      });

      if (!dto.finalizeSettlement && nextSellerStatus === DealPaymentVerificationStatus.VERIFIED && nextBuyerStatus === DealPaymentVerificationStatus.VERIFIED) {
        await tx.dealCollaboration.update({
          where: { id: dealId },
          data: { stage: DealStage.COMMISSION_VERIFIED },
        });
      }

      if (dto.finalizeSettlement) {
        await tx.dealCollaboration.update({
          where: { id: dealId },
          data: {
            stage: DealStage.DEAL_CLOSED,
            closedAt: now,
            assistedCreditGranted: Boolean(deal.mentorUserId),
          },
        });
        await tx.agentPropertyEnquiry.update({
          where: { id: deal.propertyEnquiryId },
          data: { matchingAvailability: B2BMatchingAvailability.CLOSED },
        });
        await tx.buyerRequirement.update({
          where: { id: deal.buyerRequirementId },
          data: { availabilityStatus: B2BMatchingAvailability.CLOSED },
        });

        // Grant mentorship milestone credit ONLY for mentored supervised agent, never bypassing statutory RERA
        if (!deal.assistedCreditGranted) {
          const activeMentorships = await tx.mentorshipAssignment.findMany({
            where: {
              menteeUserId: { in: [deal.propertyAgentUserId, deal.requirementAgentUserId] },
              status: 'ACTIVE',
            },
          });
          for (const m of activeMentorships) {
            await tx.assistedDealRecord.create({
              data: {
                menteeUserId: m.menteeUserId,
                mentorUserId: m.mentorUserId,
                dealCollaborationId: deal.id,
                propertyListingId: deal.propertyEnquiry.propertyListingId,
                buyerRequirementId: deal.buyerRequirementId,
                summary: `Closed collaborative deal ${deal.dealCode} under Senior Mentor supervision`,
                mentorSignedOff: true,
                adminVerified: true,
                signedOffAt: now,
              },
            });
          }
        }

        await tx.dealActivityEntry.create({
          data: {
            dealId,
            actorUserId: adminId,
            entryType: 'DEAL_CLOSED_SETTLED',
            title: `Commission Settled & Deal Closed (${propertySharePct}% / ${reqSharePct}%)`,
            details: `Total Commission: ${payouts.totalPool}. Property Agent Payout: ${payouts.computedPropertyAgentPayout}; Requirement Agent Payout: ${payouts.computedRequirementAgentPayout}.`,
          },
        });
      }

      return updatedSettlement;
    });

    await this.onboarding.recomputeAndPersistProfile(deal.propertyAgentUserId).catch(() => undefined);
    await this.onboarding.recomputeAndPersistProfile(deal.requirementAgentUserId).catch(() => undefined);

    await this.audit.log({
      actorUserId: adminId,
      action: dto.finalizeSettlement ? 'DEAL_COMMISSION_SETTLED' : 'DEAL_COMMISSION_PAYMENTS_VERIFIED',
      resourceType: 'DEAL_COMMISSION_SETTLEMENT',
      resourceId: settled.id,
      metadata: { dealId, payouts, propertySharePct, reqSharePct },
    });

    this.emitDealUpdate(deal, 'deal.stage_updated', {
      dealId,
      stage: dto.finalizeSettlement ? DealStage.DEAL_CLOSED : deal.stage,
    });
    return settled;
  }

  // Stage 6: Failed Deal, Reopening & Replacement
  async failDealAndReopen(
    user: AuthenticatedRequestUser,
    dealId: string,
    dto: ReturnType<typeof failDealSchema.parse>,
  ) {
    const { deal } = await this.loadAndAuthorizeDeal(user, dealId);
    if (deal.stage === DealStage.DEAL_CLOSED) {
      throw new BadRequestException('Closed & settled deals cannot be marked failed');
    }

    const failure = await this.prisma.$transaction(async (tx) => {
      const f = await tx.dealFailureRecord.create({
        data: {
          dealId,
          reportedByUserId: user.userId,
          failureCategory: dto.failureCategory,
          reasonDetails: dto.reasonDetails,
          reopenProperty: dto.reopenProperty,
          reopenRequirement: dto.reopenRequirement,
          replacementRequestedFor: dto.replacementRequestedFor,
          replacementReason: dto.replacementReason ?? null,
        },
      });
      await tx.dealCollaboration.update({
        where: { id: dealId },
        data: { stage: DealStage.DEAL_FAILED },
      });
      await tx.agentMatch.update({
        where: { id: deal.matchId },
        data: { status: AgentMatchStatus.EXPIRED },
      });
      if (dto.reopenProperty) {
        await tx.agentPropertyEnquiry.update({
          where: { id: deal.propertyEnquiryId },
          data: { matchingAvailability: B2BMatchingAvailability.FAILED_REOPENED },
        });
      }
      if (dto.reopenRequirement) {
        await tx.buyerRequirement.update({
          where: { id: deal.buyerRequirementId },
          data: { availabilityStatus: B2BMatchingAvailability.FAILED_REOPENED },
        });
      }
      await tx.dealActivityEntry.create({
        data: {
          dealId,
          actorUserId: user.userId,
          entryType: 'DEAL_FAILED_REOPENED',
          title: `Deal Marked Failed (${dto.failureCategory})`,
          details: `${dto.reasonDetails} | Reopen Property=${dto.reopenProperty}, Reopen Requirement=${dto.reopenRequirement}`,
        },
      });
      return f;
    });

    await this.audit.log({
      actorUserId: user.userId,
      action: 'DEAL_MARKED_FAILED',
      resourceType: 'DEAL_COLLABORATION',
      resourceId: dealId,
      metadata: dto,
    });
    if (dto.reopenProperty || dto.reopenRequirement) {
      await this.matching?.enqueueAsyncMatchingRefresh(user.userId);
    }
    this.emitDealUpdate(deal, 'deal.stage_updated', { dealId, stage: DealStage.DEAL_FAILED });
    return failure;
  }

  async adminReplaceAgent(
    adminId: string,
    dealId: string,
    dto: ReturnType<typeof assignReplacementAgentSchema.parse>,
  ) {
    const deal = await this.prisma.dealCollaboration.findUnique({ where: { id: dealId } });
    if (!deal) throw new NotFoundException('Deal not found');

    const candidate = await this.onboarding.recomputeAndPersistProfile(dto.newAgentUserId);
    if (candidate.trainingStatus !== 'COMPLETED') {
      throw new BadRequestException('Replacement agent must have completed onboarding training');
    }

    await this.prisma.$transaction(async (tx) => {
      if (dto.side === 'PROPERTY_AGENT') {
        await tx.agentPropertyEnquiry.update({
          where: { id: deal.propertyEnquiryId },
          data: {
            submittingAgentUserId: dto.newAgentUserId,
            matchingAvailability: B2BMatchingAvailability.FAILED_REOPENED,
          },
        });
      } else {
        await tx.buyerRequirement.update({
          where: { id: deal.buyerRequirementId },
          data: {
            submittingAgentUserId: dto.newAgentUserId,
            availabilityStatus: B2BMatchingAvailability.FAILED_REOPENED,
          },
        });
      }
      await tx.dealFailureRecord.create({
        data: {
          dealId,
          reportedByUserId: adminId,
          failureCategory: 'AGENT_REPLACEMENT',
          reasonDetails: dto.reason,
          reopenProperty: dto.side === 'PROPERTY_AGENT',
          reopenRequirement: dto.side === 'REQUIREMENT_AGENT',
          replacementRequestedFor: dto.side,
          replacementReason: dto.reason,
          adminReviewedByUserId: adminId,
          adminReviewedAt: new Date(),
        },
      });
    });

    await this.matching?.enqueueAsyncMatchingRefresh(adminId);
    await this.audit.log({
      actorUserId: adminId,
      action: 'DEAL_AGENT_REPLACED',
      resourceType: 'DEAL_COLLABORATION',
      resourceId: dealId,
      metadata: dto,
    });
    return { replaced: true, side: dto.side, newAgentUserId: dto.newAgentUserId };
  }

  // Stage 6: Inter-Agent Complaints
  async createComplaint(
    userId: string,
    dto: ReturnType<typeof createAgentComplaintSchema.parse>,
  ) {
    if (dto.evidenceKeys.some((k) => k.includes('..'))) {
      throw new BadRequestException('Invalid complaint evidence key');
    }
    const complaintNumber = `CMP-${crypto.randomBytes(2).toString('hex').toUpperCase()}-${Date.now().toString().slice(-4)}`;
    const created = await this.prisma.agentComplaint.create({
      data: {
        complaintNumber,
        complainantUserId: userId,
        respondentUserId: dto.respondentUserId ?? null,
        dealId: dto.dealId ?? null,
        matchId: dto.matchId ?? null,
        category: dto.category,
        subject: dto.subject,
        description: dto.description,
        evidenceKeys: dto.evidenceKeys,
      },
    });
    await this.audit.log({
      actorUserId: userId,
      action: 'AGENT_COMPLAINT_CREATED',
      resourceType: 'AGENT_COMPLAINT',
      resourceId: created.id,
      metadata: { complaintNumber, category: dto.category },
    });
    return created;
  }

  async listMyComplaints(userId: string) {
    return this.prisma.agentComplaint.findMany({
      where: { OR: [{ complainantUserId: userId }, { respondentUserId: userId }] },
      include: {
        complainant: { select: { id: true, fullName: true } },
        respondent: { select: { id: true, fullName: true } },
        deal: { select: { id: true, dealCode: true, stage: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async adminListComplaints() {
    return this.prisma.agentComplaint.findMany({
      include: {
        complainant: { select: { id: true, fullName: true, email: true } },
        respondent: { select: { id: true, fullName: true, email: true } },
        deal: { select: { id: true, dealCode: true, stage: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async adminResolveComplaint(
    adminId: string,
    complaintId: string,
    dto: ReturnType<typeof resolveAgentComplaintSchema.parse>,
  ) {
    const existing = await this.prisma.agentComplaint.findUnique({ where: { id: complaintId } });
    if (!existing) throw new NotFoundException('Agent complaint not found');

    const updated = await this.prisma.agentComplaint.update({
      where: { id: complaintId },
      data: {
        status: dto.status as AgentComplaintStatus,
        reviewedByUserId: adminId,
        resolutionNotes: dto.resolutionNotes,
        rankingImpactApplied: dto.rankingImpactApplied ?? null,
      },
    });

    if (existing.respondentUserId && dto.rankingImpactApplied) {
      const profile = await this.prisma.agentOnboardingProfile.findUnique({
        where: { userId: existing.respondentUserId },
      });
      if (profile) {
        const adjusted = Math.max(0, Math.min(100, profile.rankingScore + dto.rankingImpactApplied));
        await this.prisma.agentOnboardingProfile.update({
          where: { userId: existing.respondentUserId },
          data: { rankingScore: adjusted },
        });
      }
    }

    await this.audit.log({
      actorUserId: adminId,
      action: `AGENT_COMPLAINT_${dto.status}`,
      resourceType: 'AGENT_COMPLAINT',
      resourceId: complaintId,
      metadata: dto,
    });
    return updated;
  }

  // Stage 7: Super Admin Deal Oversight & B2B Reports
  async adminListDealsOverview() {
    const deals = await this.prisma.dealCollaboration.findMany({
      include: {
        propertyEnquiry: {
          include: { listing: { include: { property: { include: { city: true } } } } },
        },
        buyerRequirement: { include: { city: true } },
        propertyAgent: { select: { id: true, fullName: true, email: true } },
        requirementAgent: { select: { id: true, fullName: true, email: true } },
        commissionSplit: true,
        advancePayments: { orderBy: { createdAt: 'desc' } },
        registration: true,
        settlement: true,
        failures: true,
      },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
    return deals.map((d) => ({
      ...d,
      agreedPrice: d.agreedPrice ? Number(d.agreedPrice) : null,
      commissionSplit: d.commissionSplit
        ? {
            ...d.commissionSplit,
            propertyAgentSharePct: Number(d.commissionSplit.propertyAgentSharePct),
            requirementAgentSharePct: Number(d.commissionSplit.requirementAgentSharePct),
            platformFeePct: Number(d.commissionSplit.platformFeePct),
            totalExpectedCommission: d.commissionSplit.totalExpectedCommission
              ? Number(d.commissionSplit.totalExpectedCommission)
              : null,
          }
        : null,
      advancePayments: d.advancePayments.map((p) => ({ ...p, amount: Number(p.amount) })),
      settlement: d.settlement
        ? {
            ...d.settlement,
            sellerCommissionAmount: Number(d.settlement.sellerCommissionAmount),
            buyerCommissionAmount: Number(d.settlement.buyerCommissionAmount),
            computedPropertyAgentPayout: d.settlement.computedPropertyAgentPayout
              ? Number(d.settlement.computedPropertyAgentPayout)
              : null,
            computedRequirementAgentPayout: d.settlement.computedRequirementAgentPayout
              ? Number(d.settlement.computedRequirementAgentPayout)
              : null,
            computedPlatformFee: d.settlement.computedPlatformFee
              ? Number(d.settlement.computedPlatformFee)
              : null,
          }
        : null,
    }));
  }

  async adminGetB2BReports() {
    const [
      agentsTotal,
      reraVerifiedCount,
      pendingEnquiriesCount,
      verifiedEnquiriesCount,
      pendingRequirementsCount,
      verifiedRequirementsCount,
      matchesTotal,
      dealsByStage,
      pendingAdvancePayments,
      pendingSettlements,
      openComplaints,
    ] = await Promise.all([
      this.prisma.agentOnboardingProfile.count(),
      this.prisma.agentOnboardingProfile.count({ where: { reraVerificationStatus: 'VERIFIED' } }),
      this.prisma.agentPropertyEnquiry.count({ where: { verificationStatus: 'PENDING' } }),
      this.prisma.agentPropertyEnquiry.count({ where: { verificationStatus: 'VERIFIED' } }),
      this.prisma.buyerRequirement.count({ where: { verificationStatus: 'PENDING' } }),
      this.prisma.buyerRequirement.count({ where: { verificationStatus: 'VERIFIED' } }),
      this.prisma.agentMatch.count(),
      this.prisma.dealCollaboration.groupBy({ by: ['stage'], _count: { stage: true } }),
      this.prisma.dealAdvancePayment.count({ where: { verificationStatus: 'SUBMITTED' } }),
      this.prisma.dealCommissionSettlement.count({
        where: { settlementStatus: { in: [DealSettlementStatus.NOT_READY, DealSettlementStatus.READY_FOR_PAYOUT, DealSettlementStatus.PARTIALLY_SETTLED] } },
      }),
      this.prisma.agentComplaint.count({ where: { status: { in: ['OPEN', 'UNDER_REVIEW'] } } }),
    ]);

    return {
      agentsTotal,
      reraVerifiedCount,
      pendingEnquiriesCount,
      verifiedEnquiriesCount,
      pendingRequirementsCount,
      verifiedRequirementsCount,
      matchesTotal,
      dealsByStage: dealsByStage.map((r) => ({ stage: r.stage, count: r._count.stage })),
      pendingAdvancePayments,
      pendingSettlements,
      openComplaints,
    };
  }
}

@ApiTags('Agent Collaboration Deals, Settlements & Complaints')
@ApiBearerAuth()
@Controller('deals')
export class DealsController {
  constructor(private readonly service: DealsService) {}

  @Get('mine')
  listMine(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.service.listMyDeals(user);
  }

  @Get('complaints/mine')
  myComplaints(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.service.listMyComplaints(user.userId);
  }

  @Post('complaints')
  createComplaint(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(createAgentComplaintSchema))
    dto: ReturnType<typeof createAgentComplaintSchema.parse>,
  ) {
    return this.service.createComplaint(user.userId, dto);
  }

  // Super Admin Deal Oversight, Payment Proofs & Complaints
  @RequirePlatformRoles(...DEAL_ADMIN_ROLES)
  @RequirePermissions(PERMISSIONS.ADMIN_AUDIT_VIEW)
  @Get('admin/overview')
  adminDeals() {
    return this.service.adminListDealsOverview();
  }

  @RequirePlatformRoles(...DEAL_ADMIN_ROLES)
  @RequirePermissions(PERMISSIONS.ADMIN_AUDIT_VIEW)
  @Get('admin/reports')
  adminReports() {
    return this.service.adminGetB2BReports();
  }

  @RequirePlatformRoles(...DEAL_ADMIN_ROLES)
  @RequirePermissions(PERMISSIONS.ADMIN_AUDIT_VIEW)
  @Get('admin/complaints')
  adminComplaints() {
    return this.service.adminListComplaints();
  }

  @RequirePlatformRoles(...DEAL_ADMIN_ROLES)
  @RequirePermissions(PERMISSIONS.VERIFICATION_REVIEW)
  @Patch('admin/complaints/:complaintId')
  adminResolveComplaint(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('complaintId', new ParseUUIDPipe()) complaintId: string,
    @Body(new ZodValidationPipe(resolveAgentComplaintSchema))
    dto: ReturnType<typeof resolveAgentComplaintSchema.parse>,
  ) {
    return this.service.adminResolveComplaint(user.userId, complaintId, dto);
  }

  @RequirePlatformRoles(...DEAL_ADMIN_ROLES)
  @RequirePermissions(PERMISSIONS.VERIFICATION_REVIEW)
  @Patch('admin/advance-payments/:paymentId/review')
  adminReviewAdvancePayment(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('paymentId', new ParseUUIDPipe()) paymentId: string,
    @Body(new ZodValidationPipe(reviewDealPaymentSchema))
    dto: ReturnType<typeof reviewDealPaymentSchema.parse>,
  ) {
    return this.service.adminReviewAdvancePayment(user.userId, paymentId, dto);
  }

  @RequirePlatformRoles(...DEAL_ADMIN_ROLES)
  @RequirePermissions(PERMISSIONS.VERIFICATION_REVIEW)
  @Patch('admin/:dealId/settlement/verify')
  adminVerifySettlement(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('dealId', new ParseUUIDPipe()) dealId: string,
    @Body(new ZodValidationPipe(verifyCommissionSettlementSchema))
    dto: ReturnType<typeof verifyCommissionSettlementSchema.parse>,
  ) {
    return this.service.adminVerifyCommissionSettlement(user.userId, dealId, dto);
  }

  @RequirePlatformRoles(...DEAL_ADMIN_ROLES)
  @RequirePermissions(PERMISSIONS.VERIFICATION_REVIEW)
  @Post('admin/:dealId/replace-agent')
  adminReplaceAgent(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('dealId', new ParseUUIDPipe()) dealId: string,
    @Body(new ZodValidationPipe(assignReplacementAgentSchema))
    dto: ReturnType<typeof assignReplacementAgentSchema.parse>,
  ) {
    return this.service.adminReplaceAgent(user.userId, dealId, dto);
  }

  // Deal Room Participant Endpoints
  @Get(':dealId')
  getOne(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('dealId', new ParseUUIDPipe()) dealId: string,
  ) {
    return this.service.getDealRoom(user, dealId);
  }

  @Post(':dealId/proofs/presign')
  presignProof(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('dealId', new ParseUUIDPipe()) dealId: string,
    @Body(new ZodValidationPipe(presignDealProofSchema))
    dto: ReturnType<typeof presignDealProofSchema.parse>,
  ) {
    return this.service.presignDealProof(user, dealId, dto);
  }

  @Post(':dealId/messages')
  postMessage(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('dealId', new ParseUUIDPipe()) dealId: string,
    @Body(new ZodValidationPipe(postDealMessageSchema))
    dto: ReturnType<typeof postDealMessageSchema.parse>,
  ) {
    return this.service.postMessage(user, dealId, dto);
  }

  @Post(':dealId/activities')
  addActivity(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('dealId', new ParseUUIDPipe()) dealId: string,
    @Body(new ZodValidationPipe(postDealActivitySchema))
    dto: ReturnType<typeof postDealActivitySchema.parse>,
  ) {
    return this.service.recordActivity(user, dealId, dto);
  }

  @Post(':dealId/activities/:activityId/acknowledge')
  ackActivity(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('dealId', new ParseUUIDPipe()) dealId: string,
    @Param('activityId', new ParseUUIDPipe()) activityId: string,
  ) {
    return this.service.acknowledgeActivity(user, dealId, activityId);
  }

  @Post(':dealId/terms')
  lockTerms(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('dealId', new ParseUUIDPipe()) dealId: string,
    @Body(new ZodValidationPipe(lockAgreedTermsSchema))
    dto: ReturnType<typeof lockAgreedTermsSchema.parse>,
  ) {
    return this.service.lockAgreedTerms(user, dealId, dto);
  }

  @Post(':dealId/commission-split')
  proposeSplit(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('dealId', new ParseUUIDPipe()) dealId: string,
    @Body(new ZodValidationPipe(proposeCommissionSplitSchema))
    dto: ReturnType<typeof proposeCommissionSplitSchema.parse>,
  ) {
    return this.service.proposeCommissionSplit(user, dealId, dto);
  }

  @Post(':dealId/commission-split/respond')
  respondSplit(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('dealId', new ParseUUIDPipe()) dealId: string,
    @Body(new ZodValidationPipe(respondCommissionSplitSchema))
    dto: ReturnType<typeof respondCommissionSplitSchema.parse>,
  ) {
    return this.service.respondToCommissionSplit(user, dealId, dto);
  }

  @Post(':dealId/advance-payments')
  submitAdvancePayment(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('dealId', new ParseUUIDPipe()) dealId: string,
    @Body(new ZodValidationPipe(submitAdvancePaymentSchema))
    dto: ReturnType<typeof submitAdvancePaymentSchema.parse>,
  ) {
    return this.service.submitAdvancePayment(user, dealId, dto);
  }

  @Post(':dealId/registration/schedule')
  scheduleReg(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('dealId', new ParseUUIDPipe()) dealId: string,
    @Body(new ZodValidationPipe(scheduleRegistrationSchema))
    dto: ReturnType<typeof scheduleRegistrationSchema.parse>,
  ) {
    return this.service.scheduleRegistration(user, dealId, dto);
  }

  @Post(':dealId/registration/delay')
  delayReg(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('dealId', new ParseUUIDPipe()) dealId: string,
    @Body(new ZodValidationPipe(delayRegistrationSchema))
    dto: ReturnType<typeof delayRegistrationSchema.parse>,
  ) {
    return this.service.logRegistrationDelay(user, dealId, dto);
  }

  @Post(':dealId/registration/complete')
  completeReg(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('dealId', new ParseUUIDPipe()) dealId: string,
    @Body(new ZodValidationPipe(completeRegistrationSchema))
    dto: ReturnType<typeof completeRegistrationSchema.parse>,
  ) {
    return this.service.completeRegistration(user, dealId, dto);
  }

  @Post(':dealId/settlement/proof')
  uploadCommissionProof(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('dealId', new ParseUUIDPipe()) dealId: string,
    @Body(new ZodValidationPipe(uploadCommissionBankProofSchema))
    dto: ReturnType<typeof uploadCommissionBankProofSchema.parse>,
  ) {
    return this.service.uploadCommissionBankProof(user, dealId, dto);
  }

  @Post(':dealId/fail')
  failDeal(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('dealId', new ParseUUIDPipe()) dealId: string,
    @Body(new ZodValidationPipe(failDealSchema))
    dto: ReturnType<typeof failDealSchema.parse>,
  ) {
    return this.service.failDealAndReopen(user, dealId, dto);
  }
}

@Module({
  imports: [AgentOnboardingModule, IntegrationsModule, MatchingModule],
  controllers: [DealsController],
  providers: [DealsService],
  exports: [DealsService],
})
export class DealsModule {}
