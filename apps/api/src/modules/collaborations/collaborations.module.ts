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
  OnModuleDestroy,
  OnModuleInit,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CoreCollaborationStatus,
  CoreInventoryStatus,
  CoreMatchStatus,
  CoreRequirementStatus,
  DisclosureAuditEventType,
  DisclosureStage,
} from '@prisma/client';
import { cancelCoreMatchSchema, respondCoreCollaborationSchema } from '@aod/validation';
import { AuditService } from '../../common/audit/audit.module';
import { AuthenticatedRequestUser, CurrentUser } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AgentsModule, AgentsService } from '../agents/agents.module';
import { CoreMatchingModule, CoreMatchingService } from '../core-matching/core-matching.module';
import { DisclosureModule, DisclosureService } from '../disclosure/disclosure.module';
import { NotificationsService } from '../notifications/notifications.module';
import { RealtimeGateway } from '../realtime/realtime.module';

interface CollaborationInterestState {
  invInterestedAt?: string | null;
  reqInterestedAt?: string | null;
  interestExpiresAt?: string | null;
  dealConfirmedAt?: string | null;
}

function addBusinessDays(start: Date, businessDays: number): Date {
  const result = new Date(start.getTime());
  let added = 0;
  while (added < businessDays) {
    result.setDate(result.getDate() + 1);
    const day = result.getDay();
    if (day !== 0 && day !== 6) {
      added += 1;
    }
  }
  return result;
}

