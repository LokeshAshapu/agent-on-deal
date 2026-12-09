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
  CoreInventoryStatus,
  CoreStage3RequestStatus,
  DisclosureAuditEventType,
  DisclosurePolicyMode,
  DisclosureStage,
  Prisma,
} from '@prisma/client';
import { decideStage3AccessRequestSchema, requestStage3UnlockSchema } from '@aod/validation';
import { AuthenticatedRequestUser, CurrentUser } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.module';
import { RealtimeGateway } from '../realtime/realtime.module';

export interface DisclosureAuditContext {
  actorUserId: string;
  inventoryId?: string | null;
  requirementId?: string | null;
  matchId?: string | null;
  collaborationId?: string | null;
  requestedStage: DisclosureStage;
  effectiveStage: DisclosureStage;
  eventType: DisclosureAuditEventType;
  allowed: boolean;
  reason: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class DisclosureService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async getPolicyStatus() {
    const policy = await this.prisma.disclosurePolicy.upsert({
      where: { policyCode: 'DEFAULT_PLATFORM_POLICY' },
      update: {},
      create: {
        policyCode: 'DEFAULT_PLATFORM_POLICY',
        stage3ApprovedByClient: false,
        activeMode: DisclosurePolicyMode.LOCKED_PENDING_CLIENT_POLICY,
        notes:
          'Complete confidential disclosure (exact address, coordinates, client identity, private documents) remains locked until an approved confirmation policy is authorized.',
      },
    });
    return {
      policyCode: policy.policyCode,
      stage3ApprovedByClient: policy.stage3ApprovedByClient,
      activeMode: policy.activeMode,
      isStage3Locked:
        !policy.stage3ApprovedByClient ||
        policy.activeMode === DisclosurePolicyMode.LOCKED_PENDING_CLIENT_POLICY,
      notes: policy.notes,
      updatedAt: policy.updatedAt,
    };
  }

  async updatePolicyStatus(
    adminUserId: string,
    input: {
      stage3ApprovedByClient: boolean;
      activeMode: DisclosurePolicyMode;
      notes?: string;
    },
  ) {
    const defaultNotes = input.stage3ApprovedByClient
      ? 'Confidential disclosure (exact address, coordinates, client identity, private documents) is authorized upon mutual partner confirmation.'
      : 'Complete confidential disclosure (exact address, coordinates, client identity, private documents) remains locked until an approved confirmation policy is authorized.';

    const policy = await this.prisma.disclosurePolicy.upsert({
      where: { policyCode: 'DEFAULT_PLATFORM_POLICY' },
      update: {
        stage3ApprovedByClient: input.stage3ApprovedByClient,
        activeMode: input.activeMode,
        notes: input.notes?.trim() || defaultNotes,
        updatedByUserId: adminUserId,
      },
      create: {
        policyCode: 'DEFAULT_PLATFORM_POLICY',
        stage3ApprovedByClient: input.stage3ApprovedByClient,
        activeMode: input.activeMode,
        notes: input.notes?.trim() || defaultNotes,
        updatedByUserId: adminUserId,
      },
    });

    return {
      policyCode: policy.policyCode,
      stage3ApprovedByClient: policy.stage3ApprovedByClient,
      activeMode: policy.activeMode,
      isStage3Locked:
        !policy.stage3ApprovedByClient ||
        policy.activeMode === DisclosurePolicyMode.LOCKED_PENDING_CLIENT_POLICY,
      notes: policy.notes,
      updatedAt: policy.updatedAt,
    };
  }

  async recordAuditEvent(ctx: DisclosureAuditContext) {
    return this.prisma.disclosureAuditEvent.create({
      data: {
        actorUserId: ctx.actorUserId,
        inventoryId: ctx.inventoryId ?? null,
        requirementId: ctx.requirementId ?? null,
        matchId: ctx.matchId ?? null,
        collaborationId: ctx.collaborationId ?? null,
        eventType: ctx.eventType,
        requestedStage: ctx.requestedStage,
        effectiveStage: ctx.effectiveStage,
        allowed: ctx.allowed,
        reason: ctx.reason,
        metadataJson: ctx.metadata ? (ctx.metadata as Prisma.InputJsonValue) : undefined,
      },
    });
  }

