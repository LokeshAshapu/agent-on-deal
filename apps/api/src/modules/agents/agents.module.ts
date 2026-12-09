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
  Patch,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  CoreAgentApprovalStatus,
  CoreAgentConnectionStatus,
  CoreCollaborationStatus,
  OrganisationType,
  Prisma,
  VerificationStatus,
} from '@prisma/client';
import { SystemRole } from '@aod/types';
import {
  agentDirectoryQuerySchema,
  agentVerificationPresignSchema,
  registerUnifiedAgentSchema,
  submitAgentVerificationSchema,
  updateCoreAgentProfileSchema,
} from '@aod/validation';
import type { Request, Response } from 'express';
import { AuditService } from '../../common/audit/audit.module';
import { AuthenticatedRequestUser, CurrentUser, Public } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthModule, AuthService } from '../auth/auth.module';
import { IntegrationsModule, IntegrationsService } from '../integrations/integrations.module';
import { NotificationsService } from '../notifications/notifications.module';

const UNIFIED_AGENT_ROLES = new Set<string>([
  SystemRole.INDEPENDENT_AGENT,
  SystemRole.AGENCY_AGENT,
  SystemRole.AGENCY_MANAGER,
  SystemRole.AGENCY_OWNER,
]);

const PLATFORM_ADMIN_ROLES = new Set<string>([
  SystemRole.SUPER_ADMIN,
  SystemRole.SUPPORT_ADMIN,
  SystemRole.MODERATION_STAFF,
]);

const REFRESH_COOKIE_NAME = 'aod_refresh_token';