function parseInterestState(raw?: string | null): CollaborationInterestState {
  if (!raw || !raw.startsWith('{')) return {};
  try {
    const parsed = JSON.parse(raw) as CollaborationInterestState;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

@Injectable()
export class CollaborationsService implements OnModuleInit, OnModuleDestroy {
  private expiryTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly agents: AgentsService,
    private readonly disclosure: DisclosureService,
    private readonly matching: CoreMatchingService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeGateway,
  ) {}

  onModuleInit() {
    this.expiryTimer = setInterval(() => {
      void this.processExpiredInterestMatches().catch(() => null);
    }, 15 * 60 * 1000);
    if (typeof this.expiryTimer.unref === 'function') {
      this.expiryTimer.unref();
    }
  }

  onModuleDestroy() {
    if (this.expiryTimer) {
      clearInterval(this.expiryTimer);
      this.expiryTimer = null;
    }
  }

  async processExpiredInterestMatches() {
    const now = new Date();
    const activeCollabs = await this.prisma.coreCollaboration.findMany({
      where: {
        status: CoreCollaborationStatus.ACTIVE,
        match: { status: CoreMatchStatus.STAGE2_ACCEPTED },
      },
      include: {
        match: {
          include: {
            inventory: { select: { id: true, approxAreaLabel: true } },
            inventoryAgent: { select: { id: true, fullName: true, email: true } },
            requirementAgent: { select: { id: true, fullName: true, email: true } },
          },
        },
        conversations: { select: { id: true }, take: 1 },
      },
      take: 50,
    });

    for (const collab of activeCollabs) {
      const state = parseInterestState(collab.stage3LockedReason);
      const hasInv = Boolean(state.invInterestedAt);
      const hasReq = Boolean(state.reqInterestedAt);
      if (hasInv === hasReq || !state.interestExpiresAt) continue;

      const deadline = new Date(state.interestExpiresAt);
      if (Number.isNaN(deadline.getTime()) || deadline > now) continue;

      const actorForMsg = hasInv ? collab.inventoryAgentUserId : collab.requirementAgentUserId;

      await this.prisma.$transaction(async (tx) => {
        await tx.coreMatch.update({
          where: { id: collab.matchId },
          data: {
            status: CoreMatchStatus.EXPIRED,
            expiredAt: now,
            responseNote: 'Partner did not confirm interest within 2 business days — moved to next match',
          },
        });
        await tx.coreCollaboration.update({
          where: { id: collab.id },
          data: {
            status: CoreCollaborationStatus.CANCELLED,
          },
        });
        const convId = collab.conversations[0]?.id;
        if (convId) {
          await tx.coreMessage.create({
            data: {
              conversationId: convId,
              senderUserId: actorForMsg,
              body: '[Auto-Expired · 2 Business Days Elapsed] Partner did not confirm interest within 2 business days. This match has been closed and both agents are automatically being paired with the next compatible match.',
            },
          });
        }
      });

      await Promise.all([
        this.notifications.notifyUser({
          userId: collab.inventoryAgentUserId,
          title: 'Match Moved to Next Agent (2 Business Days Elapsed)',
          body: 'Interest was not confirmed by both partners within 2 business days. The system is matching you with another agent.',
          category: 'CORE_AUTO_REMATCH',
          actionUrl: '/matches',
        }),
        this.notifications.notifyUser({
          userId: collab.requirementAgentUserId,
          title: 'Match Moved to Next Agent (2 Business Days Elapsed)',
          body: 'Interest was not confirmed by both partners within 2 business days. The system is matching you with another agent.',
          category: 'CORE_AUTO_REMATCH',
          actionUrl: '/matches',
        }),
        this.notifications.sendMatchEmail({
          userId: collab.inventoryAgentUserId,
          toEmail: collab.match.inventoryAgent.email,
          subject: 'Agent On Deal: Match Automatically Moved to Next Agent',
          text: `Hi ${collab.match.inventoryAgent.fullName},\n\nYour matched deal in ${collab.match.inventory.approxAreaLabel} did not receive mutual confirmation within 2 business days. Our system has automatically closed it and is matching you with the next available partner.`,
        }),
        this.notifications.sendMatchEmail({
          userId: collab.requirementAgentUserId,
          toEmail: collab.match.requirementAgent.email,
          subject: 'Agent On Deal: Match Automatically Moved to Next Agent',
          text: `Hi ${collab.match.requirementAgent.fullName},\n\nYour matched deal in ${collab.match.inventory.approxAreaLabel} did not receive mutual confirmation within 2 business days. Our system has automatically closed it and is matching you with the next available partner.`,
        }),
      ]);

      await Promise.all([
        this.matching.autoMatchForInventory(collab.match.inventoryId).catch(() => null),
        this.matching.autoMatchForRequirement(collab.match.requirementId).catch(() => null),
      ]);
    }
  }

  async listMine(userId: string) {
    await this.agents.ensureAgentProfile(userId);
    await this.processExpiredInterestMatches().catch(() => null);
    const now = new Date();
    await this.prisma.coreMatch.updateMany({
      where: {
        status: CoreMatchStatus.REQUESTED,
        expiresAt: { lt: now },
        OR: [{ inventoryAgentUserId: userId }, { requirementAgentUserId: userId }],
      },
      data: {
        status: CoreMatchStatus.EXPIRED,
        expiredAt: now,
      },
    });
    const [matches, collaborations] = await Promise.all([
      this.prisma.coreMatch.findMany({
        where: {
          OR: [{ inventoryAgentUserId: userId }, { requirementAgentUserId: userId }],
        },
        orderBy: { updatedAt: 'desc' },
        include: {
          inventory: {
            include: {
              state: true,
              city: true,
              locality: true,
              media: { orderBy: { sortOrder: 'asc' } },
              confidentialDetail: { select: { sellerReferenceLabel: true } },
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
          collaboration: {
            select: {
              id: true,
              status: true,
              currentDisclosureStage: true,
              stage3LockedReason: true,
            },
          },
        },
      }),
      this.prisma.coreCollaboration.findMany({
        where: {
          OR: [{ inventoryAgentUserId: userId }, { requirementAgentUserId: userId }],
        },
        orderBy: { updatedAt: 'desc' },
        include: {
          conversations: { select: { id: true, lastMessageAt: true } },
        },
      }),
    ]);

    return {
      matches: matches.map((m) => {
        const stage =
          m.status === CoreMatchStatus.STAGE2_ACCEPTED
            ? DisclosureStage.STAGE_2_MATCHED
            : DisclosureStage.STAGE_1_DISCOVERY;
        return {
          id: m.id,
          status: m.status,
          matchScore: m.matchScore,
          matchReasons: m.matchReasonsJson,
          currentDisclosureStage: m.currentDisclosureStage,
          requestedByUserId: m.requestedByUserId,
          requestedAt: m.requestedAt,
          expiresAt: m.expiresAt,
          expiredAt: m.expiredAt,
          cancelledAt: m.cancelledAt,
          awaitingMyResponse:
            m.status === CoreMatchStatus.REQUESTED && m.requestedByUserId !== userId,
          canCancelRequest:
            m.status === CoreMatchStatus.REQUESTED && m.requestedByUserId === userId,
          interestState: (() => {
            const state = parseInterestState(m.collaboration?.stage3LockedReason);
            const isInvAgent = m.inventoryAgentUserId === userId;
            return {
              myInterestedAt: isInvAgent ? state.invInterestedAt ?? null : state.reqInterestedAt ?? null,
              partnerInterestedAt: isInvAgent ? state.reqInterestedAt ?? null : state.invInterestedAt ?? null,
              interestExpiresAt: state.interestExpiresAt ?? null,
              dealConfirmedAt: state.dealConfirmedAt ?? null,
            };
          })(),
          collaboration: m.collaboration,
          inventory:
            m.inventoryAgentUserId === userId
              ? this.disclosure.projectInventoryByStage(m.inventory, stage)
              : {
                  id: m.inventory.id,
                  title: 'Matched Property Mandate',
                  summary: 'Private partner property mandate matched by the internal system.',
                  approxAreaLabel: m.inventory.approxAreaLabel,
                  category: m.inventory.category,
                  propertyType: m.inventory.propertyType,
                  purpose: m.inventory.purpose,
                  currency: m.inventory.currency,
                  askingPrice: null,
                  media: [],
                },
          requirement:
            m.requirementAgentUserId === userId
              ? this.disclosure.projectRequirementByStage(m.requirement, stage)
              : {
                  id: m.requirement.id,
                  title: 'Matched Buyer Requirement',
                  summary: 'Private partner buyer brief matched by the internal system.',
                  category: m.requirement.category,
                  propertyType: m.requirement.propertyType,
                  purpose: m.requirement.purpose,
                  currency: m.requirement.currency,
                  budgetMin: null,
                  budgetMax: null,
                },
        };
      }),
      collaborations,
    };
  }

  async respondToMatch(
    userId: string,
    matchId: string,
    dto: ReturnType<typeof respondCoreCollaborationSchema.parse>,
  ) {
    await this.agents.assertApprovedActiveAgent(userId);
    const match = await this.prisma.coreMatch.findUnique({
      where: { id: matchId },
      include: { inventory: { select: { status: true } } },
    });
    if (!match) throw new NotFoundException('Match request not found');

    const isParticipant =
      match.inventoryAgentUserId === userId || match.requirementAgentUserId === userId;
    if (!isParticipant) {
      throw new ForbiddenException('You are not part of this match request');
    }
    if (match.status !== CoreMatchStatus.REQUESTED) {
      throw new BadRequestException({
        code: 'MATCH_NOT_PENDING',
        message: `Match is already in ${match.status} state`,
      });
    }
    if (match.requestedByUserId === userId) {
      throw new ForbiddenException({
        code: 'COUNTERPART_RESPONSE_REQUIRED',
        message: 'Only the receiving counterpart agent can accept or decline this match request',
      });
    }

    const counterpartUserId =
      userId === match.inventoryAgentUserId
        ? match.requirementAgentUserId
        : match.inventoryAgentUserId;

    const now = new Date();
    if (match.expiresAt && match.expiresAt < now) {
      await this.prisma.coreMatch.updateMany({
        where: { id: match.id, status: CoreMatchStatus.REQUESTED },
        data: { status: CoreMatchStatus.EXPIRED, expiredAt: now },
      });
      await this.audit.log({
        actorUserId: userId,
        action: 'CORE_MATCH_EXPIRED',
        resourceType: 'CORE_MATCH',
        resourceId: match.id,
        metadata: { expiresAt: match.expiresAt },
      });
      throw new BadRequestException({
        code: 'MATCH_EXPIRED',
        message: 'The response window for this collaboration match has expired.',
      });
    }

    if (dto.decision === 'DECLINE') {
      const claim = await this.prisma.coreMatch.updateMany({
        where: { id: match.id, status: CoreMatchStatus.REQUESTED },
        data: {
          status: CoreMatchStatus.DECLINED,
          declinedAt: now,
          responseNote: dto.note ?? null,
        },
      });
      if (claim.count === 0) {
        throw new ConflictException('Match status was updated concurrently');
      }
      const declined = await this.prisma.coreMatch.findUnique({ where: { id: match.id } });
      await this.audit.log({
        actorUserId: userId,
        action: 'CORE_MATCH_DECLINED',
        resourceType: 'CORE_MATCH',
        resourceId: match.id,
        metadata: { note: dto.note ?? null },
      });
      await this.notifications.notifyUser({
        userId: counterpartUserId,
        title: 'Collaboration Match Declined',
        body: 'The counterpart agent declined this collaboration match request.',
        category: 'CORE_MATCH_DECLINED',
        actionUrl: '/matches?tab=collaborations',
      });
      try {
        this.realtime.emitToUser(counterpartUserId, 'core:match:updated', {
          matchId: match.id,
          status: CoreMatchStatus.DECLINED,
        });
      } catch {
        // Best-effort realtime notification
      }
      return { match: declined, collaboration: null };
    }

    if (dto.decision === 'ACCEPT') {
      if (
        match.inventory.status !== CoreInventoryStatus.OPEN_FOR_MATCHING &&
        match.inventory.status !== CoreInventoryStatus.VERIFIED
      ) {
        throw new BadRequestException(
          'Cannot accept match because this property mandate is currently paused or unavailable.',
        );
      }
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const claim = await tx.coreMatch.updateMany({
        where: { id: match.id, status: CoreMatchStatus.REQUESTED },
        data: {
          status: CoreMatchStatus.STAGE2_ACCEPTED,
          currentDisclosureStage: DisclosureStage.STAGE_2_MATCHED,
          acceptedAt: now,
          responseNote: dto.note ?? null,
        },
      });
      if (claim.count === 0) {
        throw new ConflictException('Match status was updated concurrently');
      }
      const updatedMatch = await tx.coreMatch.findUniqueOrThrow({ where: { id: match.id } });

      const collab = await tx.coreCollaboration.upsert({
        where: { matchId: match.id },
        update: {
          status: CoreCollaborationStatus.ACTIVE,
          currentDisclosureStage: DisclosureStage.STAGE_2_MATCHED,
        },
        create: {
          matchId: match.id,
          inventoryAgentUserId: match.inventoryAgentUserId,
          requirementAgentUserId: match.requirementAgentUserId,
          status: CoreCollaborationStatus.ACTIVE,
          currentDisclosureStage: DisclosureStage.STAGE_2_MATCHED,
          stage3LockedReason: 'LOCKED_PENDING_APPROVED_CONFIRMATION_POLICY',
        },
      });

      for (const granteeUserId of [match.inventoryAgentUserId, match.requirementAgentUserId]) {
        const existingGrant = await tx.disclosureGrant.findFirst({
          where: {
            collaborationId: collab.id,
            grantedToUserId: granteeUserId,
            stage: DisclosureStage.STAGE_2_MATCHED,
            isActive: true,
          },
        });
        if (!existingGrant) {
          await tx.disclosureGrant.create({
            data: {
              collaborationId: collab.id,
              stage: DisclosureStage.STAGE_2_MATCHED,
              grantedToUserId: granteeUserId,
              grantedByUserId: userId,
              isActive: true,
              policySnapshot: 'STAGE_2_AGENT_CONTACT_AND_BASIC_SPECS_ONLY',
            },
          });
        }
      }

      const existingConv = await tx.coreConversation.findFirst({
        where: { collaborationId: collab.id },
      });
      const conversation =
        existingConv ??
        (await tx.coreConversation.create({
          data: {
            collaborationId: collab.id,
            participantOneUserId: match.inventoryAgentUserId,
            participantTwoUserId: match.requirementAgentUserId,
          },
        }));

      await tx.disclosureAuditEvent.create({
        data: {
          actorUserId: userId,
          inventoryId: match.inventoryId,
          requirementId: match.requirementId,
          matchId: match.id,
          collaborationId: collab.id,
          eventType: DisclosureAuditEventType.STAGE2_GRANTED,
          requestedStage: DisclosureStage.STAGE_2_MATCHED,
          effectiveStage: DisclosureStage.STAGE_2_MATCHED,
          allowed: true,
          reason: 'MUTUAL_MATCH_ACCEPTANCE_STAGE2_UNLOCK',
          metadataJson: { note: dto.note ?? null },
        },
      });

      return { match: updatedMatch, collaboration: collab, conversation };
    });

    await Promise.all([
      this.notifications.notifyUser({
        userId: counterpartUserId,
        title: 'Collaboration Accepted (Partner Details Unlocked)',
        body: 'Partner agent contact & basic details unlocked. Confidential property details remain locked pending confirmation policy.',
        category: 'CORE_STAGE2_UNLOCKED',
        actionUrl: `/collaborations/${result.collaboration.id}`,
      }),
      this.notifications.notifyUser({
        userId,
        title: 'Collaboration Started',
        body: 'Collaboration workspace and chat room are now active.',
        category: 'CORE_STAGE2_UNLOCKED',
        actionUrl: `/collaborations/${result.collaboration.id}`,
      }),
    ]);

    try {
      this.realtime.emitToUser(counterpartUserId, 'core:match:updated', {
        matchId: match.id,
        status: CoreMatchStatus.STAGE2_ACCEPTED,
        collaborationId: result.collaboration.id,
      });
    } catch {
      // Best-effort realtime notification
    }

    return result;
  }

  async cancelMatchRequest(userId: string, matchId: string, reason?: string) {
    await this.agents.assertApprovedActiveAgent(userId);
    const match = await this.prisma.coreMatch.findUnique({
      where: { id: matchId },
      include: { inventory: { select: { status: true } } },
    });
    if (!match) throw new NotFoundException('Match request not found');
    if (match.requestedByUserId !== userId) {
      throw new ForbiddenException('Only the requesting agent can cancel this pending request');
    }
    if (match.status !== CoreMatchStatus.REQUESTED) {
      throw new BadRequestException({
        code: 'MATCH_NOT_CANCELLABLE',
        message: `Match is already ${match.status}`,
      });
    }

    const claim = await this.prisma.coreMatch.updateMany({
      where: { id: match.id, status: CoreMatchStatus.REQUESTED, requestedByUserId: userId },
      data: {
        status: CoreMatchStatus.CANCELLED,
        cancelledAt: new Date(),
        responseNote: reason ?? null,
      },
    });
    if (claim.count === 0) {
      throw new ConflictException('Match request state changed concurrently');
    }

    const updated = await this.prisma.coreMatch.findUniqueOrThrow({ where: { id: match.id } });
    const counterpartUserId =
      userId === match.inventoryAgentUserId ? match.requirementAgentUserId : match.inventoryAgentUserId;

    await Promise.all([
      this.audit.log({
        actorUserId: userId,
        action: 'CORE_MATCH_CANCELLED',
        resourceType: 'CORE_MATCH',
        resourceId: match.id,
        metadata: { reason: reason ?? null },
      }),
      this.notifications.notifyUser({
        userId: counterpartUserId,
        title: 'Match Request Cancelled',
        body: 'The requesting partner agent cancelled this pending collaboration request.',
        category: 'CORE_MATCH_CANCELLED',
        actionUrl: '/matches?tab=collaborations',
      }),
    ]);

    try {
      this.realtime.emitToUser(counterpartUserId, 'core:match:updated', {
        matchId: match.id,
        status: CoreMatchStatus.CANCELLED,
      });
    } catch {
      // Best-effort realtime notification
    }

    return updated;
  }

  async notAFitAndRematch(userId: string, matchId: string, reason?: string) {
    const match = await this.prisma.coreMatch.findUnique({ where: { id: matchId } });
    if (!match) {
      throw new NotFoundException('Match not found');
    }
    if (userId !== match.inventoryAgentUserId && userId !== match.requirementAgentUserId) {
      throw new ForbiddenException('You are not a participant in this match.');
    }

    const now = new Date();
    const note = reason?.trim() || 'Deal marked as not a fit — searching for next match';

    await this.prisma.$transaction(async (tx) => {
      await tx.coreMatch.update({
        where: { id: match.id },
        data: {
          status: CoreMatchStatus.DECLINED,
          declinedAt: now,
          responseNote: note,
        },
      });

      await tx.propertyInventory.updateMany({
        where: { id: match.inventoryId, deletedAt: null },
        data: {
          status: CoreInventoryStatus.OPEN_FOR_MATCHING,
          isAvailableForMatching: true,
        },
      });

      await tx.coreRequirement.updateMany({
        where: { id: match.requirementId, deletedAt: null },
        data: {
          status: CoreRequirementStatus.OPEN_FOR_MATCHING,
        },
      });

      const collab = await tx.coreCollaboration.findUnique({
        where: { matchId: match.id },
        select: { id: true },
      });
      if (collab) {
        await tx.coreCollaboration.update({
          where: { id: collab.id },
          data: {
            status: CoreCollaborationStatus.CANCELLED,
          },
        });
        const conv = await tx.coreConversation.findFirst({
          where: { collaborationId: collab.id },
          select: { id: true },
        });
        if (conv) {
          await tx.coreMessage.create({
            data: {
              conversationId: conv.id,
              senderUserId: userId,
              body: `[Match Closed · Not a Fit] ${note}. Both agents are now eligible for automatic re-matching with other partners.`,
            },
          });
        }
      }
    });

    const counterpartUserId =
      userId === match.inventoryAgentUserId
        ? match.requirementAgentUserId
        : match.inventoryAgentUserId;

    await Promise.all([
      this.audit.log({
        actorUserId: userId,
        action: 'CORE_MATCH_NOT_A_FIT_REMATCH',
        resourceType: 'CORE_MATCH',
        resourceId: match.id,
        metadata: { reason: note },
      }),
      this.notifications.notifyUser({
        userId: counterpartUserId,
        title: 'Match Closed — Re-Matching Active',
        body: 'This match was marked as not a fit. The system is automatically finding your next compatible match.',
        category: 'CORE_AUTO_REMATCH',
        actionUrl: '/matches',
      }),
    ]);

    const [invRematch, reqRematch] = await Promise.all([
      this.matching.autoMatchForInventory(match.inventoryId).catch(() => null),
      this.matching.autoMatchForRequirement(match.requirementId).catch(() => null),
    ]);

    try {
      this.realtime.emitToUser(userId, 'core:match:updated', {
        matchId: match.id,
        status: CoreMatchStatus.DECLINED,
      });
      this.realtime.emitToUser(counterpartUserId, 'core:match:updated', {
        matchId: match.id,
        status: CoreMatchStatus.DECLINED,
      });
    } catch {
      // Best-effort realtime notification
    }

    return {
      closedMatchId: match.id,
      newInventoryMatchCreated: Boolean(invRematch),
      newRequirementMatchCreated: Boolean(reqRematch),
    };
  }

  async markInterested(userId: string, matchId: string) {
    const match = await this.prisma.coreMatch.findUnique({
      where: { id: matchId },
      include: {
        inventory: { select: { id: true, approxAreaLabel: true } },
        inventoryAgent: { select: { id: true, fullName: true, email: true } },
        requirementAgent: { select: { id: true, fullName: true, email: true } },
      },
    });
    if (!match) {
      throw new NotFoundException('Match not found');
    }
    if (userId !== match.inventoryAgentUserId && userId !== match.requirementAgentUserId) {
      throw new ForbiddenException('You are not a participant in this match.');
    }
    if (match.status !== CoreMatchStatus.STAGE2_ACCEPTED) {
      throw new ConflictException('Match must be active to confirm interest.');
    }

    const collab = await this.prisma.coreCollaboration.findUnique({
      where: { matchId: match.id },
      include: { conversations: { select: { id: true }, take: 1 } },
    });
    if (!collab || collab.status !== CoreCollaborationStatus.ACTIVE) {
      throw new ConflictException('Collaboration is no longer active.');
    }

    const now = new Date();
    const state = parseInterestState(collab.stage3LockedReason);
    const isInvAgent = userId === match.inventoryAgentUserId;

    if (isInvAgent && !state.invInterestedAt) {
      state.invInterestedAt = now.toISOString();
    } else if (!isInvAgent && !state.reqInterestedAt) {
      state.reqInterestedAt = now.toISOString();
    }

    const bothInterested = Boolean(state.invInterestedAt && state.reqInterestedAt);
    const counterpartUserId = isInvAgent ? match.requirementAgentUserId : match.inventoryAgentUserId;
    const counterpartAgent = isInvAgent ? match.requirementAgent : match.inventoryAgent;
    const actorAgent = isInvAgent ? match.inventoryAgent : match.requirementAgent;
    const convId = collab.conversations[0]?.id ?? null;

    if (bothInterested) {
      state.dealConfirmedAt = now.toISOString();
      state.interestExpiresAt = null;

      await this.prisma.$transaction(async (tx) => {
        await tx.coreCollaboration.update({
          where: { id: collab.id },
          data: {
            stage3LockedReason: JSON.stringify(state),
          },
        });
        if (convId) {
          await tx.coreMessage.create({
            data: {
              conversationId: convId,
              senderUserId: userId,
              body: '[Both Agents Interested] Both agents confirmed interest! Discuss and finalize your deal here. Once finalized, click "Deal Completed", or if the deal does not work out, click "Not a Fit — Find Next Match" to get paired with the next compatible agent.',
            },
          });
        }
      });

      await Promise.all([
        this.notifications.notifyUser({
          userId: match.inventoryAgentUserId,
          title: 'Both Agents Interested — Ready to Discuss & Finalize',
          body: `You and ${match.requirementAgent.fullName} both confirmed interest in ${match.inventory.approxAreaLabel}. Open Messages to finalize or move to next match if it does not work.`,
          category: 'CORE_DEAL_CONFIRMED',
          actionUrl: convId ? `/messages?conversationId=${convId}` : '/matches',
        }),
        this.notifications.notifyUser({
          userId: match.requirementAgentUserId,
          title: 'Both Agents Interested — Ready to Discuss & Finalize',
          body: `You and ${match.inventoryAgent.fullName} both confirmed interest in ${match.inventory.approxAreaLabel}. Open Messages to finalize or move to next match if it does not work.`,
          category: 'CORE_DEAL_CONFIRMED',
          actionUrl: convId ? `/messages?conversationId=${convId}` : '/matches',
        }),
        this.notifications.sendMatchEmail({
          userId: match.inventoryAgentUserId,
          toEmail: match.inventoryAgent.email,
          subject: 'Agent On Deal: Both Agents Interested — Open Messages to Finalize',
          text: `Hi ${match.inventoryAgent.fullName},\n\nBoth you and ${match.requirementAgent.fullName} confirmed interest in the matched deal (${match.inventory.approxAreaLabel}). Open Messages to finalize the deal, or click "Not a Fit — Find Next Match" if it does not work out.`,
        }),
        this.notifications.sendMatchEmail({
          userId: match.requirementAgentUserId,
          toEmail: match.requirementAgent.email,
          subject: 'Agent On Deal: Both Agents Interested — Open Messages to Finalize',
          text: `Hi ${match.requirementAgent.fullName},\n\nBoth you and ${match.inventoryAgent.fullName} confirmed interest in the matched deal (${match.inventory.approxAreaLabel}). Open Messages to finalize the deal, or click "Not a Fit — Find Next Match" if it does not work out.`,
        }),
      ]);
    } else {
      const deadline = state.interestExpiresAt
        ? new Date(state.interestExpiresAt)
        : addBusinessDays(now, 2);
      state.interestExpiresAt = deadline.toISOString();

      await this.prisma.$transaction(async (tx) => {
        await tx.coreCollaboration.update({
          where: { id: collab.id },
          data: {
            stage3LockedReason: JSON.stringify(state),
          },
        });
        await tx.coreMatch.update({
          where: { id: match.id },
          data: { expiresAt: deadline },
        });
        if (convId) {
          await tx.coreMessage.create({
            data: {
              conversationId: convId,
              senderUserId: userId,
              body: `[Interest Confirmed] ${actorAgent.fullName} marked Interested in this deal! Partner must confirm Interested within 2 business days (by ${deadline.toLocaleString()}), otherwise the system will automatically move both agents to the next match.`,
            },
          });
        }
      });

      await Promise.all([
        this.notifications.notifyUser({
          userId: counterpartUserId,
          title: 'Partner Marked Interested — 2 Business Days to Respond',
          body: `${actorAgent.fullName} confirmed interest in your match (${match.inventory.approxAreaLabel}). Confirm within 2 business days or the match moves to another agent.`,
          category: 'CORE_INTEREST_PENDING',
          actionUrl: '/matches',
        }),
        this.notifications.sendMatchEmail({
          userId: counterpartUserId,
          toEmail: counterpartAgent.email,
          subject: 'Agent On Deal: Partner Interested — Confirm Within 2 Business Days',
          text: `Hi ${counterpartAgent.fullName},\n\n${actorAgent.fullName} confirmed interest in your matched deal (${match.inventory.approxAreaLabel}).\n\nPlease log in to Agent On Deal and click "Interested — Confirm Deal" within 2 business days (by ${deadline.toLocaleString()}), otherwise the deal will automatically move to another agent.`,
        }),
      ]);
    }

    try {
      this.realtime.emitToUser(userId, 'core:match:updated', { matchId: match.id });
      this.realtime.emitToUser(counterpartUserId, 'core:match:updated', { matchId: match.id });
    } catch {
      // Best-effort realtime notification
    }

    return {
      matchId: match.id,
      bothInterested,
      interestState: state,
    };
  }

  async completeDeal(userId: string, matchId: string) {
    const match = await this.prisma.coreMatch.findUnique({
      where: { id: matchId },
      include: {
        inventory: { select: { id: true, approxAreaLabel: true } },
      },
    });
    if (!match) {
      throw new NotFoundException('Match not found');
    }
    if (userId !== match.inventoryAgentUserId && userId !== match.requirementAgentUserId) {
      throw new ForbiddenException('You are not a participant in this match.');
    }

    const collab = await this.prisma.coreCollaboration.findUnique({
      where: { matchId: match.id },
      include: { conversations: { select: { id: true }, take: 1 } },
    });
    if (!collab) {
      throw new NotFoundException('Collaboration not found');
    }

    const now = new Date();
    const state = parseInterestState(collab.stage3LockedReason);
    state.dealConfirmedAt = state.dealConfirmedAt ?? now.toISOString();
    state.interestExpiresAt = null;
    const convId = collab.conversations[0]?.id ?? null;

    await this.prisma.$transaction(async (tx) => {
      await tx.coreCollaboration.update({
        where: { id: collab.id },
        data: {
          status: CoreCollaborationStatus.CLOSED,
          stage3LockedReason: JSON.stringify(state),
        },
      });
      await tx.propertyInventory.update({
        where: { id: match.inventoryId },
        data: {
          status: CoreInventoryStatus.SOLD,
          isAvailableForMatching: false,
          statusChangedAt: now,
        },
      });
      await tx.coreRequirement.update({
        where: { id: match.requirementId },
        data: {
          status: CoreRequirementStatus.FULFILLED,
        },
      });
      if (convId) {
        await tx.coreMessage.create({
          data: {
            conversationId: convId,
            senderUserId: userId,
            body: '[Deal Completed & Fulfilled] Deal marked as completed! The sell mandate and buyer requirement are now closed from further matching.',
          },
        });
      }
    });

    const counterpartUserId =
      userId === match.inventoryAgentUserId
        ? match.requirementAgentUserId
        : match.inventoryAgentUserId;

    await this.notifications.notifyUser({
      userId: counterpartUserId,
      title: 'Deal Marked Completed & Fulfilled',
      body: `Your matched deal in ${match.inventory.approxAreaLabel} has been marked completed and fulfilled.`,
      category: 'CORE_DEAL_COMPLETED',
      actionUrl: '/matches',
    });

    try {
      this.realtime.emitToUser(userId, 'core:match:updated', { matchId: match.id });
      this.realtime.emitToUser(counterpartUserId, 'core:match:updated', { matchId: match.id });
    } catch {
      // Best-effort realtime notification
    }

    return { completed: true, matchId: match.id };
  }
}

@ApiTags('core-collaborations')
@ApiBearerAuth()
@Controller('core/collaborations')
export class CollaborationsController {
  constructor(private readonly collaborations: CollaborationsService) {}

  @Get()
  listMine(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.collaborations.listMine(user.userId);
  }

  @Post('matches/:matchId/respond')
  respond(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('matchId', ParseUUIDPipe) matchId: string,
    @Body(new ZodValidationPipe(respondCoreCollaborationSchema))
    dto: ReturnType<typeof respondCoreCollaborationSchema.parse>,
  ) {
    return this.collaborations.respondToMatch(user.userId, matchId, dto);
  }

  @Post('matches/:matchId/cancel')
  cancel(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('matchId', ParseUUIDPipe) matchId: string,
    @Body(new ZodValidationPipe(cancelCoreMatchSchema))
    dto: ReturnType<typeof cancelCoreMatchSchema.parse>,
  ) {
    return this.collaborations.cancelMatchRequest(user.userId, matchId, dto.reason);
  }

  @Post('matches/:matchId/not-a-fit')
  notAFitAndRematch(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('matchId', ParseUUIDPipe) matchId: string,
    @Body() body: { reason?: string },
  ) {
    return this.collaborations.notAFitAndRematch(user.userId, matchId, body?.reason);
  }

  @Post('matches/:matchId/interested')
  markInterested(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('matchId', ParseUUIDPipe) matchId: string,
  ) {
    return this.collaborations.markInterested(user.userId, matchId);
  }

  @Post('matches/:matchId/complete')
  completeDeal(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('matchId', ParseUUIDPipe) matchId: string,
  ) {
    return this.collaborations.completeDeal(user.userId, matchId);
  }
}

@Module({
  imports: [AgentsModule, DisclosureModule, CoreMatchingModule],
  controllers: [CollaborationsController],
  providers: [CollaborationsService],
  exports: [CollaborationsService],
})
export class CollaborationsModule {}