  async assertStage3UnlockedOrThrow(input: {
    actorUserId: string;
    collaborationId?: string | null;
    inventoryId?: string | null;
    requirementId?: string | null;
    matchId?: string | null;
    eventType?: DisclosureAuditEventType;
  }) {
    const policy = await this.getPolicyStatus();
    if (policy.isStage3Locked) {
      await this.recordAuditEvent({
        actorUserId: input.actorUserId,
        collaborationId: input.collaborationId,
        inventoryId: input.inventoryId,
        requirementId: input.requirementId,
        matchId: input.matchId,
        requestedStage: DisclosureStage.STAGE_3_FULL_DISCLOSURE,
        effectiveStage: input.collaborationId
          ? DisclosureStage.STAGE_2_MATCHED
          : DisclosureStage.STAGE_1_DISCOVERY,
        eventType: input.eventType ?? DisclosureAuditEventType.STAGE3_ACCESS_BLOCKED,
        allowed: false,
        reason: 'LOCKED_PENDING_APPROVED_CONFIRMATION_POLICY',
        metadata: {
          activeMode: policy.activeMode,
          stage3ApprovedByClient: policy.stage3ApprovedByClient,
        },
      });
      throw new ForbiddenException({
        code: 'STAGE3_LOCKED_POLICY_UNAPPROVED',
        message:
          'Confidential full disclosure (exact address, precise coordinates, client identity, and private documents) is strictly locked pending an approved confirmation policy.',
      });
    }
  }