@Injectable()
export class AgentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
    private readonly integrations: IntegrationsService,
    private readonly notifications: NotificationsService,
  ) {}

  async registerUnifiedAgent(
    dto: ReturnType<typeof registerUnifiedAgentSchema.parse>,
    meta: { userAgent?: string; ipAddress?: string },
  ) {
    if (dto.primaryCityId) {
      const cityExists = await this.prisma.city.findUnique({
        where: { id: dto.primaryCityId },
        select: { id: true },
      });
      if (!cityExists) {
        throw new BadRequestException({ code: 'INVALID_CITY', message: 'Invalid primary city ID' });
      }
    }

    // Individual Agent role only (no agency/brokerage split accounts)
    const authResult = await this.auth.register(
      {
        fullName: dto.fullName,
        email: dto.email,
        phone: dto.phone,
        password: dto.password,
        initialRoles: [SystemRole.INDEPENDENT_AGENT],
      },
      meta,
    );

    const userId = authResult.user.id;
    const primaryOrgId = authResult.user.organisations?.[0]?.organisationId ?? null;

    const agentProfile = await this.prisma.agentProfile.create({
      data: {
        userId,
        displayName: dto.fullName,
        agencyOrganisationId: primaryOrgId,
        primaryCityId: dto.primaryCityId ?? null,
        reraRegistrationNumber: dto.reraRegistrationNumber ?? null,
        reraStateCode: dto.reraStateCode ?? null,
        licenseNumber: dto.licenseNumber ?? null,
        experienceYears: dto.experienceYears,
        specialisations: dto.specialisations,
        languages: dto.languages,
        verificationStatus: VerificationStatus.UNVERIFIED,
        approvalStatus: CoreAgentApprovalStatus.PENDING,
      },
      include: {
        primaryCity: { select: { id: true, name: true, slug: true } },
      },
    });

    if (dto.primaryCityId) {
      await this.prisma.agentServiceArea.create({
        data: {
          agentProfileId: agentProfile.id,
          cityId: dto.primaryCityId,
          isPrimary: true,
        },
      });
    }

    await this.notifications.notifyUser({
      userId,
      title: 'Agent Registration Submitted',
      body: 'Verify your email and submit RERA/identity verification to unlock Sell Inventory and Buy Requirement publishing.',
      category: 'AGENT_ONBOARDING',
      actionUrl: '/profile',
    });

    await this.notifications.notifyPlatformAdmins({
      title: 'New Agent Registration Pending Review',
      body: `${dto.fullName} registered as a B2B Real Estate Agent.`,
      category: 'ADMIN_AGENT_REVIEW',
      actionUrl: '/agents',
    });

    return {
      accessToken: authResult.accessToken,
      rawRefresh: authResult.rawRefresh,
      user: authResult.user,
      agentProfile,
    };
  }

  async ensureAgentProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        userRoles: { include: { role: true } },
        profile: true,
        organisationMemberships: {
          where: { status: 'ACTIVE' },
          orderBy: { createdAt: 'asc' },
          take: 1,
        },
        coreAgentProfile: {
          include: {
            primaryCity: { select: { id: true, name: true, slug: true } },
            agencyOrganisation: { select: { id: true, name: true, slug: true } },
            serviceAreas: {
              include: {
                city: { select: { id: true, name: true } },
                locality: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
    });

    if (!user || user.deletedAt) {
      throw new NotFoundException('User account not found');
    }
    const isAgent = user.userRoles.some((ur) => UNIFIED_AGENT_ROLES.has(ur.role.code));
    if (!isAgent) {
      throw new ForbiddenException({
        code: 'AGENT_ROLE_REQUIRED',
        message: 'Unified B2B agent account access is required',
      });
    }

    if (user.coreAgentProfile) {
      return { user, agentProfile: user.coreAgentProfile };
    }

    const created = await this.prisma.agentProfile.create({
      data: {
        userId: user.id,
        displayName: user.fullName,
        bio: user.profile?.bio ?? null,
        avatarUrl: user.profile?.avatarUrl ?? null,
        agencyOrganisationId: user.organisationMemberships[0]?.organisationId ?? null,
        primaryCityId: user.profile?.cityId ?? null,
        reraRegistrationNumber: user.profile?.reraAgentRegistration ?? null,
        experienceYears: user.profile?.experienceYears ?? 0,
        specialisations: user.profile?.specialisations ?? [],
        languages: user.profile?.languages ?? [],
        verificationStatus: user.profile?.verificationStatus ?? VerificationStatus.UNVERIFIED,
        approvalStatus:
          user.status === 'ACTIVE' &&
          user.emailVerified &&
          user.profile?.verificationStatus === VerificationStatus.VERIFIED
            ? CoreAgentApprovalStatus.APPROVED
            : CoreAgentApprovalStatus.PENDING,
      },
      include: {
        primaryCity: { select: { id: true, name: true, slug: true } },
        agencyOrganisation: { select: { id: true, name: true, slug: true } },
        serviceAreas: {
          include: {
            city: { select: { id: true, name: true } },
            locality: { select: { id: true, name: true } },
          },
        },
      },
    });

    return { user, agentProfile: created };
  }

  async assertApprovedActiveAgent(userId: string) {
    const { user, agentProfile } = await this.ensureAgentProfile(userId);
    if (user.status !== 'ACTIVE' || user.deletedAt) {
      throw new ForbiddenException({
        code: 'ACCOUNT_NOT_ACTIVE',
        message: 'Agent account is suspended or inactive',
      });
    }
    if (agentProfile.approvalStatus !== CoreAgentApprovalStatus.APPROVED) {
      throw new ForbiddenException({
        code: 'AGENT_APPROVAL_REQUIRED',
        message: `Agent approval is ${agentProfile.approvalStatus}. Platform approval is required before managing inventory or requirements.`,
      });
    }
    return { user, agentProfile };
  }

  async getAgentReputationStats(userIds: string[]) {
    if (userIds.length === 0) {
      return new Map<string, { verifiedCompletedDealsCount: number; averageRating: number | null; ratingCount: number }>();
    }
    const [closedDeals, closedCoreCollabs, ratings] = await Promise.all([
      this.prisma.dealCollaboration.findMany({
        where: {
          stage: 'DEAL_CLOSED',
          OR: [{ propertyAgentUserId: { in: userIds } }, { requirementAgentUserId: { in: userIds } }],
        },
        select: { propertyAgentUserId: true, requirementAgentUserId: true },
      }),
      this.prisma.coreCollaboration.findMany({
        where: {
          status: CoreCollaborationStatus.CLOSED,
          OR: [{ inventoryAgentUserId: { in: userIds } }, { requirementAgentUserId: { in: userIds } }],
        },
        select: { inventoryAgentUserId: true, requirementAgentUserId: true },
      }),
      this.prisma.review.groupBy({
        by: ['agentUserId'],
        where: {
          agentUserId: { in: userIds },
          status: 'PUBLISHED',
        },
        _avg: { rating: true },
        _count: { _all: true },
      }),
    ]);

    const dealCounts = new Map<string, number>();
    for (const d of closedDeals) {
      dealCounts.set(d.propertyAgentUserId, (dealCounts.get(d.propertyAgentUserId) ?? 0) + 1);
      dealCounts.set(d.requirementAgentUserId, (dealCounts.get(d.requirementAgentUserId) ?? 0) + 1);
    }
    for (const c of closedCoreCollabs) {
      dealCounts.set(c.inventoryAgentUserId, (dealCounts.get(c.inventoryAgentUserId) ?? 0) + 1);
      dealCounts.set(c.requirementAgentUserId, (dealCounts.get(c.requirementAgentUserId) ?? 0) + 1);
    }
    const ratingMap = new Map(
      ratings
        .filter((r) => Boolean(r.agentUserId))
        .map((r) => [
          r.agentUserId as string,
          {
            avg: r._avg?.rating != null ? Number(Number(r._avg.rating).toFixed(1)) : null,
            count: r._count?._all ?? 0,
          },
        ]),
    );

    const result = new Map<string, { verifiedCompletedDealsCount: number; averageRating: number | null; ratingCount: number }>();
    for (const uid of userIds) {
      const r = ratingMap.get(uid);
      result.set(uid, {
        verifiedCompletedDealsCount: dealCounts.get(uid) ?? 0,
        averageRating: r?.avg ?? null,
        ratingCount: r?.count ?? 0,
      });
    }
    return result;
  }

  async getMyProfile(userId: string) {
    const { user, agentProfile } = await this.ensureAgentProfile(userId);
    const stats = (await this.getAgentReputationStats([userId])).get(userId);
    return {
      user: {
        id: user.id,
        fullName: user.fullName,
        slug: user.slug,
        email: user.email,
        phone: user.phone,
        status: user.status,
        emailVerified: user.emailVerified,
        roles: user.userRoles.map((ur) => ur.role.code),
      },
      agentProfile: {
        ...agentProfile,
        verifiedCompletedDealsCount: stats?.verifiedCompletedDealsCount ?? 0,
        averageRating: stats?.averageRating ?? null,
        ratingCount: stats?.ratingCount ?? 0,
      },
    };
  }

  async getRegistrationStatus(userId: string) {
    const { user, agentProfile } = await this.ensureAgentProfile(userId);
    const stats = (await this.getAgentReputationStats([userId])).get(userId);
    return {
      userId: user.id,
      fullName: user.fullName,
      email: user.email,
      emailVerified: user.emailVerified,
      accountStatus: user.status,
      approvalStatus: agentProfile.approvalStatus,
      verificationStatus: agentProfile.verificationStatus,
      approvalNotes: agentProfile.approvalNotes,
      submittedForVerificationAt: agentProfile.submittedForVerificationAt,
      reviewedAt: agentProfile.reviewedAt,
      hasReraDoc: Boolean(agentProfile.reraCertificateObjectKey),
      hasGovId: Boolean(agentProfile.governmentIdObjectKey),
      canOperate:
        user.status === 'ACTIVE' && agentProfile.approvalStatus === CoreAgentApprovalStatus.APPROVED,
      verifiedCompletedDealsCount: stats?.verifiedCompletedDealsCount ?? 0,
      averageRating: stats?.averageRating ?? null,
      ratingCount: stats?.ratingCount ?? 0,
    };
  }

  async updateMyProfile(
    userId: string,
    dto: ReturnType<typeof updateCoreAgentProfileSchema.parse>,
  ) {
    const { agentProfile } = await this.ensureAgentProfile(userId);

    if (dto.primaryCityId) {
      const city = await this.prisma.city.findUnique({ where: { id: dto.primaryCityId } });
      if (!city) throw new BadRequestException('Invalid primaryCityId');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.serviceAreas) {
        for (const area of dto.serviceAreas) {
          const city = await tx.city.findUnique({ where: { id: area.cityId }, select: { id: true } });
          if (!city) throw new BadRequestException(`Invalid service area cityId: ${area.cityId}`);
          if (area.localityId) {
            const loc = await tx.locality.findFirst({
              where: { id: area.localityId, cityId: area.cityId },
              select: { id: true },
            });
            if (!loc) {
              throw new BadRequestException(
                `Locality ${area.localityId} does not belong to city ${area.cityId}`,
              );
            }
          }
        }
        await tx.agentServiceArea.deleteMany({ where: { agentProfileId: agentProfile.id } });
        for (const area of dto.serviceAreas) {
          await tx.agentServiceArea.create({
            data: {
              agentProfileId: agentProfile.id,
              cityId: area.cityId,
              localityId: area.localityId ?? null,
              isPrimary: Boolean(area.isPrimary),
            },
          });
        }
      }

      if (dto.displayName) {
        await tx.user.update({
          where: { id: userId },
          data: { fullName: dto.displayName },
        });
      }

      return tx.agentProfile.update({
        where: { id: agentProfile.id },
        data: {
          ...(dto.displayName !== undefined ? { displayName: dto.displayName } : {}),
          ...(dto.bio !== undefined ? { bio: dto.bio } : {}),
          ...(dto.avatarUrl !== undefined ? { avatarUrl: dto.avatarUrl } : {}),
          ...(dto.primaryCityId !== undefined ? { primaryCityId: dto.primaryCityId } : {}),
          ...(dto.licenseNumber !== undefined ? { licenseNumber: dto.licenseNumber } : {}),
          ...(dto.reraRegistrationNumber !== undefined
            ? { reraRegistrationNumber: dto.reraRegistrationNumber }
            : {}),
          ...(dto.reraStateCode !== undefined ? { reraStateCode: dto.reraStateCode } : {}),
          ...(dto.experienceYears !== undefined ? { experienceYears: dto.experienceYears } : {}),
          ...(dto.specialisations !== undefined ? { specialisations: dto.specialisations } : {}),
          ...(dto.languages !== undefined ? { languages: dto.languages } : {}),
          ...(dto.isNetworkDirectoryVisible !== undefined
            ? { isNetworkDirectoryVisible: dto.isNetworkDirectoryVisible }
            : {}),
          ...(dto.showCompanyNamePublicly !== undefined
            ? { showCompanyNamePublicly: dto.showCompanyNamePublicly }
            : {}),
          ...(dto.preferredContactChannel !== undefined
            ? { preferredContactChannel: dto.preferredContactChannel }
            : {}),
        },
        include: {
          primaryCity: { select: { id: true, name: true, slug: true } },
          agencyOrganisation: { select: { id: true, name: true, slug: true } },
          serviceAreas: {
            include: {
              city: { select: { id: true, name: true } },
              locality: { select: { id: true, name: true } },
            },
          },
        },
      });
    });

    return updated;
  }

  async presignVerificationUpload(
    userId: string,
    dto: ReturnType<typeof agentVerificationPresignSchema.parse>,
  ) {
    await this.ensureAgentProfile(userId);
    const cleanName = dto.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const objectKey = `verification/${userId}/${dto.documentType.toLowerCase()}-${Date.now()}-${cleanName}`;
    return this.integrations.createPresignedUpload({
      objectKey,
      contentType: dto.contentType,
      visibility: 'private',
    });
  }

  async submitVerification(
    userId: string,
    dto: ReturnType<typeof submitAgentVerificationSchema.parse>,
  ) {
    const { user, agentProfile } = await this.ensureAgentProfile(userId);
    const ownedPrefix = `verification/${userId}/`;
    if (dto.reraCertificateObjectKey && !dto.reraCertificateObjectKey.startsWith(ownedPrefix)) {
      throw new ForbiddenException({
        code: 'OBJECT_KEY_FORBIDDEN',
        message: 'Verification document objectKey does not belong to current agent',
      });
    }
    if (dto.governmentIdObjectKey && !dto.governmentIdObjectKey.startsWith(ownedPrefix)) {
      throw new ForbiddenException({
        code: 'OBJECT_KEY_FORBIDDEN',
        message: 'Identity document objectKey does not belong to current agent',
      });
    }

    const updated = await this.prisma.agentProfile.update({
      where: { id: agentProfile.id },
      data: {
        ...(dto.reraRegistrationNumber !== undefined
          ? { reraRegistrationNumber: dto.reraRegistrationNumber }
          : {}),
        ...(dto.reraStateCode !== undefined ? { reraStateCode: dto.reraStateCode } : {}),
        ...(dto.licenseNumber !== undefined ? { licenseNumber: dto.licenseNumber } : {}),
        ...(dto.reraCertificateObjectKey !== undefined
          ? { reraCertificateObjectKey: dto.reraCertificateObjectKey }
          : {}),
        ...(dto.reraCertificateFileName !== undefined
          ? { reraCertificateFileName: dto.reraCertificateFileName }
          : {}),
        ...(dto.governmentIdObjectKey !== undefined
          ? { governmentIdObjectKey: dto.governmentIdObjectKey }
          : {}),
        verificationStatus: VerificationStatus.PENDING,
        approvalStatus:
          agentProfile.approvalStatus === CoreAgentApprovalStatus.APPROVED
            ? CoreAgentApprovalStatus.APPROVED
            : CoreAgentApprovalStatus.UNDER_REVIEW,
        submittedForVerificationAt: new Date(),
        approvalNotes: dto.notes ?? agentProfile.approvalNotes,
      },
    });

    await this.audit.log({
      actorUserId: userId,
      action: 'CORE_AGENT_VERIFICATION_SUBMITTED',
      resourceType: 'AGENT_PROFILE',
      resourceId: agentProfile.id,
      metadata: {
        hasReraCert: Boolean(updated.reraCertificateObjectKey),
        hasGovId: Boolean(updated.governmentIdObjectKey),
      },
    });

    await this.notifications.notifyPlatformAdmins({
      title: 'Agent Verification Submitted',
      body: `${user.fullName} submitted verification credentials for review.`,
      category: 'ADMIN_VERIFICATION',
      actionUrl: '/agents',
    });

    return updated;
  }

  async downloadOwnVerificationDoc(userId: string, docType: string) {
    const { agentProfile } = await this.ensureAgentProfile(userId);
    const normalized = docType.toUpperCase();
    const objectKey =
      normalized === 'RERA_CERTIFICATE'
        ? agentProfile.reraCertificateObjectKey
        : normalized === 'GOVERNMENT_ID'
          ? agentProfile.governmentIdObjectKey
          : null;

    if (!objectKey) {
      throw new NotFoundException('Verification document not uploaded');
    }
    const clean = objectKey.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!clean.startsWith(`verification/${userId}/`)) {
      throw new ForbiddenException('Invalid verification document key scope');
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
    return signed;
  }

  async getMyDashboard(userId: string) {
    const { user, agentProfile } = await this.ensureAgentProfile(userId);
    const [
      unreadNotifications,
      inventoryByStatus,
      recentInventory,
      requirementsByStatus,
      recentRequirements,
      activeCollaborationsCount,
      pendingIncomingMatchesCount,
    ] = await Promise.all([
      this.prisma.notification.count({ where: { userId, readAt: null } }),
      this.prisma.propertyInventory.groupBy({
        by: ['status'],
        where: { agentUserId: userId, deletedAt: null },
        _count: { _all: true },
      }),
      this.prisma.propertyInventory.findMany({
        where: { agentUserId: userId, deletedAt: null },
        orderBy: { updatedAt: 'desc' },
        take: 5,
        select: {
          id: true,
          title: true,
          slug: true,
          status: true,
          propertyType: true,
          purpose: true,
          approxAreaLabel: true,
          askingPrice: true,
          currency: true,
          updatedAt: true,
        },
      }),
      this.prisma.coreRequirement.groupBy({
        by: ['status'],
        where: { agentUserId: userId, deletedAt: null },
        _count: { _all: true },
      }),
      this.prisma.coreRequirement.findMany({
        where: { agentUserId: userId, deletedAt: null },
        orderBy: { updatedAt: 'desc' },
        take: 5,
        include: {
          city: { select: { id: true, name: true } },
        },
      }),
      this.prisma.coreCollaboration.count({
        where: {
          status: CoreCollaborationStatus.ACTIVE,
          OR: [{ inventoryAgentUserId: userId }, { requirementAgentUserId: userId }],
        },
      }),
      this.prisma.coreMatch.count({
        where: {
          status: 'REQUESTED',
          OR: [{ inventoryAgentUserId: userId }, { requirementAgentUserId: userId }],
          NOT: { requestedByUserId: userId },
        },
      }),
    ]);

    return {
      agent: {
        userId: user.id,
        fullName: user.fullName,
        email: user.email,
        emailVerified: user.emailVerified,
        accountStatus: user.status,
        approvalStatus: agentProfile.approvalStatus,
        verificationStatus: agentProfile.verificationStatus,
        primaryCity: agentProfile.primaryCity,
        canOperateInventoryAndRequirements:
          user.status === 'ACTIVE' && agentProfile.approvalStatus === CoreAgentApprovalStatus.APPROVED,
      },
      capabilities: {
        sellInventoryEnabled:
          user.status === 'ACTIVE' && agentProfile.approvalStatus === CoreAgentApprovalStatus.APPROVED,
        buyRequirementsEnabled:
          user.status === 'ACTIVE' && agentProfile.approvalStatus === CoreAgentApprovalStatus.APPROVED,
      },
      metrics: {
        unreadNotifications,
        inventoryTotal: inventoryByStatus.reduce((acc, row) => acc + row._count._all, 0),
        inventoryByStatus: Object.fromEntries(inventoryByStatus.map((r) => [r.status, r._count._all])),
        requirementsTotal: requirementsByStatus.reduce((acc, row) => acc + row._count._all, 0),
        requirementsByStatus: Object.fromEntries(requirementsByStatus.map((r) => [r.status, r._count._all])),
        activeCollaborationsCount,
        pendingIncomingMatchesCount,
      },
      recentInventory: recentInventory.map((i) => ({ ...i, askingPrice: Number(i.askingPrice) })),
      recentRequirements: recentRequirements.map((r) => ({
        id: r.id,
        title: r.title,
        status: r.status,
        propertyType: r.propertyType,
        purpose: r.purpose,
        city: r.city,
        budgetMin: Number(r.budgetMin),
        budgetMax: Number(r.budgetMax),
        currency: r.currency,
        updatedAt: r.updatedAt,
      })),
    };
  }

  async listInventoryCities(caller: AuthenticatedRequestUser, stateId?: string) {
    const isAdmin = caller.roles.some((r) => PLATFORM_ADMIN_ROLES.has(r));
    if (!isAdmin) {
      await this.assertApprovedActiveAgent(caller.userId);
    }

    const grouped = await this.prisma.propertyInventory.groupBy({
      by: ['cityId'],
      where: {
        deletedAt: null,
        status: 'OPEN_FOR_MATCHING',
        ...(stateId ? { stateId } : {}),
      },
      _count: { _all: true },
    });

    if (grouped.length === 0) return [];

    const cities = await this.prisma.city.findMany({
      where: { id: { in: grouped.map((g) => g.cityId) } },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        stateId: true,
        state: { select: { name: true } },
      },
    });

    const countByCityId = new Map(grouped.map((g) => [g.cityId, g._count?._all ?? 0]));
    return cities.map((c) => ({
      id: c.id,
      name: c.name,
      stateId: c.stateId,
      stateName: c.state.name,
      inventoryCount: countByCityId.get(c.id) ?? 0,
    }));
  }

  async getNetworkDirectory(
    caller: AuthenticatedRequestUser,
    query: ReturnType<typeof agentDirectoryQuerySchema.parse>,
  ) {
    const isAdmin = caller.roles.some((r) => PLATFORM_ADMIN_ROLES.has(r));
    if (!isAdmin) {
      await this.assertApprovedActiveAgent(caller.userId);
    }

    const andClauses: Prisma.AgentProfileWhereInput[] = [];
    if (query.stateId) {
      andClauses.push({
        OR: [
          { primaryCity: { stateId: query.stateId } },
          { serviceAreas: { some: { city: { stateId: query.stateId } } } },
          {
            inventories: {
              some: {
                deletedAt: null,
                status: 'OPEN_FOR_MATCHING',
                stateId: query.stateId,
              },
            },
          },
        ],
      });
    }
    if (query.cityId) {
      andClauses.push({
        OR: [
          { primaryCityId: query.cityId },
          { serviceAreas: { some: { cityId: query.cityId } } },
          {
            inventories: {
              some: {
                deletedAt: null,
                status: 'OPEN_FOR_MATCHING',
                cityId: query.cityId,
              },
            },
          },
        ],
      });
    }
    if (query.search) {
      andClauses.push({
        OR: [
          { displayName: { contains: query.search, mode: 'insensitive' } },
          { bio: { contains: query.search, mode: 'insensitive' } },
          { specialisations: { has: query.search } },
          {
            inventories: {
              some: {
                deletedAt: null,
                OR: [
                  { title: { contains: query.search, mode: 'insensitive' } },
                  { summary: { contains: query.search, mode: 'insensitive' } },
                  { approxAreaLabel: { contains: query.search, mode: 'insensitive' } },
                ],
              },
            },
          },
          {
            requirements: {
              some: {
                deletedAt: null,
                OR: [
                  { title: { contains: query.search, mode: 'insensitive' } },
                  { summary: { contains: query.search, mode: 'insensitive' } },
                ],
              },
            },
          },
        ],
      });
    }

    const where: Prisma.AgentProfileWhereInput = {
      isNetworkDirectoryVisible: true,
      approvalStatus: CoreAgentApprovalStatus.APPROVED,
      user: { status: 'ACTIVE', deletedAt: null },
      ...(query.verifiedOnly ? { verificationStatus: VerificationStatus.VERIFIED } : {}),
      ...(andClauses.length > 0 ? { AND: andClauses } : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.agentProfile.count({ where }),
      this.prisma.agentProfile.findMany({
        where,
        orderBy: [{ rankingScore: 'desc' }, { updatedAt: 'desc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        select: {
          id: true,
          userId: true,
          displayName: true,
          bio: true,
          avatarUrl: true,
          experienceYears: true,
          specialisations: true,
          languages: true,
          verificationStatus: true,
          approvalStatus: true,
          showCompanyNamePublicly: true,
          preferredContactChannel: true,
          rankingScore: true,
          reraRegistrationNumber: true,
          licenseNumber: true,
          primaryCity: { select: { id: true, name: true, slug: true } },
          agencyOrganisation: { select: { id: true, name: true, slug: true } },
          user: {
            select: {
              id: true,
              fullName: true,
              slug: true,
            },
          },
          _count: {
            select: {
              inventories: { where: { status: 'OPEN_FOR_MATCHING', deletedAt: null } },
              requirements: { where: { status: 'OPEN_FOR_MATCHING', deletedAt: null } },
            },
          },
        },
      }),
    ]);

    const statsMap = await this.getAgentReputationStats(rows.map((r) => r.userId));

    // Strictly scrub PII (no email, phone, raw license numbers, or objectKeys in directory)
    const items = rows.map((row) => {
      const stats = statsMap.get(row.userId);
      return {
        agentProfileId: row.id,
        userId: row.userId,
        fullName: row.displayName || row.user.fullName,
        slug: row.user.slug,
        avatarUrl: row.avatarUrl,
        bio: row.bio,
        primaryCity: row.primaryCity,
        experienceYears: row.experienceYears,
        specialisations: row.specialisations,
        languages: row.languages,
        verificationStatus: row.verificationStatus,
        approvalStatus: row.approvalStatus,
        hasVerifiedRera: row.verificationStatus === VerificationStatus.VERIFIED && Boolean(row.reraRegistrationNumber),
        hasLicense: Boolean(row.licenseNumber),
        agencyName: row.showCompanyNamePublicly ? row.agencyOrganisation?.name ?? null : null,
        preferredContactChannel: row.preferredContactChannel,
        rankingScore: row.rankingScore,
        verifiedCompletedDealsCount: stats?.verifiedCompletedDealsCount ?? 0,
        averageRating: stats?.averageRating ?? null,
        openInventoryCount: row._count.inventories,
        openRequirementCount: row._count.requirements,
        contactRedactedUntilStage2: true,
      };
    });

    return {
      items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async listDirectConnections(userId: string) {
    await this.assertApprovedActiveAgent(userId);
    const rows = await this.prisma.coreAgentConnection.findMany({
      where: {
        OR: [{ requesterUserId: userId }, { recipientUserId: userId }],
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        requester: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            coreAgentProfile: {
              select: {
                displayName: true,
                avatarUrl: true,
                bio: true,
                verificationStatus: true,
                experienceYears: true,
                specialisations: true,
                primaryCity: { select: { name: true } },
                agencyOrganisation: { select: { name: true } },
              },
            },
          },
        },
        recipient: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            coreAgentProfile: {
              select: {
                displayName: true,
                avatarUrl: true,
                bio: true,
                verificationStatus: true,
                experienceYears: true,
                specialisations: true,
                primaryCity: { select: { name: true } },
                agencyOrganisation: { select: { name: true } },
              },
            },
          },
        },
        conversations: { select: { id: true }, take: 1 },
      },
    });

    return rows.map((c) => {
      const other = c.requesterUserId === userId ? c.recipient : c.requester;
      const prof = other.coreAgentProfile;
      const accepted = c.status === CoreAgentConnectionStatus.ACCEPTED;
      return {
        id: c.id,
        status: c.status,
        requesterUserId: c.requesterUserId,
        recipientUserId: c.recipientUserId,
        awaitingMyResponse:
          c.status === CoreAgentConnectionStatus.PENDING && c.recipientUserId === userId,
        note: c.note,
        createdAt: c.createdAt,
        respondedAt: c.respondedAt,
        conversationId: c.conversations[0]?.id ?? null,
        partnerProfile: {
          userId: other.id,
          fullName: prof?.displayName || other.fullName,
          avatarUrl: prof?.avatarUrl ?? null,
          bio: prof?.bio ?? null,
          verificationStatus: prof?.verificationStatus ?? 'PENDING',
          experienceYears: prof?.experienceYears ?? 0,
          specialisations: prof?.specialisations ?? [],
          primaryCityName: prof?.primaryCity?.name ?? null,
          agencyName: prof?.agencyOrganisation?.name ?? null,
          email: accepted ? other.email : null,
          phone: accepted ? other.phone : null,
        },
      };
    });
  }

  async getConnectedPartnerProfile(userId: string, partnerUserId: string) {
    await this.assertApprovedActiveAgent(userId);
    const connection = await this.prisma.coreAgentConnection.findFirst({
      where: {
        status: CoreAgentConnectionStatus.ACCEPTED,
        OR: [
          { requesterUserId: userId, recipientUserId: partnerUserId },
          { requesterUserId: partnerUserId, recipientUserId: userId },
        ],
      },
      include: { conversations: { select: { id: true }, take: 1 } },
    });

    if (!connection) {
      throw new ForbiddenException(
        'Connect and wait for partner acceptance before viewing their full profile.',
      );
    }

    const partner = await this.prisma.user.findUnique({
      where: { id: partnerUserId },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        coreAgentProfile: {
          select: {
            displayName: true,
            avatarUrl: true,
            bio: true,
            verificationStatus: true,
            experienceYears: true,
            specialisations: true,
            reraRegistrationNumber: true,
            licenseNumber: true,
            primaryCity: { select: { id: true, name: true } },
            agencyOrganisation: { select: { id: true, name: true } },
          },
        },
      },
    });
    if (!partner || !partner.coreAgentProfile) {
      throw new NotFoundException('Partner agent profile not found');
    }

    const [inventories, requirements] = await Promise.all([
      this.prisma.propertyInventory.findMany({
        where: { agentUserId: partnerUserId, deletedAt: null, status: 'OPEN_FOR_MATCHING' },
        orderBy: { updatedAt: 'desc' },
        take: 24,
        select: {
          id: true,
          title: true,
          summary: true,
          approxAreaLabel: true,
          askingPrice: true,
          currency: true,
          category: true,
          propertyType: true,
          purpose: true,
          bedrooms: true,
          builtUpAreaSqFt: true,
          media: {
            orderBy: { sortOrder: 'asc' },
            take: 1,
            select: { id: true, url: true, caption: true },
          },
        },
      }),
      this.prisma.coreRequirement.findMany({
        where: { agentUserId: partnerUserId, deletedAt: null, status: 'OPEN_FOR_MATCHING' },
        orderBy: { updatedAt: 'desc' },
        take: 24,
        select: {
          id: true,
          title: true,
          summary: true,
          category: true,
          propertyType: true,
          purpose: true,
          budgetMin: true,
          budgetMax: true,
          currency: true,
          minBedrooms: true,
          city: { select: { name: true } },
          preferredLocalities: { select: { locality: { select: { name: true } } } },
        },
      }),
    ]);

    const inventoryIds = inventories.map((i) => i.id);
    const collaborations =
      inventoryIds.length > 0
        ? await this.prisma.coreCollaboration.findMany({
            where: {
              OR: [{ inventoryAgentUserId: userId }, { requirementAgentUserId: userId }],
              match: { inventoryId: { in: inventoryIds } },
            },
            select: {
              id: true,
              match: { select: { inventoryId: true } },
            },
          })
        : [];
    const collabByInventoryId = new Map(
      collaborations.map((c) => [c.match.inventoryId, c.id]),
    );

    const prof = partner.coreAgentProfile;
    return {
      conversationId: connection.conversations[0]?.id ?? null,
      agent: {
        userId: partner.id,
        fullName: prof.displayName || partner.fullName,
        email: partner.email,
        phone: partner.phone,
        avatarUrl: prof.avatarUrl,
        bio: prof.bio,
        verificationStatus: prof.verificationStatus,
        experienceYears: prof.experienceYears,
        specialisations: prof.specialisations,
        hasVerifiedRera: Boolean(prof.reraRegistrationNumber && prof.verificationStatus === 'VERIFIED'),
        hasLicense: Boolean(prof.licenseNumber),
        primaryCityName: prof.primaryCity?.name ?? null,
        agencyName: prof.agencyOrganisation?.name ?? null,
      },
      inventories: inventories.map((i) => ({
        ...i,
        askingPrice: Number(i.askingPrice),
        collaborationId: collabByInventoryId.get(i.id) ?? null,
      })),
      requirements: requirements.map((r) => ({
        ...r,
        budgetMin: Number(r.budgetMin),
        budgetMax: Number(r.budgetMax),
        preferredLocalityNames: r.preferredLocalities.map((l) => l.locality.name),
      })),
    };
  }

  async requestDirectConnection(
    userId: string,
    recipientUserId: string,
    note?: string,
  ) {
    const actor = await this.assertApprovedActiveAgent(userId);
    if (recipientUserId === userId) {
      throw new BadRequestException('You cannot connect with yourself');
    }
    const target = await this.prisma.user.findUnique({
      where: { id: recipientUserId },
      include: { coreAgentProfile: true },
    });
    if (!target || target.deletedAt || !target.coreAgentProfile) {
      throw new NotFoundException('Partner agent not found');
    }

    const existing = await this.prisma.coreAgentConnection.findFirst({
      where: {
        OR: [
          { requesterUserId: userId, recipientUserId },
          { requesterUserId: recipientUserId, recipientUserId: userId },
        ],
      },
    });
    if (existing) {
      if (existing.status === CoreAgentConnectionStatus.ACCEPTED) {
        throw new ConflictException('You are already connected with this agent');
      }
      if (existing.status === CoreAgentConnectionStatus.PENDING) {
        throw new ConflictException('A connection request is already pending with this agent');
      }
      const reopened = await this.prisma.coreAgentConnection.update({
        where: { id: existing.id },
        data: {
          requesterUserId: userId,
          recipientUserId,
          status: CoreAgentConnectionStatus.PENDING,
          note: note?.trim() || null,
          respondedAt: null,
        },
      });
      await this.notifications.notifyUser({
        userId: recipientUserId,
        category: 'COLLABORATION',
        title: 'New Agent Connection Request',
        body: `${actor.user.fullName} sent you a connection request in Partner Discovery.`,
        actionUrl: '/directory',
      });
      return reopened;
    }

    const created = await this.prisma.coreAgentConnection.create({
      data: {
        requesterUserId: userId,
        recipientUserId,
        status: CoreAgentConnectionStatus.PENDING,
        note: note?.trim() || null,
      },
    });
    await this.notifications.notifyUser({
      userId: recipientUserId,
      category: 'COLLABORATION',
      title: 'New Agent Connection Request',
      body: `${actor.user.fullName} sent you a connection request in Partner Discovery.`,
      actionUrl: '/directory',
    });
    return created;
  }

  async respondDirectConnection(
    userId: string,
    connectionId: string,
    decision: 'ACCEPT' | 'DECLINE',
  ) {
    const actor = await this.assertApprovedActiveAgent(userId);
    const conn = await this.prisma.coreAgentConnection.findUnique({
      where: { id: connectionId },
    });
    if (!conn) throw new NotFoundException('Connection request not found');
    if (conn.recipientUserId !== userId) {
      throw new ForbiddenException('Only the recipient agent can respond to this request');
    }
    if (conn.status !== CoreAgentConnectionStatus.PENDING) {
      throw new ConflictException('Connection request has already been resolved');
    }

    const nextStatus =
      decision === 'ACCEPT'
        ? CoreAgentConnectionStatus.ACCEPTED
        : CoreAgentConnectionStatus.DECLINED;

    const updated = await this.prisma.coreAgentConnection.update({
      where: { id: connectionId },
      data: { status: nextStatus, respondedAt: new Date() },
    });

    let conversationId: string | null = null;
    if (decision === 'ACCEPT') {
      const existingConv = await this.prisma.coreConversation.findFirst({
        where: { connectionId: conn.id },
      });
      if (existingConv) {
        conversationId = existingConv.id;
      } else {
        const conv = await this.prisma.coreConversation.create({
          data: {
            connectionId: conn.id,
            participantOneUserId: conn.requesterUserId,
            participantTwoUserId: conn.recipientUserId,
          },
        });
        conversationId = conv.id;
      }
    }

    await this.notifications.notifyUser({
      userId: conn.requesterUserId,
      category: 'COLLABORATION',
      title:
        decision === 'ACCEPT'
          ? 'Agent Connection Accepted'
          : 'Agent Connection Declined',
      body:
        decision === 'ACCEPT'
          ? `${actor.user.fullName} accepted your connection request. You can now view their profile and message them.`
          : `${actor.user.fullName} declined your connection request.`,
      actionUrl: decision === 'ACCEPT' ? '/messages' : '/directory',
    });

    return { connection: updated, conversationId };
  }
}

