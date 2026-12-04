import * as crypto from 'node:crypto';
import {
  BadRequestException,
  Body,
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
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  AccountStatus,
  CmsPublishStatus,
  ListingStatus,
  Prisma,
  TicketStatus,
  VerificationStatus,
} from '@prisma/client';
import { PERMISSIONS, SystemRole } from '@aod/types';
import {
  createReportSchema,
  createReviewSchema,
  createSupportTicketSchema,
  moderateEntitySchema,
  presignVerificationUploadSchema,
  resolveReportSchema,
  reviewVerificationCaseSchema,
  submitVerificationCaseSchema,
  updateSupportTicketSchema,
  updateUserStatusSchema,
  upsertBlogSchema,
  upsertCmsSectionSchema,
} from '@aod/validation';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RedisService } from '../../common/redis/redis.module';
import { AuditService } from '../../common/audit/audit.module';
import {
  AuthenticatedRequestUser,
  CurrentUser,
  Public,
  RequirePermissions,
  RequirePlatformRoles,
} from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { IntegrationsModule, IntegrationsService } from '../integrations/integrations.module';
import { mapListingToSummary } from '../properties/properties.module';

@Injectable()
export class OperationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
    private readonly integrations: IntegrationsService,
  ) {}

  async getPublicHomepageData() {
    const [
      heroSection,
      featuredProperties,
      verifiedProperties,
      recentProperties,
      featuredProjects,
      popularLocalities,
      featuredAgencies,
      blogs,
      faqs,
      testimonials,
    ] = await Promise.all([
      this.prisma.cmsSection.findFirst({
        where: { sectionKey: 'home_hero', status: CmsPublishStatus.PUBLISHED },
      }),
      this.prisma.propertyListing.findMany({
        where: { listingStatus: ListingStatus.PUBLISHED, deletedAt: null, isFeatured: true },
        include: {
          property: { include: { city: true, locality: true, state: true } },
          media: { orderBy: { sortOrder: 'asc' } },
          createdBy: { select: { id: true, fullName: true, slug: true, profile: { select: { verificationStatus: true } } } },
          organisation: { select: { id: true, name: true, slug: true, verificationStatus: true } },
        },
        take: 6,
      }),
      this.prisma.propertyListing.findMany({
        where: {
          listingStatus: ListingStatus.PUBLISHED,
          deletedAt: null,
          verificationStatus: VerificationStatus.VERIFIED,
        },
        include: {
          property: { include: { city: true, locality: true, state: true } },
          media: { orderBy: { sortOrder: 'asc' } },
          createdBy: { select: { id: true, fullName: true, slug: true, profile: { select: { verificationStatus: true } } } },
          organisation: { select: { id: true, name: true, slug: true, verificationStatus: true } },
        },
        take: 6,
      }),
      this.prisma.propertyListing.findMany({
        where: { listingStatus: ListingStatus.PUBLISHED, deletedAt: null },
        include: {
          property: { include: { city: true, locality: true, state: true } },
          media: { orderBy: { sortOrder: 'asc' } },
          createdBy: { select: { id: true, fullName: true, slug: true, profile: { select: { verificationStatus: true } } } },
          organisation: { select: { id: true, name: true, slug: true, verificationStatus: true } },
        },
        orderBy: { publishedAt: 'desc' },
        take: 6,
      }),
      this.prisma.project.findMany({
        where: { status: ListingStatus.PUBLISHED, deletedAt: null },
        include: {
          developer: {
            include: {
              organisation: { select: { id: true, name: true, slug: true, verificationStatus: true } },
            },
          },
          city: true,
          locality: true,
          media: true,
        },
        take: 4,
      }),
      this.prisma.locality.findMany({
        where: { isPopular: true },
        include: { city: true, _count: { select: { properties: true } } },
        take: 8,
      }),
      this.prisma.organisation.findMany({
        where: { type: 'AGENCY', isFeatured: true, deletedAt: null },
        select: {
          id: true,
          slug: true,
          name: true,
          tagline: true,
          verificationStatus: true,
          city: { select: { id: true, name: true, slug: true } },
          _count: { select: { listings: true, members: true } },
        },
        take: 4,
      }),
      this.prisma.blogPost.findMany({ where: { status: CmsPublishStatus.PUBLISHED }, take: 4, orderBy: { publishedAt: 'desc' } }),
      this.prisma.faqItem.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } }),
      this.prisma.testimonial.findMany({ where: { isActive: true } }),
    ]);

    return {
      heroSection,
      featuredProperties: featuredProperties.map((r) => mapListingToSummary(r, { includeCoordinates: false })),
      verifiedProperties: verifiedProperties.map((r) => mapListingToSummary(r, { includeCoordinates: false })),
      recentProperties: recentProperties.map((r) => mapListingToSummary(r, { includeCoordinates: false })),
      featuredProjects,
      popularLocalities,
      featuredAgencies,
      blogs,
      faqs,
      testimonials,
    };
  }

  async getAdminDashboardOverview() {
    const [
      totalUsers,
      totalListings,
      pendingListings,
      publishedListings,
      openReports,
      pendingVerifications,
      totalProjects,
      totalEnquiries,
      activeSubscriptions,
      revenueAgg,
      recentAuditLogs,
    ] = await Promise.all([
      this.prisma.user.count({ where: { deletedAt: null } }),
      this.prisma.propertyListing.count({ where: { deletedAt: null } }),
      this.prisma.propertyListing.count({
        where: { listingStatus: { in: [ListingStatus.SUBMITTED, ListingStatus.UNDER_REVIEW] }, deletedAt: null },
      }),
      this.prisma.propertyListing.count({ where: { listingStatus: ListingStatus.PUBLISHED, deletedAt: null } }),
      this.prisma.report.count({ where: { status: 'OPEN' } }),
      this.prisma.verificationCase.count({
        where: { status: { in: [VerificationStatus.PENDING, VerificationStatus.UNDER_REVIEW] } },
      }),
      this.prisma.project.count({ where: { deletedAt: null } }),
      this.prisma.enquiry.count(),
      this.prisma.subscription.count({ where: { status: { in: ['ACTIVE', 'TRIALING'] } } }),
      this.prisma.payment.aggregate({
        where: { status: 'CAPTURED' },
        _sum: { amount: true },
      }),
      this.prisma.auditLog.findMany({
        take: 15,
        orderBy: { createdAt: 'desc' },
        include: { actor: { select: { id: true, fullName: true, email: true } } },
      }),
    ]);

    return {
      kpis: {
        totalUsers,
        totalListings,
        pendingListings,
        publishedListings,
        openReports,
        pendingVerifications,
        totalProjects,
        totalEnquiries,
        activeSubscriptions,
        capturedRevenue: Number(revenueAgg._sum.amount ?? 0),
      },
      recentAuditLogs,
      integrations: this.integrations.getIntegrationStatuses(),
    };
  }

  async listModerationQueue() {
    const [listings, reports, projects] = await Promise.all([
      this.prisma.propertyListing.findMany({
        where: { deletedAt: null },
        include: {
          property: { include: { city: true, locality: true } },
          createdBy: { select: { id: true, fullName: true, email: true } },
          organisation: { select: { id: true, name: true } },
        },
        orderBy: { updatedAt: 'desc' },
        take: 50,
      }),
      this.prisma.report.findMany({ orderBy: { createdAt: 'desc' }, take: 40 }),
      this.prisma.project.findMany({
        where: { deletedAt: null },
        include: { developer: { include: { organisation: true } }, city: true },
        orderBy: { updatedAt: 'desc' },
      }),
    ]);

    return { listings, reports, projects };
  }

  async moderateListing(
    moderatorId: string,
    listingId: string,
    body: { action: ListingStatus; reason: string; isFeatured?: boolean },
  ) {
    const listing = await this.prisma.propertyListing.findUnique({ where: { id: listingId } });
    if (!listing) throw new NotFoundException('Listing not found');

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.propertyListing.update({
        where: { id: listingId },
        data: {
          listingStatus: body.action,
          moderationReason: body.reason,
          ...(body.isFeatured !== undefined ? { isFeatured: body.isFeatured } : {}),
          ...(body.action === ListingStatus.PUBLISHED
            ? { publishedAt: new Date(), expiresAt: new Date(Date.now() + 90 * 86400000) }
            : {}),
        },
      });
      await tx.moderationRecord.create({
        data: {
          propertyListingId: listingId,
          moderatorUserId: moderatorId,
          action: body.action,
          reason: body.reason,
        },
      });
      await tx.propertyStatusHistory.create({
        data: {
          propertyListingId: listingId,
          fromStatus: listing.listingStatus,
          toStatus: body.action,
          changedByUserId: moderatorId,
          reason: body.reason,
        },
      });
      return next;
    });

    await this.audit.log({
      actorUserId: moderatorId,
      action: `LISTING_MODERATED_${body.action}`,
      resourceType: 'PROPERTY_LISTING',
      resourceId: listingId,
      metadata: { reason: body.reason },
    });
    return updated;
  }

  async requestVerificationUploadUrl(
    userId: string,
    body: { fileName: string; contentType: string; sizeBytes: number },
  ) {
    const cleanName = body.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const objectKey = `verification/${userId}/${Date.now()}-${cleanName}`;
    return this.integrations.createPresignedUpload({
      objectKey,
      contentType: body.contentType,
      visibility: 'private',
    });
  }

  async submitVerificationCase(
    user: AuthenticatedRequestUser,
    body: { subjectType: string; organisationId?: string; propertyListingId?: string; docType: string; objectKey: string; fileName: string },
  ) {
    const userId = user.userId;
    const cleanKey = (body.objectKey || '').replace(/\\/g, '/').replace(/^\/+/, '').trim();
    if (!cleanKey || cleanKey.includes('..')) {
      throw new BadRequestException({ code: 'INVALID_OBJECT_KEY', message: 'Invalid verification objectKey' });
    }

    if (body.organisationId) {
      const mem = await this.prisma.organisationMember.findUnique({
        where: { organisationId_userId: { organisationId: body.organisationId, userId } },
      });
      if ((!mem || mem.status !== 'ACTIVE') && !user.roles.includes(SystemRole.SUPER_ADMIN)) {
        throw new ForbiddenException('Not an active member of target organisation');
      }
    }

    if (body.propertyListingId) {
      const listing = await this.prisma.propertyListing.findUnique({
        where: { id: body.propertyListingId },
        select: { createdByUserId: true, assignedToUserId: true, organisationId: true },
      });
      if (!listing) throw new NotFoundException('Property listing not found');
      const ownsListing =
        listing.createdByUserId === userId ||
        listing.assignedToUserId === userId ||
        user.roles.includes(SystemRole.SUPER_ADMIN);
      if (!ownsListing) {
        if (!listing.organisationId) {
          throw new ForbiddenException('You do not own this property listing');
        }
        const mem = await this.prisma.organisationMember.findUnique({
          where: { organisationId_userId: { organisationId: listing.organisationId, userId } },
        });
        if (!mem || mem.status !== 'ACTIVE') {
          throw new ForbiddenException('You do not have permission to verify this listing');
        }
      }
    }

    const allowedPrefixes = [`verification/${userId}/`];
    if (body.propertyListingId) allowedPrefixes.push(`listings/${body.propertyListingId}/`);
    if (body.organisationId) allowedPrefixes.push(`organisations/${body.organisationId}/`);
    if (!allowedPrefixes.some((p) => cleanKey.startsWith(p))) {
      throw new ForbiddenException({
        code: 'INVALID_DOCUMENT_SCOPE',
        message: 'Verification document objectKey does not belong to authorized scope',
      });
    }

    return this.prisma.verificationCase.create({
      data: {
        subjectType: body.subjectType,
        subjectUserId: userId,
        organisationId: body.organisationId ?? null,
        propertyListingId: body.propertyListingId ?? null,
        status: VerificationStatus.PENDING,
        documents: {
          create: {
            docType: body.docType,
            objectKey: cleanKey,
            fileName: body.fileName,
            isPrivate: true,
          },
        },
      },
      include: { documents: true },
    });
  }

  async listVerificationCases() {
    return this.prisma.verificationCase.findMany({
      include: {
        subjectUser: { select: { id: true, fullName: true, email: true } },
        organisation: { select: { id: true, name: true, type: true } },
        listing: { select: { id: true, referenceCode: true, title: true } },
        documents: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async reviewVerificationCase(
    reviewerId: string,
    caseId: string,
    body: { status: VerificationStatus; reviewNotes: string },
  ) {
    const existing = await this.prisma.verificationCase.findUnique({ where: { id: caseId } });
    if (!existing) throw new NotFoundException('Verification case not found');

    const updated = await this.prisma.$transaction(async (tx) => {
      const vc = await tx.verificationCase.update({
        where: { id: caseId },
        data: {
          status: body.status,
          reviewerUserId: reviewerId,
          reviewNotes: body.reviewNotes,
          expiresAt: body.status === VerificationStatus.VERIFIED ? new Date(Date.now() + 365 * 86400000) : null,
        },
      });
      if (existing.propertyListingId) {
        await tx.propertyListing.update({
          where: { id: existing.propertyListingId },
          data: { verificationStatus: body.status },
        });
      }
      if (existing.organisationId) {
        await tx.organisation.update({
          where: { id: existing.organisationId },
          data: {
            verificationStatus: body.status,
            verifiedAt: body.status === VerificationStatus.VERIFIED ? new Date() : null,
          },
        });
      }
      if (existing.subjectUserId && existing.subjectType === 'AGENT') {
        await tx.userProfile.updateMany({
          where: { userId: existing.subjectUserId },
          data: {
            verificationStatus: body.status,
            verifiedAt: body.status === VerificationStatus.VERIFIED ? new Date() : null,
          },
        });
      }
      return vc;
    });

    await this.audit.log({
      actorUserId: reviewerId,
      action: `VERIFICATION_${body.status}`,
      resourceType: 'VERIFICATION_CASE',
      resourceId: caseId,
      metadata: { notes: body.reviewNotes },
    });
    return updated;
  }

  async listAdminUsers(q?: string) {
    return this.prisma.user.findMany({
      where: {
        deletedAt: null,
        ...(q
          ? {
              OR: [
                { fullName: { contains: q, mode: 'insensitive' } },
                { email: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        userRoles: { include: { role: true } },
        organisationMemberships: { include: { organisation: { select: { id: true, name: true, type: true } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async updateUserStatus(adminId: string, userId: string, status: AccountStatus, reason: string) {
    const updated = await this.prisma.user.update({ where: { id: userId }, data: { status } });
    await this.audit.log({
      actorUserId: adminId,
      action: `ADMIN_USER_STATUS_${status}`,
      resourceType: 'USER',
      resourceId: userId,
      metadata: { reason },
    });
    return updated;
  }

  async submitReport(userId: string | undefined, dto: ReturnType<typeof createReportSchema.parse>) {
    return this.prisma.report.create({
      data: {
        reporterUserId: userId ?? null,
        targetType: dto.targetType,
        targetId: dto.targetId,
        reasonCategory: dto.reasonCategory,
        details: dto.details,
      },
    });
  }

  async listMySupportTickets(userId: string) {
    return this.prisma.supportTicket.findMany({
      where: { creatorUserId: userId },
      include: { disputes: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listSupportTickets() {
    return this.prisma.supportTicket.findMany({
      include: { creator: { select: { id: true, fullName: true, email: true } }, disputes: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createSupportTicket(userId: string, body: { category: string; subject: string; description: string }) {
    return this.prisma.supportTicket.create({
      data: {
        ticketNumber: `TKT-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        creatorUserId: userId,
        ...body,
      },
    });
  }

  async updateSupportTicket(adminId: string, id: string, body: { status: TicketStatus; resolution?: string }) {
    const updated = await this.prisma.supportTicket.update({ where: { id }, data: body });
    await this.audit.log({
      actorUserId: adminId,
      action: 'SUPPORT_TICKET_UPDATED',
      resourceType: 'SUPPORT_TICKET',
      resourceId: id,
      metadata: body,
    });
    return updated;
  }

  async listCmsBundle() {
    const [sections, blogs, faqs, testimonials, seo] = await Promise.all([
      this.prisma.cmsSection.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.blogPost.findMany({ orderBy: { createdAt: 'desc' } }),
      this.prisma.faqItem.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.testimonial.findMany(),
      this.prisma.seoMetadata.findMany(),
    ]);
    return { sections, blogs, faqs, testimonials, seo };
  }

  async upsertBlogPost(body: {
    slug: string;
    title: string;
    excerpt: string;
    body: string;
    category: string;
    status: CmsPublishStatus;
  }) {
    return this.prisma.blogPost.upsert({
      where: { slug: body.slug },
      update: {
        ...body,
        publishedAt: body.status === CmsPublishStatus.PUBLISHED ? new Date() : null,
      },
      create: {
        ...body,
        publishedAt: body.status === CmsPublishStatus.PUBLISHED ? new Date() : null,
      },
    });
  }

  async upsertCmsSection(
    sectionKey: string,
    body: { title: string; subtitle?: string; status: CmsPublishStatus; payloadJson: Record<string, unknown> },
  ) {
    return this.prisma.cmsSection.upsert({
      where: { sectionKey },
      update: {
        title: body.title,
        subtitle: body.subtitle,
        status: body.status,
        payloadJson: body.payloadJson as Prisma.InputJsonValue,
      },
      create: {
        sectionKey,
        title: body.title,
        subtitle: body.subtitle,
        status: body.status,
        payloadJson: body.payloadJson as Prisma.InputJsonValue,
      },
    });
  }

  async getHealthStatus() {
    let dbStatus = 'down';
    if (process.env.SKIP_DB_CONNECT === 'true') {
      dbStatus = 'skipped';
    } else {
      try {
        await Promise.race([
          this.prisma.$queryRaw`SELECT 1`,
          new Promise((_, reject) => setTimeout(() => reject(new Error('DB ping timeout')), 1500)),
        ]);
        dbStatus = 'ok';
      } catch {
        dbStatus = 'down';
      }
    }
    const redisStatus = await this.redis.ping();
    return {
      status: dbStatus === 'ok' ? 'healthy' : 'degraded',
      service: 'agent-on-deal-api',
      uptimeSeconds: Math.round(process.uptime()),
      dependencies: {
        postgresql: dbStatus,
        redis: redisStatus,
      },
      timestamp: new Date().toISOString(),
    };
  }

  async moderateProject(
    moderatorId: string,
    projectId: string,
    body: { action: ListingStatus; reason: string; isFeatured?: boolean },
  ) {
    const project = await this.prisma.project.findUnique({ where: { id: projectId } });
    if (!project || project.deletedAt) throw new NotFoundException('Project not found');
    const updated = await this.prisma.project.update({
      where: { id: projectId },
      data: {
        status: body.action,
        ...(body.isFeatured !== undefined ? { isFeatured: body.isFeatured } : {}),
        ...(body.action === ListingStatus.PUBLISHED ? { verificationStatus: VerificationStatus.VERIFIED } : {}),
      },
    });
    await this.audit.log({
      actorUserId: moderatorId,
      action: `PROJECT_MODERATED_${body.action}`,
      resourceType: 'PROJECT',
      resourceId: projectId,
      metadata: { reason: body.reason },
    });
    return updated;
  }

  async resolveReport(
    moderatorId: string,
    reportId: string,
    body: { status: string; resolutionNote: string },
  ) {
    const updated = await this.prisma.report.update({
      where: { id: reportId },
      data: { status: body.status, resolutionNote: body.resolutionNote },
    });
    await this.audit.log({
      actorUserId: moderatorId,
      action: `REPORT_${body.status}`,
      resourceType: 'REPORT',
      resourceId: reportId,
      metadata: { resolutionNote: body.resolutionNote },
    });
    return updated;
  }

  async listDevCommunications(adminUserId: string) {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEV_COMMS_INBOX !== 'true') {
      throw new ForbiddenException({
        code: 'DEV_INBOX_DISABLED_IN_PROD',
        message: 'Simulated dev communications inbox is disabled in production.',
      });
    }
    await this.audit.log({
      actorUserId: adminUserId,
      action: 'ADMIN_DEV_COMMS_VIEW',
      resourceType: 'COMMUNICATION_EVENT',
    });
    const events = await this.prisma.communicationEvent.findMany({
      orderBy: { createdAt: 'desc' },
      take: 80,
    });
    return {
      mailpitUrl: process.env.NEXT_PUBLIC_MAILPIT_URL || 'http://localhost:8025',
      events,
    };
  }
}

@ApiTags('Operations, CMS, Admin & Health')
@Controller()
export class OperationsController {
  constructor(private readonly ops: OperationsService) {}

  @Public()
  @Get('health')
  health() {
    return this.ops.getHealthStatus();
  }

  @Public()
  @Get('cms/homepage')
  homepage() {
    return this.ops.getPublicHomepageData();
  }

  @Public()
  @Get('cms/insights')
  listBlogs() {
    return this.ops['prisma'].blogPost.findMany({
      where: { status: CmsPublishStatus.PUBLISHED },
      orderBy: { publishedAt: 'desc' },
    });
  }

  @Public()
  @Get('cms/insights/:slug')
  async getBlog(@Param('slug') slug: string) {
    const post = await this.ops['prisma'].blogPost.findFirst({
      where: { slug, status: CmsPublishStatus.PUBLISHED },
    });
    if (!post) throw new NotFoundException('Published article not found');
    return post;
  }

  @ApiBearerAuth()
  @Post('reviews')
  submitReview(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(createReviewSchema)) body: ReturnType<typeof createReviewSchema.parse>,
  ) {
    return this.ops['prisma'].review.create({
      data: {
        authorUserId: user.userId,
        agentUserId: body.agentUserId ?? null,
        organisationId: body.organisationId ?? null,
        rating: body.rating,
        title: body.title,
        body: body.body,
      },
    });
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.SUPPORT_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_ENQUIRY_OVERSIGHT)
  @Get('admin/enquiries')
  async adminEnquiryOversight(@CurrentUser() user: AuthenticatedRequestUser) {
    await this.ops['audit'].log({
      actorUserId: user.userId,
      action: 'ADMIN_ENQUIRY_OVERSIGHT_VIEW',
      resourceType: 'ENQUIRY',
    });
    return this.ops['prisma'].enquiry.findMany({
      include: {
        listing: { select: { id: true, referenceCode: true, title: true } },
        project: { select: { id: true, name: true } },
        lead: { select: { id: true, status: true, organisationId: true, assignedToUserId: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.SUPPORT_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_AUDIT_VIEW)
  @Get('analytics/platform')
  async platformAnalytics() {
    const [listingsByCity, leadsByStatus, usersByStatus] = await Promise.all([
      this.ops['prisma'].propertyListing.groupBy({
        by: ['purpose'],
        where: { deletedAt: null },
        _count: { _all: true },
      }),
      this.ops['prisma'].lead.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.ops['prisma'].user.groupBy({
        by: ['status'],
        where: { deletedAt: null },
        _count: { _all: true },
      }),
    ]);
    return { listingsByPurpose: listingsByCity, leadsByStatus, usersByStatus };
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_CMS_MANAGE)
  @Get('cms/manage')
  listCmsManage() {
    return this.ops.listCmsBundle();
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_CMS_MANAGE)
  @Post('cms/blogs')
  upsertBlog(
    @Body(new ZodValidationPipe(upsertBlogSchema)) body: ReturnType<typeof upsertBlogSchema.parse>,
  ) {
    return this.ops.upsertBlogPost({ ...body, status: body.status as CmsPublishStatus });
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_CMS_MANAGE)
  @Patch('cms/sections/:sectionKey')
  upsertSection(
    @Param('sectionKey') sectionKey: string,
    @Body(new ZodValidationPipe(upsertCmsSectionSchema))
    body: ReturnType<typeof upsertCmsSectionSchema.parse>,
  ) {
    return this.ops.upsertCmsSection(sectionKey, {
      ...body,
      status: body.status as CmsPublishStatus,
    });
  }

  @Public()
  @Post('reports')
  submitReport(@Body(new ZodValidationPipe(createReportSchema)) dto: ReturnType<typeof createReportSchema.parse>) {
    return this.ops.submitReport(undefined, dto);
  }

  @ApiBearerAuth()
  @Post('verification/presign')
  presignVerification(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(presignVerificationUploadSchema))
    body: ReturnType<typeof presignVerificationUploadSchema.parse>,
  ) {
    return this.ops.requestVerificationUploadUrl(user.userId, body);
  }

  @ApiBearerAuth()
  @Post('verification/cases')
  submitVerification(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(submitVerificationCaseSchema))
    body: ReturnType<typeof submitVerificationCaseSchema.parse>,
  ) {
    return this.ops.submitVerificationCase(user, body);
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.MODERATION_STAFF)
  @RequirePermissions(PERMISSIONS.VERIFICATION_REVIEW)
  @Get('verification/cases')
  listVerification() {
    return this.ops.listVerificationCases();
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.MODERATION_STAFF)
  @RequirePermissions(PERMISSIONS.VERIFICATION_REVIEW)
  @Patch('verification/cases/:id')
  reviewVerification(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reviewVerificationCaseSchema))
    body: ReturnType<typeof reviewVerificationCaseSchema.parse>,
  ) {
    return this.ops.reviewVerificationCase(user.userId, id, {
      status: body.status as VerificationStatus,
      reviewNotes: body.reviewNotes,
    });
  }

  @ApiBearerAuth()
  @Post('support/tickets')
  createTicket(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(createSupportTicketSchema))
    body: ReturnType<typeof createSupportTicketSchema.parse>,
  ) {
    return this.ops.createSupportTicket(user.userId, body);
  }

  @ApiBearerAuth()
  @Get('support/tickets/mine')
  listMyTickets(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.ops.listMySupportTickets(user.userId);
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.SUPPORT_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_USERS_MANAGE)
  @Get('support/tickets')
  listTickets() {
    return this.ops.listSupportTickets();
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.SUPPORT_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_USERS_MANAGE)
  @Patch('support/tickets/:id')
  updateTicket(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateSupportTicketSchema))
    body: ReturnType<typeof updateSupportTicketSchema.parse>,
  ) {
    return this.ops.updateSupportTicket(user.userId, id, {
      status: body.status as TicketStatus,
      resolution: body.resolution,
    });
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.SUPPORT_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_AUDIT_VIEW)
  @Get('admin/overview')
  adminOverview() {
    return this.ops.getAdminDashboardOverview();
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.MODERATION_STAFF)
  @RequirePermissions(PERMISSIONS.LISTING_MODERATE_PLATFORM)
  @Get('admin/moderation')
  moderationQueue() {
    return this.ops.listModerationQueue();
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.MODERATION_STAFF)
  @RequirePermissions(PERMISSIONS.LISTING_MODERATE_PLATFORM)
  @Patch('admin/moderation/listings/:id')
  moderateListing(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(moderateEntitySchema)) body: ReturnType<typeof moderateEntitySchema.parse>,
  ) {
    return this.ops.moderateListing(user.userId, id, {
      ...body,
      action: body.action as ListingStatus,
    });
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.MODERATION_STAFF)
  @RequirePermissions(PERMISSIONS.LISTING_MODERATE_PLATFORM)
  @Patch('admin/moderation/projects/:id')
  moderateProject(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(moderateEntitySchema)) body: ReturnType<typeof moderateEntitySchema.parse>,
  ) {
    return this.ops.moderateProject(user.userId, id, {
      ...body,
      action: body.action as ListingStatus,
    });
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.MODERATION_STAFF)
  @RequirePermissions(PERMISSIONS.LISTING_MODERATE_PLATFORM)
  @Patch('admin/reports/:id')
  resolveReport(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(resolveReportSchema)) body: ReturnType<typeof resolveReportSchema.parse>,
  ) {
    return this.ops.resolveReport(user.userId, id, body);
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE)
  @Get('admin/communications')
  listDevCommunications(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.ops.listDevCommunications(user.userId);
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.SUPPORT_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_USERS_MANAGE)
  @Get('admin/users')
  listUsers(@Query('q') q?: string) {
    return this.ops.listAdminUsers(q);
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.SUPPORT_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_USERS_MANAGE)
  @Patch('admin/users/:id/status')
  updateUserStatus(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateUserStatusSchema)) body: ReturnType<typeof updateUserStatusSchema.parse>,
  ) {
    return this.ops.updateUserStatus(user.userId, id, body.status as AccountStatus, body.reason);
  }
}

@Module({
  imports: [IntegrationsModule],
  controllers: [OperationsController],
  providers: [OperationsService],
  exports: [OperationsService],
})
export class OperationsModule {}