  projectInventoryByStage(
    inventory: {
      id: string;
      title: string;
      slug: string;
      summary: string;
      category: string;
      propertyType: string;
      purpose: string;
      status: string;
      approxAreaLabel: string;
      askingPrice: unknown;
      currency: string;
      bedrooms: number | null;
      bathrooms: number | null;
      builtUpAreaSqFt: unknown;
      carpetAreaSqFt: unknown;
      plotAreaSqFt: unknown;
      facing: string | null;
      furnishing: string | null;
      possessionTimeline: string | null;
      commissionExpectationPct: unknown;
      connectivityHighlights: string[];
      isAvailableForMatching: boolean;
      state?: { id: string; name: string; code: string } | null;
      city?: { id: string; name: string; slug: string } | null;
      locality?: { id: string; name: string; slug: string } | null;
      media?: Array<{
        id: string;
        mediaType: string;
        url: string;
        caption: string | null;
        isRedactedForStage1: boolean;
      }>;
      confidentialDetail?: {
        sellerReferenceLabel?: string | null;
      } | null;
      agent?: {
        id: string;
        fullName: string;
        slug?: string | null;
        email?: string;
        phone?: string | null;
        coreAgentProfile?: {
          displayName: string | null;
          verificationStatus: string;
          approvalStatus?: string;
          showCompanyNamePublicly?: boolean;
          preferredContactChannel?: string;
          primaryCity?: { name: string } | null;
          agencyOrganisation?: { name: string } | null;
        } | null;
      } | null;
    },
    stage: DisclosureStage,
  ) {
    if (stage === DisclosureStage.STAGE_3_FULL_DISCLOSURE) {
      throw new ForbiddenException({
        code: 'STAGE3_LOCKED_POLICY_UNAPPROVED',
        message: 'Full disclosure projection cannot be emitted while confidential details are locked.',
      });
    }

    const baseStage1 = {
      id: inventory.id,
      title: inventory.title,
      slug: inventory.slug,
      summary: inventory.summary,
      category: inventory.category,
      propertyType: inventory.propertyType,
      purpose: inventory.purpose,
      status: inventory.status,
      approxAreaLabel: inventory.approxAreaLabel,
      state: inventory.state ? { id: inventory.state.id, name: inventory.state.name } : null,
      city: inventory.city ? { id: inventory.city.id, name: inventory.city.name } : null,
      locality: inventory.locality
        ? { id: inventory.locality.id, name: inventory.locality.name }
        : null,
      askingPrice: Number(inventory.askingPrice),
      currency: inventory.currency,
      bedrooms: inventory.bedrooms,
      bathrooms: inventory.bathrooms,
      builtUpAreaSqFt: inventory.builtUpAreaSqFt ? Number(inventory.builtUpAreaSqFt) : null,
      carpetAreaSqFt: inventory.carpetAreaSqFt ? Number(inventory.carpetAreaSqFt) : null,
      plotAreaSqFt: inventory.plotAreaSqFt ? Number(inventory.plotAreaSqFt) : null,
      facing: inventory.facing,
      furnishing: inventory.furnishing,
      possessionTimeline: inventory.possessionTimeline,
      connectivityHighlights: inventory.connectivityHighlights ?? [],
      disclosedStage: stage,
      confidentialRedacted: true,
      exactAddressLine: null,
      landmark: null,
      postalCode: null,
      unitNumberOrPlotCode: null,
      latitude: null,
      longitude: null,
      documents: [],
      media: (inventory.media ?? [])
        .filter((m) => stage === DisclosureStage.STAGE_2_MATCHED || !m.isRedactedForStage1)
        .map((m) => ({
          id: m.id,
          mediaType: m.mediaType,
          url: m.url,
          caption: m.caption,
        })),
    };

    if (stage === DisclosureStage.STAGE_1_DISCOVERY) {
      return {
        ...baseStage1,
        agentContactUnlocked: false,
        stage2RequiredForAgentContact: true,
      };
    }

    const agentProfile = inventory.agent?.coreAgentProfile;
    return {
      ...baseStage1,
      commissionExpectationPct: inventory.commissionExpectationPct
        ? Number(inventory.commissionExpectationPct)
        : null,
      sellerReferenceLabel: inventory.confidentialDetail?.sellerReferenceLabel ?? null,
      agentContactUnlocked: true,
      stage3Locked: true,
      stage3LockedReason: 'LOCKED_PENDING_APPROVED_CONFIRMATION_POLICY',
      collaboratingAgent: inventory.agent
        ? {
            id: inventory.agent.id,
            fullName: agentProfile?.displayName || inventory.agent.fullName,
            slug: inventory.agent.slug,
            email: inventory.agent.email,
            phone: inventory.agent.phone,
            preferredContactChannel: agentProfile?.preferredContactChannel ?? 'IN_APP',
            verificationStatus: agentProfile?.verificationStatus ?? 'UNVERIFIED',
            approvalStatus: agentProfile?.approvalStatus ?? 'PENDING',
            primaryCityName: agentProfile?.primaryCity?.name ?? null,
            agencyName: agentProfile?.showCompanyNamePublicly
              ? agentProfile.agencyOrganisation?.name ?? null
              : null,
          }
        : null,
    };
  }