@ApiTags('core-agents')
@Controller('core/agents')
export class AgentsController {
  constructor(private readonly agents: AgentsService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('register')
  async register(
    @Body(new ZodValidationPipe(registerUnifiedAgentSchema))
    dto: ReturnType<typeof registerUnifiedAgentSchema.parse>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.agents.registerUnifiedAgent(dto, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    const isSecure = process.env.COOKIE_SECURE === 'true';
    res.cookie(REFRESH_COOKIE_NAME, result.rawRefresh, {
      httpOnly: true,
      sameSite: isSecure ? 'none' : 'lax',
      secure: isSecure,
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });
    return {
      accessToken: result.accessToken,
      user: result.user,
      agentProfile: result.agentProfile,
    };
  }

  @ApiBearerAuth()
  @Get('me/dashboard')
  getDashboard(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.agents.getMyDashboard(user.userId);
  }

  @ApiBearerAuth()
  @Get('me/profile')
  getProfile(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.agents.getMyProfile(user.userId);
  }

  @ApiBearerAuth()
  @Get('me/status')
  getRegistrationStatus(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.agents.getRegistrationStatus(user.userId);
  }

  @ApiBearerAuth()
  @Patch('me/profile')
  updateProfile(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(updateCoreAgentProfileSchema))
    dto: ReturnType<typeof updateCoreAgentProfileSchema.parse>,
  ) {
    return this.agents.updateMyProfile(user.userId, dto);
  }

  @ApiBearerAuth()
  @Post('me/verification/presign')
  presignVerification(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(agentVerificationPresignSchema))
    dto: ReturnType<typeof agentVerificationPresignSchema.parse>,
  ) {
    return this.agents.presignVerificationUpload(user.userId, dto);
  }

