import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  AccountStatus,
  CoreAgentApprovalStatus,
  CoreInventoryStatus,
  CoreRequirementStatus,
  DisclosurePolicyMode,
  VerificationStatus,
} from '@prisma/client';
import { PERMISSIONS, SystemRole } from '@aod/types';
import {
  adminCoreAccountStatusSchema,
  adminReviewCoreAgentSchema,
  adminVerifyCoreInventorySchema,
  updateCoreRequirementStatusSchema,
} from '@aod/validation';
import { AuditService } from '../../common/audit/audit.module';
import {
  AuthenticatedRequestUser,
  CurrentUser,
  RequirePermissions,
  RequirePlatformRoles,
} from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CoreMatchingModule, CoreMatchingService } from '../core-matching/core-matching.module';
import { DisclosureModule, DisclosureService } from '../disclosure/disclosure.module';
import { IntegrationsModule, IntegrationsService } from '../integrations/integrations.module';
import { NotificationsService } from '../notifications/notifications.module';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly disclosure: DisclosureService,
    private readonly integrations: IntegrationsService,
    private readonly matching: CoreMatchingService,
  ) {}

  async getOverview() {
    const [
      agentsByApproval,
      agentsByVerification,
      inventoryByStatus,
      requirementsByStatus,
      collaborationsCount,
      disclosureAuditEventsCount,
      stage3Policy,
    ] = await Promise.all([
      this.prisma.agentProfile.groupBy({ by: ['approvalStatus'], _count: { _all: true } }),
      this.prisma.agentProfile.groupBy({ by: ['verificationStatus'], _count: { _all: true } }),
      this.prisma.propertyInventory.groupBy({
        by: ['status'],
        where: { deletedAt: null },
        _count: { _all: true },
      }),
      this.prisma.coreRequirement.groupBy({
        by: ['status'],
        where: { deletedAt: null },
        _count: { _all: true },
      }),
      this.prisma.coreCollaboration.count(),
      this.prisma.disclosureAuditEvent.count(),
      this.disclosure.getPolicyStatus(),
    ]);

    return {
      agentsByApproval: Object.fromEntries(agentsByApproval.map((r) => [r.approvalStatus, r._count._all])),
      agentsByVerification: Object.fromEntries(
        agentsByVerification.map((r) => [r.verificationStatus, r._count._all]),
      ),
      inventoryByStatus: Object.fromEntries(inventoryByStatus.map((r) => [r.status, r._count._all])),
      requirementsByStatus: Object.fromEntries(
        requirementsByStatus.map((r) => [r.status, r._count._all]),
      ),
      collaborationsCount,
      disclosureAuditEventsCount,
      stage3Policy,
    };
  }

  async listAgents(filters: {
    approvalStatus?: string;
    verificationStatus?: string;
    accountStatus?: string;
    search?: string;
  }) {
    return this.prisma.agentProfile.findMany({
      where: {
        ...(filters.approvalStatus
          ? { approvalStatus: filters.approvalStatus as CoreAgentApprovalStatus }
          : {}),
        ...(filters.verificationStatus
          ? { verificationStatus: filters.verificationStatus as VerificationStatus }
          : {}),
        user: {
          deletedAt: null,
          ...(filters.accountStatus ? { status: filters.accountStatus as AccountStatus } : {}),
          ...(filters.search
            ? {
                OR: [
                  { fullName: { contains: filters.search, mode: 'insensitive' } },
                  { email: { contains: filters.search, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
      },
      orderBy: [{ submittedForVerificationAt: 'desc' }, { createdAt: 'desc' }],
      include: {
        primaryCity: { select: { id: true, name: true } },
        agencyOrganisation: { select: { id: true, name: true, slug: true } },
        user: {
          select: {
            id: true,
            email: true,
            phone: true,
            fullName: true,
            status: true,
            emailVerified: true,
            createdAt: true,
            _count: {
              select: {
                corePropertyInventories: { where: { deletedAt: null } },
                coreBuyRequirements: { where: { deletedAt: null } },
              },
            },
          },
        },
      },
      take: 100,
    });
  }

  async downloadAgentVerificationDoc(adminUserId: string, agentUserId: string, docType: string) {
    const profile = await this.prisma.agentProfile.findUnique({ where: { userId: agentUserId } });
    if (!profile) {
      throw new NotFoundException('Agent profile not found');
    }
    const normalized = docType.toUpperCase();
    const objectKey =
      normalized === 'RERA_CERTIFICATE'
        ? profile.reraCertificateObjectKey
        : normalized === 'GOVERNMENT_ID'
          ? profile.governmentIdObjectKey
          : null;

    if (!objectKey) {
      throw new NotFoundException('Verification document not uploaded for this agent');
    }
    const clean = objectKey.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!clean.startsWith(`verification/${agentUserId}/`)) {
      throw new BadRequestException('Invalid verification document storage path');
    }
    const signed = this.integrations.createPresignedDownload({
      objectKey: clean,
      visibility: 'private',
    });
    if (!signed.configured) {
      throw new ServiceUnavailableException({
        code: 'STORAGE_UNCONFIGURED',
        message: signed.message,
      });
    }

    await this.audit.log({
      actorUserId: adminUserId,
      action: 'CORE_ADMIN_INSPECTED_VERIFICATION_DOC',
      resourceType: 'AGENT_PROFILE',
      resourceId: profile.id,
      metadata: { targetUserId: agentUserId, docType: normalized },
    });

    return signed;
  }

  async reviewAgent(
    adminUserId: string,
    agentUserId: string,
    dto: ReturnType<typeof adminReviewCoreAgentSchema.parse>,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: agentUserId },
      include: { coreAgentProfile: true },
    });
    if (!user || user.deletedAt) {
      throw new NotFoundException('Agent user not found');
    }

    const approvalStatusMap: Record<typeof dto.decision, CoreAgentApprovalStatus> = {
      APPROVE: CoreAgentApprovalStatus.APPROVED,
      REJECT: CoreAgentApprovalStatus.REJECTED,
      REQUEST_CHANGES: CoreAgentApprovalStatus.CHANGES_REQUESTED,
      UNDER_REVIEW: CoreAgentApprovalStatus.UNDER_REVIEW,
    };

    const nextApprovalStatus = approvalStatusMap[dto.decision];
    const nextVerificationStatus =
      dto.verificationStatus ??
      (dto.decision === 'APPROVE'
        ? VerificationStatus.VERIFIED
        : dto.decision === 'REJECT'
          ? VerificationStatus.REJECTED
          : VerificationStatus.UNDER_REVIEW);

    const updated = await this.prisma.$transaction(async (tx) => {
      const profile = await tx.agentProfile.upsert({
        where: { userId: agentUserId },
        update: {
          approvalStatus: nextApprovalStatus,
          verificationStatus: nextVerificationStatus,
          approvalNotes: dto.notes,
          reviewedByUserId: adminUserId,
          reviewedAt: new Date(),
        },
        create: {
          userId: agentUserId,
          displayName: user.fullName,
          approvalStatus: nextApprovalStatus,
          verificationStatus: nextVerificationStatus,
          approvalNotes: dto.notes,
          reviewedByUserId: adminUserId,
          reviewedAt: new Date(),
        },
      });

      await tx.userProfile.upsert({
        where: { userId: agentUserId },
        update: {
          verificationStatus: nextVerificationStatus,
          verifiedAt: nextVerificationStatus === VerificationStatus.VERIFIED ? new Date() : null,
        },
        create: {
          userId: agentUserId,
          verificationStatus: nextVerificationStatus,
          verifiedAt: nextVerificationStatus === VerificationStatus.VERIFIED ? new Date() : null,
        },
      });

      const legacyOnboarding = await tx.agentOnboardingProfile.findUnique({
        where: { userId: agentUserId },
        select: { id: true },
      });
      if (legacyOnboarding) {
        const restrictedByCore =
          dto.decision === 'REJECT' || dto.decision === 'REQUEST_CHANGES';
        await tx.agentOnboardingProfile.update({
          where: { userId: agentUserId },
          data: {
            reraVerificationStatus: nextVerificationStatus,
            reraVerifiedAt: nextVerificationStatus === VerificationStatus.VERIFIED ? new Date() : null,
            reraReviewerUserId: adminUserId,
            reraReviewerNotes: dto.notes,
            ...(restrictedByCore
              ? {
                  legalEligible: false,
                  independentWorkEligible: false,
                  eligibilityNotes: `Authoritative review (${nextApprovalStatus}): ${dto.notes}`,
                }
              : {}),
          },
        });
      }

      return profile;
    });

    await this.audit.log({
      actorUserId: adminUserId,
      action: 'CORE_ADMIN_REVIEWED_AGENT',
      resourceType: 'AGENT_PROFILE',
      resourceId: updated.id,
      metadata: {
        targetUserId: agentUserId,
        decision: dto.decision,
        approvalStatus: nextApprovalStatus,
        verificationStatus: nextVerificationStatus,
        notes: dto.notes,
      },
    });

    await this.notifications.notifyUser({
      userId: agentUserId,
      title:
        dto.decision === 'APPROVE'
          ? 'Agent Account Approved'
          : dto.decision === 'REJECT'
            ? 'Agent Application Rejected'
            : 'Agent Verification Review Updated',
      body: dto.notes,
      category: 'AGENT_APPROVAL_DECISION',
      actionUrl: '/profile',
    });

    return updated;
  }

  async getAgentReviewHistory(agentUserId: string) {
    const profile = await this.prisma.agentProfile.findUnique({
      where: { userId: agentUserId },
      select: { id: true },
    });
    const resourceIds = [agentUserId, ...(profile ? [profile.id] : [])];
    return this.prisma.auditLog.findMany({
      where: {
        resourceId: { in: resourceIds },
        action: {
          in: [
            'CORE_ADMIN_REVIEWED_AGENT',
            'CORE_ADMIN_ACCOUNT_STATUS_CHANGED',
            'CORE_AGENT_VERIFICATION_SUBMITTED',
            'AGENT_RERA_VERIFIED',
            'AGENT_RERA_REJECTED',
          ],
        },
      },
      orderBy: { createdAt: 'desc' },
      include: {
        actor: { select: { id: true, fullName: true, email: true } },
      },
      take: 30,
    });
  }

  async updateAgentAccountStatus(
    adminUserId: string,
    agentUserId: string,
    dto: ReturnType<typeof adminCoreAccountStatusSchema.parse>,
  ) {
    if (adminUserId === agentUserId && dto.accountStatus !== 'ACTIVE') {
      throw new BadRequestException('Administrators cannot suspend their own account');
    }
    const target = await this.prisma.user.findUnique({ where: { id: agentUserId } });
    if (!target || target.deletedAt) {
      throw new NotFoundException('User not found');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: agentUserId },
        data: { status: dto.accountStatus as AccountStatus },
        select: { id: true, email: true, fullName: true, status: true },
      });

      if (dto.accountStatus !== 'ACTIVE') {
        await tx.session.updateMany({
          where: { userId: agentUserId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      return user;
    });

    await this.audit.log({
      actorUserId: adminUserId,
      action: 'CORE_ADMIN_ACCOUNT_STATUS_CHANGED',
      resourceType: 'USER',
      resourceId: agentUserId,
      metadata: { accountStatus: dto.accountStatus, reason: dto.reason },
    });

    await this.notifications.notifyUser({
      userId: agentUserId,
      title: `Account Status Changed to ${dto.accountStatus}`,
      body: dto.reason,
      category: 'ACCOUNT_STATUS',
      actionUrl: '/profile',
    });

    return updated;
  }

  async listInventory(status?: string) {
    const rows = await this.prisma.propertyInventory.findMany({
      where: {
        deletedAt: null,
        ...(status ? { status: status as CoreInventoryStatus } : {}),
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        city: { select: { id: true, name: true } },
        locality: { select: { id: true, name: true } },
        agent: { select: { id: true, fullName: true, email: true } },
      },
      take: 100,
    });
    return rows.map((r) => ({ ...r, askingPrice: Number(r.askingPrice) }));
  }

  async verifyInventory(
    adminUserId: string,
    inventoryId: string,
    dto: ReturnType<typeof adminVerifyCoreInventorySchema.parse>,
  ) {
    const existing = await this.prisma.propertyInventory.findUnique({ where: { id: inventoryId } });
    if (!existing || existing.deletedAt) {
      throw new NotFoundException('Property inventory not found');
    }
    const statusMap: Record<typeof dto.decision, CoreInventoryStatus> = {
      VERIFY_AND_OPEN: CoreInventoryStatus.OPEN_FOR_MATCHING,
      PAUSE: CoreInventoryStatus.PAUSED,
      REJECT: CoreInventoryStatus.INACTIVE,
      ARCHIVE: CoreInventoryStatus.ARCHIVED,
    };
    const nextStatus = statusMap[dto.decision];
    const updated = await this.prisma.propertyInventory.update({
      where: { id: inventoryId },
      data: {
        status: nextStatus,
        isAvailableForMatching: nextStatus === CoreInventoryStatus.OPEN_FOR_MATCHING,
        statusChangedAt: new Date(),
      },
    });

    await this.audit.log({
      actorUserId: adminUserId,
      action: 'CORE_ADMIN_INVENTORY_MODERATED',
      resourceType: 'PROPERTY_INVENTORY',
      resourceId: inventoryId,
      metadata: { decision: dto.decision, status: nextStatus, notes: dto.notes },
    });

    await this.notifications.notifyUser({
      userId: existing.agentUserId,
      title: `Inventory Status Updated: ${nextStatus}`,
      body: dto.notes,
      category: 'INVENTORY_MODERATION',
      actionUrl: `/inventory/${inventoryId}`,
    });

    if (nextStatus === CoreInventoryStatus.OPEN_FOR_MATCHING) {
      await this.matching.autoMatchForInventory(inventoryId).catch(() => null);
    }

    return { ...updated, askingPrice: Number(updated.askingPrice) };
  }

  async listRequirements() {
    const rows = await this.prisma.coreRequirement.findMany({
      where: { deletedAt: null },
      orderBy: { updatedAt: 'desc' },
      include: {
        city: { select: { id: true, name: true } },
        agent: { select: { id: true, fullName: true, email: true } },
      },
      take: 100,
    });
    return rows.map((r) => ({
      ...r,
      budgetMin: Number(r.budgetMin),
      budgetMax: Number(r.budgetMax),
    }));
  }

  async updateRequirementStatus(
    adminUserId: string,
    requirementId: string,
    dto: ReturnType<typeof updateCoreRequirementStatusSchema.parse>,
  ) {
    const existing = await this.prisma.coreRequirement.findUnique({ where: { id: requirementId } });
    if (!existing || existing.deletedAt) {
      throw new NotFoundException('Buyer requirement not found');
    }
    const updated = await this.prisma.coreRequirement.update({
      where: { id: requirementId },
      data: { status: dto.status as CoreRequirementStatus },
    });
    await this.audit.log({
      actorUserId: adminUserId,
      action: 'CORE_ADMIN_REQUIREMENT_STATUS_UPDATED',
      resourceType: 'CORE_REQUIREMENT',
      resourceId: requirementId,
      metadata: { status: dto.status, reason: dto.reason ?? null },
    });
    await this.notifications.notifyUser({
      userId: existing.agentUserId,
      title: `Requirement Status Updated: ${dto.status}`,
      body: dto.reason || `Administrator updated requirement "${existing.title}" to ${dto.status}.`,
      category: 'REQUIREMENT_MODERATION',
      actionUrl: '/requirements',
    });
    return { ...updated, budgetMin: Number(updated.budgetMin), budgetMax: Number(updated.budgetMax) };
  }

  async getOversightData() {
    const [matches, collaborations, stage3Requests] = await Promise.all([
      this.prisma.coreMatch.findMany({
        orderBy: { updatedAt: 'desc' },
        take: 100,
        include: {
          inventory: { select: { id: true, title: true, approxAreaLabel: true } },
          requirement: { select: { id: true, title: true } },
          inventoryAgent: { select: { id: true, fullName: true, email: true } },
          requirementAgent: { select: { id: true, fullName: true, email: true } },
          collaboration: { select: { id: true, status: true, currentDisclosureStage: true } },
        },
      }),
      this.prisma.coreCollaboration.findMany({
        orderBy: { updatedAt: 'desc' },
        take: 100,
        include: {
          inventoryAgent: { select: { id: true, fullName: true, email: true } },
          requirementAgent: { select: { id: true, fullName: true, email: true } },
          match: {
            select: {
              id: true,
              matchScore: true,
              inventory: { select: { title: true, approxAreaLabel: true } },
              requirement: { select: { title: true } },
            },
          },
        },
      }),
      this.prisma.coreStage3AccessRequest.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          requestedBy: { select: { id: true, fullName: true, email: true } },
          approvingAgent: { select: { id: true, fullName: true, email: true } },
          collaboration: {
            select: {
              id: true,
              match: {
                select: {
                  inventory: { select: { title: true, approxAreaLabel: true } },
                },
              },
            },
          },
        },
      }),
    ]);

    return { matches, collaborations, stage3Requests };
  }

  async listDisclosureAuditLogs() {
    return this.prisma.disclosureAuditEvent.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        actor: { select: { id: true, fullName: true, email: true } },
      },
      take: 150,
    });
  }

  async listUsers(query: { search?: string; role?: string }) {
    const search = query.search?.trim();
    const roleFilter = query.role?.trim();

    const [users, roles] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          deletedAt: null,
          ...(search
            ? {
                OR: [
                  { fullName: { contains: search, mode: 'insensitive' } },
                  { email: { contains: search, mode: 'insensitive' } },
                ],
              }
            : {}),
          ...(roleFilter
            ? {
                userRoles: {
                  some: { role: { code: roleFilter } },
                },
              }
            : {
                userRoles: {
                  some: {
                    role: { code: { in: [SystemRole.INDEPENDENT_AGENT, SystemRole.SUPER_ADMIN] } },
                  },
                },
              }),
        },
        orderBy: [{ createdAt: 'desc' }],
        take: 200,
        select: {
          id: true,
          fullName: true,
          email: true,
          status: true,
          emailVerified: true,
          createdAt: true,
          userRoles: {
            where: {
              role: { code: { in: [SystemRole.INDEPENDENT_AGENT, SystemRole.SUPER_ADMIN] } },
            },
            include: {
              role: { select: { id: true, code: true, name: true } },
            },
          },
          organisationMemberships: {
            include: {
              organisation: { select: { id: true, name: true, type: true } },
            },
          },
        },
      }),
      this.prisma.role.findMany({
        where: { code: { in: [SystemRole.INDEPENDENT_AGENT, SystemRole.SUPER_ADMIN] } },
        orderBy: { code: 'asc' },
        select: { id: true, code: true, name: true, description: true },
      }),
    ]);

    return { users, roles };
  }

  async updateUserRoles(adminUserId: string, targetUserId: string, roleCodes: string[]) {
    if (!Array.isArray(roleCodes)) {
      throw new BadRequestException('roleCodes must be an array of role codes.');
    }
    const uniqueCodes = Array.from(new Set(roleCodes.map((c) => String(c).trim()).filter(Boolean)));
    if (uniqueCodes.length === 0) {
      throw new BadRequestException('A user must have at least one assigned role.');
    }
    if (adminUserId === targetUserId && !uniqueCodes.includes(SystemRole.SUPER_ADMIN)) {
      throw new BadRequestException('You cannot remove SUPER_ADMIN from your own account.');
    }

    const target = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      include: { userRoles: { include: { role: { select: { code: true } } } } },
    });
    if (!target || target.deletedAt) {
      throw new NotFoundException('User account not found.');
    }

    const allowedCodes = new Set<string>([SystemRole.INDEPENDENT_AGENT, SystemRole.SUPER_ADMIN]);
    const disallowed = uniqueCodes.filter((c) => !allowedCodes.has(c));
    if (disallowed.length > 0) {
      throw new BadRequestException(`Only INDEPENDENT_AGENT and SUPER_ADMIN roles can be assigned.`);
    }

    const matchedRoles = await this.prisma.role.findMany({
      where: { code: { in: uniqueCodes } },
      select: { id: true, code: true, name: true },
    });
    if (matchedRoles.length !== uniqueCodes.length) {
      const foundSet = new Set(matchedRoles.map((r) => r.code));
      const invalid = uniqueCodes.filter((c) => !foundSet.has(c));
      throw new BadRequestException(`Unknown role code(s): ${invalid.join(', ')}`);
    }

    const previousCodes = target.userRoles.map((ur) => ur.role.code);

    await this.prisma.$transaction(async (tx) => {
      await tx.userRole.deleteMany({ where: { userId: targetUserId } });
      await tx.userRole.createMany({
        data: matchedRoles.map((role) => ({
          userId: targetUserId,
          roleId: role.id,
        })),
      });
    });

    await this.audit.log({
      actorUserId: adminUserId,
      action: 'CORE_ADMIN_USER_ROLES_UPDATED',
      resourceType: 'USER',
      resourceId: targetUserId,
      metadata: { previousCodes, nextCodes: uniqueCodes },
    });

    return {
      userId: targetUserId,
      roles: matchedRoles,
    };
  }

  async updateUserAccountStatus(
    adminUserId: string,
    targetUserId: string,
    status: AccountStatus,
    reason?: string,
  ) {
    if (!Object.values(AccountStatus).includes(status)) {
      throw new BadRequestException('Invalid account status.');
    }
    if (adminUserId === targetUserId && status !== AccountStatus.ACTIVE) {
      throw new BadRequestException('You cannot suspend your own active Super Admin account.');
    }

    const target = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!target || target.deletedAt) {
      throw new NotFoundException('User account not found.');
    }

    const updated = await this.prisma.user.update({
      where: { id: targetUserId },
      data: { status },
      select: { id: true, status: true },
    });

    await this.audit.log({
      actorUserId: adminUserId,
      action: 'CORE_ADMIN_USER_STATUS_UPDATED',
      resourceType: 'USER',
      resourceId: targetUserId,
      metadata: { previousStatus: target.status, nextStatus: status, reason: reason || null },
    });

    return updated;
  }
}