  projectRequirementByStage(
    req: {
      id: string;
      title: string;
      summary: string;
      category: string;
      propertyType: string;
      purpose: string;
      status: string;
      budgetMin: unknown;
      budgetMax: unknown;
      currency: string;
      minAreaSqFt: unknown;
      maxAreaSqFt: unknown;
      minBedrooms: number | null;
      preferredFacing: string | null;
      furnishingPreference: string | null;
      urgencyLabel: string | null;
      additionalPreferences: string | null;
      city?: { id: string; name: string } | null;
      preferredLocalities?: Array<{ locality: { id: string; name: string } }>;
      agent?: {
        id: string;
        fullName: string;
        slug?: string | null;
        email?: string;
        phone?: string | null;
        coreAgentProfile?: {
          displayName: string | null;
          verificationStatus: string;
          approvalStatus?: string;
          showCompanyNamePublicly?: boolean;
          preferredContactChannel?: string;
          agencyOrganisation?: { name: string } | null;
        } | null;
      } | null;
    },
    stage: DisclosureStage,
  ) {
    if (stage === DisclosureStage.STAGE_3_FULL_DISCLOSURE) {
      throw new ForbiddenException({
        code: 'STAGE3_LOCKED_POLICY_UNAPPROVED',
        message: 'Buyer identity cannot be disclosed while confidential policy is locked.',
      });
    }

    const baseStage1 = {
      id: req.id,
      title: req.title,
      summary: req.summary,
      category: req.category,
      propertyType: req.propertyType,
      purpose: req.purpose,
      status: req.status,
      city: req.city ? { id: req.city.id, name: req.city.name } : null,
      preferredLocalities: (req.preferredLocalities ?? []).map((l) => l.locality),
      budgetMin: Number(req.budgetMin),
      budgetMax: Number(req.budgetMax),
      currency: req.currency,
      minAreaSqFt: req.minAreaSqFt ? Number(req.minAreaSqFt) : null,
      maxAreaSqFt: req.maxAreaSqFt ? Number(req.maxAreaSqFt) : null,
      minBedrooms: req.minBedrooms,
      preferredFacing: req.preferredFacing,
      furnishingPreference: req.furnishingPreference,
      urgencyLabel: req.urgencyLabel,
      additionalPreferences: req.additionalPreferences,
      disclosedStage: stage,
      buyerIdentityRedacted: true,
    };

    if (stage === DisclosureStage.STAGE_1_DISCOVERY) {
      return {
        ...baseStage1,
        agentContactUnlocked: false,
      };
    }

    const agentProfile = req.agent?.coreAgentProfile;
    return {
      ...baseStage1,
      agentContactUnlocked: true,
      stage3Locked: true,
      stage3LockedReason: 'LOCKED_PENDING_APPROVED_CONFIRMATION_POLICY',
      collaboratingAgent: req.agent
        ? {
            id: req.agent.id,
            fullName: agentProfile?.displayName || req.agent.fullName,
            slug: req.agent.slug,
            email: req.agent.email,
            phone: req.agent.phone,
            preferredContactChannel: agentProfile?.preferredContactChannel ?? 'IN_APP',
            verificationStatus: agentProfile?.verificationStatus ?? 'UNVERIFIED',
            approvalStatus: agentProfile?.approvalStatus ?? 'PENDING',
            agencyName: agentProfile?.showCompanyNamePublicly
              ? agentProfile.agencyOrganisation?.name ?? null
              : null,
          }
        : null,
    };
  }