  @ApiBearerAuth()
  @Post('me/verification/submit')
  submitVerification(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(submitAgentVerificationSchema))
    dto: ReturnType<typeof submitAgentVerificationSchema.parse>,
  ) {
    return this.agents.submitVerification(user.userId, dto);
  }

  @ApiBearerAuth()
  @Get('me/verification/:docType/download')
  downloadOwnVerificationDoc(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('docType') docType: string,
  ) {
    return this.agents.downloadOwnVerificationDoc(user.userId, docType);
  }

  @ApiBearerAuth()
  @Get('directory/inventory-cities')
  listInventoryCities(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Query('stateId') stateId?: string,
  ) {
    return this.agents.listInventoryCities(user, stateId);
  }

  @ApiBearerAuth()
  @Get('directory')
  listDirectory(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Query(new ZodValidationPipe(agentDirectoryQuerySchema))
    query: ReturnType<typeof agentDirectoryQuerySchema.parse>,
  ) {
    return this.agents.getNetworkDirectory(user, query);
  }

  @ApiBearerAuth()
  @Get('connections/mine')
  listDirectConnections(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.agents.listDirectConnections(user.userId);
  }

  @ApiBearerAuth()
  @Post('connections/request')
  requestDirectConnection(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body() body: { recipientUserId: string; note?: string },
  ) {
    if (!body?.recipientUserId) {
      throw new BadRequestException('recipientUserId is required');
    }
    return this.agents.requestDirectConnection(user.userId, body.recipientUserId, body.note);
  }

  @ApiBearerAuth()
  @Post('connections/:connectionId/respond')
  respondDirectConnection(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('connectionId') connectionId: string,
    @Body() body: { decision: 'ACCEPT' | 'DECLINE' },
  ) {
    if (body?.decision !== 'ACCEPT' && body?.decision !== 'DECLINE') {
      throw new BadRequestException('decision must be ACCEPT or DECLINE');
    }
    return this.agents.respondDirectConnection(user.userId, connectionId, body.decision);
  }

  @ApiBearerAuth()
  @Get('connections/:partnerUserId/profile')
  getConnectedPartnerProfile(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('partnerUserId') partnerUserId: string,
  ) {
    return this.agents.getConnectedPartnerProfile(user.userId, partnerUserId);
  }
}

@Module({
  imports: [AuthModule, IntegrationsModule],
  controllers: [AgentsController],
  providers: [AgentsService],
  exports: [AgentsService],
})
export class AgentsModule {}