@ApiTags('core-admin')
@ApiBearerAuth()
@RequirePlatformRoles(
  SystemRole.SUPER_ADMIN,
  SystemRole.SUPPORT_ADMIN,
  SystemRole.MODERATION_STAFF,
)
@Controller('core/admin')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly disclosure: DisclosureService,
  ) {}

  @Get('overview')
  getOverview() {
    return this.admin.getOverview();
  }

  @Get('agents')
  listAgents(
    @Query('approvalStatus') approvalStatus?: string,
    @Query('verificationStatus') verificationStatus?: string,
    @Query('accountStatus') accountStatus?: string,
    @Query('search') search?: string,
  ) {
    return this.admin.listAgents({ approvalStatus, verificationStatus, accountStatus, search });
  }

  @RequirePermissions(PERMISSIONS.VERIFICATION_REVIEW)
  @Get('agents/:userId/verification/:docType/download')
  downloadAgentDoc(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Param('docType') docType: string,
  ) {
    return this.admin.downloadAgentVerificationDoc(user.userId, userId, docType);
  }

  @RequirePermissions(PERMISSIONS.VERIFICATION_REVIEW)
  @Post('agents/:userId/review')
  reviewAgent(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body(new ZodValidationPipe(adminReviewCoreAgentSchema))
    dto: ReturnType<typeof adminReviewCoreAgentSchema.parse>,
  ) {
    return this.admin.reviewAgent(user.userId, userId, dto);
  }

  @RequirePermissions(PERMISSIONS.VERIFICATION_REVIEW)
  @Get('agents/:userId/history')
  getAgentHistory(@Param('userId', ParseUUIDPipe) userId: string) {
    return this.admin.getAgentReviewHistory(userId);
  }

  @RequirePermissions(PERMISSIONS.ADMIN_USERS_MANAGE)
  @Patch('agents/:userId/status')
  updateStatus(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body(new ZodValidationPipe(adminCoreAccountStatusSchema))
    dto: ReturnType<typeof adminCoreAccountStatusSchema.parse>,
  ) {
    return this.admin.updateAgentAccountStatus(user.userId, userId, dto);
  }

  @Get('inventory')
  listInventory(@Query('status') status?: string) {
    return this.admin.listInventory(status);
  }

  @RequirePermissions(PERMISSIONS.LISTING_MODERATE_PLATFORM)
  @Post('inventory/:id/verify')
  verifyInventory(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(adminVerifyCoreInventorySchema))
    dto: ReturnType<typeof adminVerifyCoreInventorySchema.parse>,
  ) {
    return this.admin.verifyInventory(user.userId, id, dto);
  }

  @RequirePermissions(PERMISSIONS.ADMIN_ENQUIRY_OVERSIGHT)
  @Get('requirements')
  listRequirements() {
    return this.admin.listRequirements();
  }

  @RequirePermissions(PERMISSIONS.ADMIN_ENQUIRY_OVERSIGHT)
  @Patch('requirements/:id/status')
  updateRequirementStatus(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateCoreRequirementStatusSchema))
    dto: ReturnType<typeof updateCoreRequirementStatusSchema.parse>,
  ) {
    return this.admin.updateRequirementStatus(user.userId, id, dto);
  }

  @RequirePermissions(PERMISSIONS.ADMIN_AUDIT_VIEW)
  @Get('oversight')
  getOversight() {
    return this.admin.getOversightData();
  }

  @RequirePermissions(PERMISSIONS.ADMIN_AUDIT_VIEW)
  @Get('disclosure/audit-logs')
  listAuditLogs() {
    return this.admin.listDisclosureAuditLogs();
  }

  @RequirePermissions(PERMISSIONS.ADMIN_AUDIT_VIEW)
  @Get('disclosure/policy')
  getDisclosurePolicy() {
    return this.disclosure.getPolicyStatus();
  }

  @RequirePlatformRoles(SystemRole.SUPER_ADMIN)
  @Patch('disclosure/policy')
  updateDisclosurePolicy(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body()
    body: {
      stage3ApprovedByClient: boolean;
      activeMode: DisclosurePolicyMode;
      notes?: string;
    },
  ) {
    if (
      typeof body?.stage3ApprovedByClient !== 'boolean' ||
      !Object.values(DisclosurePolicyMode).includes(body?.activeMode)
    ) {
      throw new BadRequestException('Valid stage3ApprovedByClient and activeMode are required.');
    }
    return this.disclosure.updatePolicyStatus(user.userId, body);
  }

  @RequirePlatformRoles(SystemRole.SUPER_ADMIN)
  @Get('users')
  listUsers(@Query('search') search?: string, @Query('role') role?: string) {
    return this.admin.listUsers({ search, role });
  }

  @RequirePlatformRoles(SystemRole.SUPER_ADMIN)
  @Patch('users/:userId/roles')
  updateUserRoles(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() body: { roleCodes: string[] },
  ) {
    return this.admin.updateUserRoles(user.userId, userId, body?.roleCodes);
  }

  @RequirePlatformRoles(SystemRole.SUPER_ADMIN)
  @Patch('users/:userId/status')
  updateUserAccountStatus(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() body: { status: AccountStatus; reason?: string },
  ) {
    return this.admin.updateUserAccountStatus(user.userId, userId, body?.status, body?.reason);
  }
}

@Module({
  imports: [DisclosureModule, IntegrationsModule, CoreMatchingModule],
  controllers: [AdminController],
  providers: [AdminService],
  exports: [AdminService],
})
export class AdminModule {}