  async getCollaborationDisclosureView(actorUserId: string, collaborationId: string) {
    const policy = await this.getPolicyStatus();
    const collab = await this.prisma.coreCollaboration.findUnique({
      where: { id: collaborationId },
      include: {
        disclosureGrants: {
          where: {
            grantedToUserId: actorUserId,
            isActive: true,
            revokedAt: null,
          },
        },
        stage3Requests: {
          orderBy: { createdAt: 'desc' },
          include: {
            requestedBy: { select: { id: true, fullName: true } },
            approvingAgent: { select: { id: true, fullName: true } },
          },
        },
        match: {
          include: {
            inventory: {
              include: {
                state: true,
                city: true,
                locality: true,
                media: { orderBy: { sortOrder: 'asc' } },
                documents: {
                  select: {
                    id: true,
                    documentType: true,
                    fileName: true,
                    contentType: true,
                    sizeBytes: true,
                    isStage3Only: true,
                  },
                },
                confidentialDetail: true,
                agent: {
                  select: {
                    id: true,
                    fullName: true,
                    slug: true,
                    email: true,
                    phone: true,
                    coreAgentProfile: {
                      include: {
                        primaryCity: { select: { name: true } },
                        agencyOrganisation: { select: { name: true } },
                      },
                    },
                  },
                },
              },
            },
            requirement: {
              include: {
                city: true,
                preferredLocalities: { include: { locality: { select: { id: true, name: true } } } },
                agent: {
                  select: {
                    id: true,
                    fullName: true,
                    slug: true,
                    email: true,
                    phone: true,
                    coreAgentProfile: {
                      include: { agencyOrganisation: { select: { name: true } } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!collab) {
      throw new NotFoundException('Collaboration not found');
    }

    const isParticipant =
      collab.inventoryAgentUserId === actorUserId ||
      collab.requirementAgentUserId === actorUserId;
    if (!isParticipant) {
      await this.recordAuditEvent({
        actorUserId,
        collaborationId: collab.id,
        inventoryId: collab.match.inventoryId,
        requirementId: collab.match.requirementId,
        matchId: collab.matchId,
        requestedStage: DisclosureStage.STAGE_2_MATCHED,
        effectiveStage: DisclosureStage.STAGE_1_DISCOVERY,
        eventType: DisclosureAuditEventType.STAGE2_DATA_ACCESSED,
        allowed: false,
        reason: 'NON_PARTICIPANT_IDOR_BLOCKED',
      });
      throw new ForbiddenException('You are not a participant in this collaboration');
    }

    if (
      collab.match.inventory.status !== CoreInventoryStatus.OPEN_FOR_MATCHING &&
      collab.match.inventory.status !== CoreInventoryStatus.VERIFIED
    ) {
      throw new ForbiddenException(
        'This property mandate is currently paused or unavailable by platform moderation.',
      );
    }

    const now = new Date();
    const hasStage2Grant = collab.disclosureGrants.some(
      (g) => g.stage === DisclosureStage.STAGE_2_MATCHED && (!g.expiresAt || g.expiresAt > now),
    );
    const hasStage3Grant =
      !policy.isStage3Locked &&
      (collab.disclosureGrants.some(
        (g) =>
          g.stage === DisclosureStage.STAGE_3_FULL_DISCLOSURE && (!g.expiresAt || g.expiresAt > now),
      ) ||
        collab.stage3Requests.some((r) => r.status === CoreStage3RequestStatus.SELLER_APPROVED));

    const effectiveStage = hasStage3Grant
      ? DisclosureStage.STAGE_3_FULL_DISCLOSURE
      : hasStage2Grant
        ? DisclosureStage.STAGE_2_MATCHED
        : DisclosureStage.STAGE_1_DISCOVERY;

    await this.recordAuditEvent({
      actorUserId,
      collaborationId: collab.id,
      inventoryId: collab.match.inventoryId,
      requirementId: collab.match.requirementId,
      matchId: collab.matchId,
      requestedStage: hasStage3Grant
        ? DisclosureStage.STAGE_3_FULL_DISCLOSURE
        : DisclosureStage.STAGE_2_MATCHED,
      effectiveStage,
      eventType: DisclosureAuditEventType.STAGE2_DATA_ACCESSED,
      allowed: hasStage2Grant,
      reason: hasStage3Grant
        ? 'ACTIVE_STAGE3_APPROVED_GRANT'
        : hasStage2Grant
          ? 'ACTIVE_STAGE2_GRANT'
          : 'STAGE2_GRANT_NOT_FOUND',
    });

    const baseInventory = this.projectInventoryByStage(
      collab.match.inventory,
      hasStage2Grant ? DisclosureStage.STAGE_2_MATCHED : DisclosureStage.STAGE_1_DISCOVERY,
    );
    const confidential = collab.match.inventory.confidentialDetail;
    const projectedInventory = hasStage3Grant
      ? {
          ...baseInventory,
          disclosedStage: DisclosureStage.STAGE_3_FULL_DISCLOSURE,
          confidentialRedacted: false,
          stage3Locked: false,
          exactAddressLine: confidential?.exactAddressLine ?? null,
          landmark: confidential?.landmark ?? null,
          postalCode: confidential?.postalCode ?? null,
          unitNumberOrPlotCode: confidential?.unitNumberOrPlotCode ?? null,
          latitude: confidential?.latitude ?? null,
          longitude: confidential?.longitude ?? null,
          documents: collab.match.inventory.documents ?? [],
        }
      : baseInventory;

    const pendingRequestExists = collab.stage3Requests.some(
      (r) => r.status === CoreStage3RequestStatus.PENDING_SELLER_APPROVAL,
    );

    return {
      collaborationId: collab.id,
      status: collab.status,
      effectiveStage,
      stage3Locked: !hasStage3Grant,
      stage3Policy: policy,
      isSellerAgent: collab.inventoryAgentUserId === actorUserId,
      isBuyerAgent: collab.requirementAgentUserId === actorUserId,
      canSubmitStage3Request:
        collab.requirementAgentUserId === actorUserId && !hasStage3Grant && !pendingRequestExists,
      canDecideStage3Requests:
        collab.inventoryAgentUserId === actorUserId && pendingRequestExists,
      stage3Requests: collab.stage3Requests,
      inventory: projectedInventory,
      requirement: this.projectRequirementByStage(
        collab.match.requirement,
        hasStage2Grant ? DisclosureStage.STAGE_2_MATCHED : DisclosureStage.STAGE_1_DISCOVERY,
      ),
    };
  }

  async submitStage3AccessRequest(
    actorUserId: string,
    collaborationId: string,
    dto: ReturnType<typeof requestStage3UnlockSchema.parse>,
  ) {
    const collab = await this.prisma.coreCollaboration.findUnique({
      where: { id: collaborationId },
      include: {
        match: { include: { inventory: { select: { status: true } } } },
        stage3Requests: true,
      },
    });
    if (!collab) {
      throw new NotFoundException('Collaboration not found');
    }
    if (
      collab.match.inventory.status !== CoreInventoryStatus.OPEN_FOR_MATCHING &&
      collab.match.inventory.status !== CoreInventoryStatus.VERIFIED
    ) {
      throw new ForbiddenException(
        'This property mandate is currently paused or unavailable by platform moderation.',
      );
    }
    if (
      collab.inventoryAgentUserId !== actorUserId &&
      collab.requirementAgentUserId !== actorUserId
    ) {
      throw new ForbiddenException('Only collaboration participants may submit a full disclosure request');
    }
    if (collab.requirementAgentUserId !== actorUserId) {
      throw new ForbiddenException(
        'Only the buying requirement agent may request full confidential property disclosure',
      );
    }
    const existingPending = collab.stage3Requests.find(
      (r) => r.status === CoreStage3RequestStatus.PENDING_SELLER_APPROVAL,
    );
    if (existingPending) {
      throw new ConflictException({
        code: 'STAGE3_REQUEST_PENDING',
        message: 'A confidential access request is already awaiting the selling agent approval decision.',
      });
    }

    const policy = await this.getPolicyStatus();
    const created = await this.prisma.coreStage3AccessRequest.create({
      data: {
        collaborationId: collab.id,
        requestedByUserId: actorUserId,
        approvingAgentUserId: collab.inventoryAgentUserId,
        status: CoreStage3RequestStatus.PENDING_SELLER_APPROVAL,
        requestNote: dto.confirmationNote ?? null,
        policyBlockedSnapshot: policy.isStage3Locked,
      },
      include: {
        requestedBy: { select: { id: true, fullName: true } },
        approvingAgent: { select: { id: true, fullName: true } },
      },
    });

    await this.recordAuditEvent({
      actorUserId,
      collaborationId: collab.id,
      inventoryId: collab.match.inventoryId,
      requirementId: collab.match.requirementId,
      matchId: collab.matchId,
      requestedStage: DisclosureStage.STAGE_3_FULL_DISCLOSURE,
      effectiveStage: DisclosureStage.STAGE_2_MATCHED,
      eventType: DisclosureAuditEventType.STAGE3_ACCESS_REQUESTED,
      allowed: true,
      reason: 'BUYING_AGENT_REQUESTED_SELLER_APPROVAL',
      metadata: { requestId: created.id, policyLocked: policy.isStage3Locked },
    });

    await this.notifications.notifyUser({
      userId: collab.inventoryAgentUserId,
      title: 'Confidential Property Disclosure Access Request',
      body: 'Your collaborating buying agent requested access to confidential property details. Review and accept or reject.',
      category: 'CORE_STAGE3_REQUEST',
      actionUrl: `/collaborations/${collab.id}`,
    });

    try {
      this.realtime.emitToUser(collab.inventoryAgentUserId, 'core:match:updated', {
        collaborationId: collab.id,
        type: 'STAGE3_REQUEST_CREATED',
      });
    } catch {
      // Best-effort realtime notification
    }

    return created;
  }

  async decideStage3AccessRequest(
    actorUserId: string,
    requestId: string,
    dto: ReturnType<typeof decideStage3AccessRequestSchema.parse>,
  ) {
    const req = await this.prisma.coreStage3AccessRequest.findUnique({
      where: { id: requestId },
      include: { collaboration: { include: { match: true } } },
    });
    if (!req) {
      throw new NotFoundException('Confidential access request not found');
    }
    if (req.approvingAgentUserId !== actorUserId) {
      throw new ForbiddenException('Only the selling property agent can approve or reject confidential access');
    }
    if (req.status !== CoreStage3RequestStatus.PENDING_SELLER_APPROVAL) {
      throw new BadRequestException({
        code: 'STAGE3_REQUEST_ALREADY_DECIDED',
        message: `Confidential access request is already ${req.status}`,
      });
    }

    const policy = await this.getPolicyStatus();
    const nextStatus =
      dto.decision === 'APPROVE'
        ? CoreStage3RequestStatus.SELLER_APPROVED
        : CoreStage3RequestStatus.SELLER_REJECTED;

    const updated = await this.prisma.$transaction(async (tx) => {
      const claim = await tx.coreStage3AccessRequest.updateMany({
        where: { id: req.id, status: CoreStage3RequestStatus.PENDING_SELLER_APPROVAL },
        data: {
          status: nextStatus,
          decisionNote: dto.decisionNote,
          decidedAt: new Date(),
        },
      });
      if (claim.count === 0) {
        throw new ConflictException('Confidential access request was already decided concurrently');
      }

      if (dto.decision === 'APPROVE' && !policy.isStage3Locked) {
        await tx.disclosureGrant.create({
          data: {
            collaborationId: req.collaborationId,
            stage: DisclosureStage.STAGE_3_FULL_DISCLOSURE,
            grantedToUserId: req.requestedByUserId,
            grantedByUserId: actorUserId,
            isActive: true,
            policySnapshot: `SELLER_AND_POLICY_APPROVED:${policy.activeMode}`,
          },
        });
        await tx.coreCollaboration.update({
          where: { id: req.collaborationId },
          data: {
            currentDisclosureStage: DisclosureStage.STAGE_3_FULL_DISCLOSURE,
            stage3LockedReason: 'UNLOCKED_BY_SELLER_AND_APPROVED_POLICY',
          },
        });
      }

      return tx.coreStage3AccessRequest.findUnique({
        where: { id: req.id },
        include: {
          requestedBy: { select: { id: true, fullName: true } },
          approvingAgent: { select: { id: true, fullName: true } },
        },
      });
    });

    await this.recordAuditEvent({
      actorUserId,
      collaborationId: req.collaborationId,
      inventoryId: req.collaboration.match.inventoryId,
      requirementId: req.collaboration.match.requirementId,
      matchId: req.collaboration.matchId,
      requestedStage: DisclosureStage.STAGE_3_FULL_DISCLOSURE,
      effectiveStage:
        dto.decision === 'APPROVE' && !policy.isStage3Locked
          ? DisclosureStage.STAGE_3_FULL_DISCLOSURE
          : DisclosureStage.STAGE_2_MATCHED,
      eventType:
        dto.decision === 'APPROVE'
          ? DisclosureAuditEventType.STAGE3_ACCESS_APPROVED
          : DisclosureAuditEventType.STAGE3_ACCESS_REJECTED,
      allowed: dto.decision === 'APPROVE' && !policy.isStage3Locked,
      reason:
        dto.decision === 'APPROVE'
          ? policy.isStage3Locked
            ? 'SELLER_APPROVED_BUT_POLICY_REMAINS_LOCKED'
            : 'SELLER_AND_POLICY_APPROVED_STAGE3_UNLOCK'
          : 'SELLER_REJECTED_STAGE3_ACCESS',
      metadata: { requestId: req.id, decisionNote: dto.decisionNote, policyLocked: policy.isStage3Locked },
    });

    await this.notifications.notifyUser({
      userId: req.requestedByUserId,
      title:
        dto.decision === 'APPROVE'
          ? policy.isStage3Locked
            ? 'Full Disclosure Request Recorded (Policy Still Locked)'
            : 'Confidential Property Details Approved'
          : 'Confidential Property Access Request Declined',
      body:
        dto.decision === 'APPROVE' && policy.isStage3Locked
          ? 'The selling agent approved your request, however confidential fields remain locked because platform confirmation policy is unapproved.'
          : dto.decisionNote,
      category: 'CORE_STAGE3_DECISION',
      actionUrl: `/collaborations/${req.collaborationId}`,
    });

    try {
      this.realtime.emitToUser(req.requestedByUserId, 'core:match:updated', {
        collaborationId: req.collaborationId,
        type: 'STAGE3_REQUEST_DECIDED',
        status: nextStatus,
      });
    } catch {
      // Best-effort realtime notification
    }

    return { request: updated, stage3Unlocked: dto.decision === 'APPROVE' && !policy.isStage3Locked };
  }

  async requestStage3Unlock(
    actorUserId: string,
    collaborationId: string,
    dto: ReturnType<typeof requestStage3UnlockSchema.parse>,
  ) {
    const collab = await this.prisma.coreCollaboration.findUnique({
      where: { id: collaborationId },
      include: { match: true },
    });
    if (!collab) {
      throw new NotFoundException('Collaboration not found');
    }
    if (
      collab.inventoryAgentUserId !== actorUserId &&
      collab.requirementAgentUserId !== actorUserId
    ) {
      throw new ForbiddenException('Only collaboration participants can query disclosure status');
    }

    await this.assertStage3UnlockedOrThrow({
      actorUserId,
      collaborationId: collab.id,
      inventoryId: collab.match.inventoryId,
      requirementId: collab.match.requirementId,
      matchId: collab.matchId,
      eventType: DisclosureAuditEventType.STAGE3_GRANT_BLOCKED,
    });

    return { unlocked: false, note: dto.confirmationNote ?? null };
  }

  async listMyAuditLogs(actorUserId: string) {
    return this.prisma.disclosureAuditEvent.findMany({
      where: { actorUserId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}

@ApiTags('core-disclosure')
@ApiBearerAuth()
@Controller('core/disclosure')
export class DisclosureController {
  constructor(private readonly disclosure: DisclosureService) {}

  @Get('policy')
  getPolicy() {
    return this.disclosure.getPolicyStatus();
  }

  @Get('collaborations/:collaborationId')
  getCollaborationView(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('collaborationId', ParseUUIDPipe) collaborationId: string,
  ) {
    return this.disclosure.getCollaborationDisclosureView(user.userId, collaborationId);
  }

  @Post('collaborations/:collaborationId/stage3-request')
  requestStage3(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('collaborationId', ParseUUIDPipe) collaborationId: string,
    @Body(new ZodValidationPipe(requestStage3UnlockSchema))
    dto: ReturnType<typeof requestStage3UnlockSchema.parse>,
  ) {
    return this.disclosure.requestStage3Unlock(user.userId, collaborationId, dto);
  }

  @Post('collaborations/:collaborationId/stage3-access-requests')
  submitStage3AccessRequest(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('collaborationId', ParseUUIDPipe) collaborationId: string,
    @Body(new ZodValidationPipe(requestStage3UnlockSchema))
    dto: ReturnType<typeof requestStage3UnlockSchema.parse>,
  ) {
    return this.disclosure.submitStage3AccessRequest(user.userId, collaborationId, dto);
  }

  @Post('stage3-requests/:requestId/decide')
  decideStage3AccessRequest(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body(new ZodValidationPipe(decideStage3AccessRequestSchema))
    dto: ReturnType<typeof decideStage3AccessRequestSchema.parse>,
  ) {
    return this.disclosure.decideStage3AccessRequest(user.userId, requestId, dto);
  }

  @Get('audit-logs/mine')
  listMyLogs(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.disclosure.listMyAuditLogs(user.userId);
  }
}

@Module({
  controllers: [DisclosureController],
  providers: [DisclosureService],
  exports: [DisclosureService],
})
export class DisclosureModule {}
