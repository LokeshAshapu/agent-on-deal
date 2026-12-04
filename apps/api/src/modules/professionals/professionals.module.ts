import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ListingStatus, MaintenanceStatus, OrganisationType, PropertyCategory, PropertyTypeCode } from '@prisma/client';
import { PERMISSIONS, SystemRole } from '@aod/types';
import {
  addManagedPropertySchema,
  createMaintenanceSchema,
  createRentalAgreementSchema,
  createServiceEnquirySchema,
  recordRentPaymentSchema,
  updateMaintenanceStatusSchema,
} from '@aod/validation';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  AuthenticatedRequestUser,
  CurrentUser,
  Public,
  RequireOrgContext,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { mapListingToSummary } from '../properties/properties.module';

@Injectable()
export class ProfessionalsService {
  constructor(private readonly prisma: PrismaService) {}

  async listAgents(cityId?: string) {
    return this.prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        deletedAt: null,
        userRoles: {
          some: {
            role: { code: { in: [SystemRole.INDEPENDENT_AGENT, SystemRole.AGENCY_AGENT, SystemRole.AGENCY_OWNER] } },
          },
        },
        profile: {
          verificationStatus: 'VERIFIED',
          ...(cityId ? { cityId } : {}),
        },
        OR: [
          { coreAgentProfile: null },
          { coreAgentProfile: { approvalStatus: 'APPROVED', isNetworkDirectoryVisible: true } },
        ],
      },
      select: {
        id: true,
        fullName: true,
        slug: true,
        profile: {
          select: {
            bio: true,
            experienceYears: true,
            verificationStatus: true,
            specialisations: true,
            languages: true,
            ratingAvg: true,
            reviewCount: true,
            city: { select: { id: true, name: true, slug: true } },
          },
        },
        organisationMemberships: {
          where: { status: 'ACTIVE' },
          select: {
            memberRole: true,
            organisation: { select: { id: true, name: true, slug: true, verificationStatus: true } },
          },
        },
        _count: { select: { ownedListings: true } },
      },
      take: 40,
    });
  }

  async getAgentProfile(slug: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        slug,
        status: 'ACTIVE',
        deletedAt: null,
        userRoles: {
          some: {
            role: { code: { in: [SystemRole.INDEPENDENT_AGENT, SystemRole.AGENCY_AGENT, SystemRole.AGENCY_OWNER] } },
          },
        },
        profile: { verificationStatus: 'VERIFIED' },
        OR: [
          { coreAgentProfile: null },
          { coreAgentProfile: { approvalStatus: 'APPROVED', isNetworkDirectoryVisible: true } },
        ],
      },
      select: {
        id: true,
        fullName: true,
        slug: true,
        profile: {
          select: {
            bio: true,
            experienceYears: true,
            verificationStatus: true,
            specialisations: true,
            languages: true,
            ratingAvg: true,
            reviewCount: true,
            city: { select: { id: true, name: true, slug: true } },
          },
        },
        organisationMemberships: {
          where: { status: 'ACTIVE' },
          select: {
            memberRole: true,
            organisation: { select: { id: true, name: true, slug: true, verificationStatus: true } },
          },
        },
        reviewsReceived: {
          where: { status: 'PUBLISHED' },
          orderBy: { createdAt: 'desc' },
          select: { id: true, rating: true, title: true, body: true, createdAt: true },
        },
      },
    });
    if (!user) throw new NotFoundException('Agent profile not found');

    const activeListings = await this.prisma.propertyListing.findMany({
      where: {
        OR: [{ createdByUserId: user.id }, { assignedToUserId: user.id }],
        listingStatus: ListingStatus.PUBLISHED,
        deletedAt: null,
      },
      include: { property: { include: { city: true, locality: true, state: true } }, media: true },
    });

    return {
      agent: user,
      activeListings: activeListings.map((r) => mapListingToSummary(r, { includeCoordinates: false })),
    };
  }

  async listAgencies(cityId?: string) {
    return this.prisma.organisation.findMany({
      where: {
        type: OrganisationType.AGENCY,
        deletedAt: null,
        ...(cityId ? { cityId } : {}),
      },
      select: {
        id: true,
        name: true,
        slug: true,
        type: true,
        tagline: true,
        description: true,
        verificationStatus: true,
        isFeatured: true,
        city: { select: { id: true, name: true, slug: true } },
        _count: { select: { members: true, listings: true } },
      },
      orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async getAgencyProfile(slug: string) {
    const agency = await this.prisma.organisation.findFirst({
      where: { slug, type: OrganisationType.AGENCY, deletedAt: null },
      select: {
        id: true,
        name: true,
        slug: true,
        type: true,
        tagline: true,
        description: true,
        verificationStatus: true,
        city: { select: { id: true, name: true, slug: true } },
        branches: { select: { id: true, name: true, code: true, isHeadOffice: true, city: { select: { name: true } } } },
        members: {
          where: { status: 'ACTIVE' },
          select: {
            id: true,
            memberRole: true,
            user: {
              select: {
                id: true,
                fullName: true,
                slug: true,
                profile: { select: { verificationStatus: true, experienceYears: true } },
              },
            },
          },
        },
        reviews: {
          where: { status: 'PUBLISHED' },
          select: { id: true, rating: true, title: true, body: true, createdAt: true },
        },
      },
    });
    if (!agency) throw new NotFoundException('Agency not found');
    const listings = await this.prisma.propertyListing.findMany({
      where: { organisationId: agency.id, listingStatus: ListingStatus.PUBLISHED, deletedAt: null },
      include: { property: { include: { city: true, locality: true, state: true } }, media: true },
    });
    return {
      agency,
      listings: listings.map((r) => mapListingToSummary(r, { includeCoordinates: false })),
    };
  }

  async listDevelopers() {
    return this.prisma.developer.findMany({
      where: { organisation: { deletedAt: null } },
      select: {
        id: true,
        establishedYear: true,
        completedProjects: true,
        organisation: {
          select: {
            id: true,
            name: true,
            slug: true,
            tagline: true,
            description: true,
            verificationStatus: true,
            city: { select: { id: true, name: true, slug: true } },
          },
        },
        _count: { select: { projects: true } },
      },
    });
  }

  async getDeveloperBySlug(slug: string) {
    const org = await this.prisma.organisation.findFirst({
      where: { slug, deletedAt: null, developerProfile: { isNot: null } },
      select: {
        id: true,
        name: true,
        slug: true,
        tagline: true,
        description: true,
        verificationStatus: true,
        city: { select: { id: true, name: true, slug: true } },
        developerProfile: {
          select: {
            id: true,
            establishedYear: true,
            completedProjects: true,
            projects: {
              where: { status: ListingStatus.PUBLISHED, deletedAt: null },
              include: { city: true, locality: true, media: true },
            },
          },
        },
      },
    });
    if (!org || !org.developerProfile) throw new NotFoundException('Developer not found');
    return org;
  }

  async getAgencyAnalytics(organisationId: string) {
    const [listingsCount, leadsByStatus, membersCount, convertedStats] = await Promise.all([
      this.prisma.propertyListing.count({ where: { organisationId, deletedAt: null } }),
      this.prisma.lead.groupBy({
        by: ['status'],
        where: { organisationId },
        _count: { _all: true },
      }),
      this.prisma.organisationMember.count({ where: { organisationId, status: 'ACTIVE' } }),
      this.prisma.lead.aggregate({
        where: { organisationId, status: 'CONVERTED' },
        _sum: { dealValue: true, commissionRecorded: true },
        _count: { _all: true },
      }),
    ]);

    return {
      listingsCount,
      membersCount,
      leadsByStatus,
      convertedDeals: convertedStats._count._all,
      totalDealValue: Number(convertedStats._sum.dealValue ?? 0),
      totalCommissionRecorded: Number(convertedStats._sum.commissionRecorded ?? 0),
    };
  }

  // Property Management Company Portal
  async getPmDashboard(organisationId: string) {
    const portfolio = await this.prisma.managedProperty.findMany({
      where: { organisationId },
      include: {
        property: { include: { city: true, locality: true } },
        rentalAgreements: {
          include: { rentSchedules: true, payments: true },
          orderBy: { startDate: 'desc' },
        },
        maintenanceRequests: {
          include: { workOrders: { include: { vendor: true } } },
          orderBy: { createdAt: 'desc' },
        },
        inspections: true,
        ownerStatements: { orderBy: { generatedAt: 'desc' } },
      },
    });
    const [vendors, availableProperties] = await Promise.all([
      this.prisma.vendor.findMany({ where: { organisationId } }),
      this.prisma.propertyListing.findMany({
        where: { organisationId, deletedAt: null },
        select: { id: true, propertyId: true, referenceCode: true, title: true },
        orderBy: { updatedAt: 'desc' },
        take: 40,
      }),
    ]);
    return { portfolio, vendors, availableProperties };
  }

  async createManagedProperty(
    organisationId: string,
    body: {
      propertyId?: string;
      ownerName: string;
      ownerEmail: string;
      managementFeePct?: number;
      addressLine?: string;
      postalCode?: string;
      stateId?: string;
      cityId?: string;
      localityId?: string;
      propertyType?: PropertyTypeCode;
      category?: PropertyCategory;
    },
  ) {
    if (body.propertyId) {
      const existingListing = await this.prisma.propertyListing.findFirst({
        where: { propertyId: body.propertyId, organisationId, deletedAt: null },
        select: { id: true },
      });
      if (!existingListing) {
        throw new ForbiddenException('Property does not belong to active organisation inventory');
      }
      return this.prisma.managedProperty.create({
        data: {
          organisationId,
          propertyId: body.propertyId,
          ownerName: body.ownerName,
          ownerEmail: body.ownerEmail,
          ...(body.managementFeePct !== undefined ? { managementFeePct: body.managementFeePct } : {}),
        },
      });
    }
    if (!body.addressLine || !body.postalCode || !body.stateId || !body.cityId || !body.localityId) {
      throw new NotFoundException('Provide either propertyId or full property address/city/locality fields');
    }
    return this.prisma.$transaction(async (tx) => {
      const prop = await tx.property.create({
        data: {
          category: body.category || PropertyCategory.RESIDENTIAL,
          propertyType: body.propertyType || PropertyTypeCode.APARTMENT,
          stateId: body.stateId!,
          cityId: body.cityId!,
          localityId: body.localityId!,
          addressLine: body.addressLine!,
          postalCode: body.postalCode!,
        },
      });
      return tx.managedProperty.create({
        data: {
          organisationId,
          propertyId: prop.id,
          ownerName: body.ownerName,
          ownerEmail: body.ownerEmail,
          ...(body.managementFeePct !== undefined ? { managementFeePct: body.managementFeePct } : {}),
        },
      });
    });
  }

  async createRentalAgreement(
    organisationId: string,
    managedPropertyId: string,
    body: {
      tenantName: string;
      tenantEmail: string;
      tenantPhone: string;
      startDate: string;
      endDate: string;
      monthlyRent: number;
      securityDeposit: number;
    },
  ) {
    const managed = await this.prisma.managedProperty.findUnique({ where: { id: managedPropertyId } });
    if (!managed) throw new NotFoundException('Managed property not found');
    if (managed.organisationId !== organisationId) {
      throw new ForbiddenException('Managed property belongs to another organisation');
    }
    return this.prisma.$transaction(async (tx) => {
      const agreement = await tx.rentalAgreement.create({
        data: {
          managedPropertyId,
          tenantName: body.tenantName,
          tenantEmail: body.tenantEmail,
          tenantPhone: body.tenantPhone,
          startDate: new Date(body.startDate),
          endDate: new Date(body.endDate),
          monthlyRent: body.monthlyRent,
          securityDeposit: body.securityDeposit,
        },
      });
      await tx.managedProperty.update({
        where: { id: managedPropertyId },
        data: { occupancyState: 'OCCUPIED' },
      });
      await tx.rentSchedule.create({
        data: {
          rentalAgreementId: agreement.id,
          dueDate: new Date(Date.now() + 30 * 86400000),
          amountDue: body.monthlyRent,
          status: 'DUE',
        },
      });
      return agreement;
    });
  }

  async recordRentPayment(
    organisationId: string,
    rentalAgreementId: string,
    body: { paidAmount: number; paymentMethod: string; referenceNumber?: string; notes?: string },
  ) {
    const agreement = await this.prisma.rentalAgreement.findUnique({
      where: { id: rentalAgreementId },
      include: { managedProperty: true },
    });
    if (!agreement) throw new NotFoundException('Rental agreement not found');
    if (agreement.managedProperty.organisationId !== organisationId) {
      throw new ForbiddenException('Rental agreement belongs to another organisation');
    }
    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.rentPaymentRecord.create({
        data: {
          rentalAgreementId,
          paidAmount: body.paidAmount,
          paymentMethod: body.paymentMethod,
          referenceNumber: body.referenceNumber,
          notes: body.notes,
        },
      });
      const dueSchedule = await tx.rentSchedule.findFirst({
        where: { rentalAgreementId, status: 'DUE' },
        orderBy: { dueDate: 'asc' },
      });
      if (dueSchedule) {
        await tx.rentSchedule.update({
          where: { id: dueSchedule.id },
          data: { status: 'PAID' },
        });
      }
      return payment;
    });
  }

  async createMaintenanceRequest(
    organisationId: string,
    managedPropertyId: string,
    body: { title: string; description: string; reportedByName: string },
  ) {
    const managed = await this.prisma.managedProperty.findUnique({ where: { id: managedPropertyId } });
    if (!managed) throw new NotFoundException('Managed property not found');
    if (managed.organisationId !== organisationId) {
      throw new ForbiddenException('Managed property belongs to another organisation');
    }
    return this.prisma.maintenanceRequest.create({
      data: {
        managedPropertyId,
        title: body.title,
        description: body.description,
        reportedByName: body.reportedByName,
      },
    });
  }

  async updateMaintenanceStatus(
    organisationId: string,
    requestId: string,
    status: MaintenanceStatus,
  ) {
    const req = await this.prisma.maintenanceRequest.findUnique({
      where: { id: requestId },
      include: { managedProperty: true },
    });
    if (!req) throw new NotFoundException('Maintenance request not found');
    if (req.managedProperty.organisationId !== organisationId) {
      throw new ForbiddenException('Maintenance request belongs to another organisation');
    }
    return this.prisma.maintenanceRequest.update({ where: { id: requestId }, data: { status } });
  }

  // Home Services
  async listHomeServices() {
    return this.prisma.serviceCategory.findMany({
      include: {
        providers: {
          where: { isApproved: true },
          select: {
            id: true,
            businessName: true,
            slug: true,
            description: true,
            verificationStatus: true,
            city: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    });
  }

  async submitServiceEnquiry(
    serviceProviderId: string,
    body: { contactName: string; contactPhone: string; notes: string },
    userId?: string,
  ) {
    return this.prisma.serviceEnquiry.create({
      data: {
        serviceProviderId,
        userId,
        contactName: body.contactName,
        contactPhone: body.contactPhone,
        notes: body.notes,
      },
    });
  }
}

@ApiTags('Professionals & Property Management')
@Controller()
export class ProfessionalsController {
  constructor(private readonly professionals: ProfessionalsService) {}

  @ApiBearerAuth()
  @Get('agents')
  listAgents(@Query('cityId') cityId?: string) {
    return this.professionals.listAgents(cityId);
  }

  @ApiBearerAuth()
  @Get('agents/:slug')
  getAgent(@Param('slug') slug: string) {
    return this.professionals.getAgentProfile(slug);
  }

  @ApiBearerAuth()
  @Get('agencies')
  listAgencies(@Query('cityId') cityId?: string) {
    return this.professionals.listAgencies(cityId);
  }

  @ApiBearerAuth()
  @RequireOrgContext()
  @RequirePermissions(PERMISSIONS.ORG_VIEW_ANALYTICS)
  @Get('agencies/current/analytics')
  getAgencyAnalytics(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.professionals.getAgencyAnalytics(user.activeOrganisation!.organisationId);
  }

  @ApiBearerAuth()
  @Get('agencies/:slug')
  getAgency(@Param('slug') slug: string) {
    return this.professionals.getAgencyProfile(slug);
  }

  @Public()
  @Get('developers')
  listDevelopers() {
    return this.professionals.listDevelopers();
  }

  @Public()
  @Get('developers/:slug')
  getDeveloper(@Param('slug') slug: string) {
    return this.professionals.getDeveloperBySlug(slug);
  }

  @ApiBearerAuth()
  @RequireOrgContext()
  @RequirePermissions(PERMISSIONS.PM_PORTFOLIO_MANAGE)
  @Get('property-management/dashboard')
  getPmDashboard(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.professionals.getPmDashboard(user.activeOrganisation!.organisationId);
  }

  @ApiBearerAuth()
  @RequireOrgContext()
  @RequirePermissions(PERMISSIONS.PM_PORTFOLIO_MANAGE)
  @Post('property-management/portfolio')
  addManagedProperty(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(addManagedPropertySchema))
    body: ReturnType<typeof addManagedPropertySchema.parse>,
  ) {
    return this.professionals.createManagedProperty(user.activeOrganisation!.organisationId, body as never);
  }

  @ApiBearerAuth()
  @RequireOrgContext()
  @RequirePermissions(PERMISSIONS.PM_RENT_MANAGE)
  @Post('property-management/:managedPropertyId/agreements')
  createAgreement(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('managedPropertyId', ParseUUIDPipe) managedPropertyId: string,
    @Body(new ZodValidationPipe(createRentalAgreementSchema))
    body: ReturnType<typeof createRentalAgreementSchema.parse>,
  ) {
    return this.professionals.createRentalAgreement(
      user.activeOrganisation!.organisationId,
      managedPropertyId,
      body,
    );
  }

  @ApiBearerAuth()
  @RequireOrgContext()
  @RequirePermissions(PERMISSIONS.PM_RENT_MANAGE)
  @Post('property-management/agreements/:agreementId/payments')
  recordRentPayment(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('agreementId', ParseUUIDPipe) agreementId: string,
    @Body(new ZodValidationPipe(recordRentPaymentSchema))
    body: ReturnType<typeof recordRentPaymentSchema.parse>,
  ) {
    return this.professionals.recordRentPayment(
      user.activeOrganisation!.organisationId,
      agreementId,
      body,
    );
  }

  @ApiBearerAuth()
  @RequireOrgContext()
  @RequirePermissions(PERMISSIONS.PM_MAINTENANCE_MANAGE)
  @Post('property-management/:managedPropertyId/maintenance')
  createMaintenance(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('managedPropertyId', ParseUUIDPipe) managedPropertyId: string,
    @Body(new ZodValidationPipe(createMaintenanceSchema))
    body: ReturnType<typeof createMaintenanceSchema.parse>,
  ) {
    return this.professionals.createMaintenanceRequest(
      user.activeOrganisation!.organisationId,
      managedPropertyId,
      body,
    );
  }

  @ApiBearerAuth()
  @RequireOrgContext()
  @RequirePermissions(PERMISSIONS.PM_MAINTENANCE_MANAGE)
  @Patch('property-management/maintenance/:requestId')
  updateMaintenance(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body(new ZodValidationPipe(updateMaintenanceStatusSchema))
    body: ReturnType<typeof updateMaintenanceStatusSchema.parse>,
  ) {
    return this.professionals.updateMaintenanceStatus(
      user.activeOrganisation!.organisationId,
      requestId,
      body.status as MaintenanceStatus,
    );
  }

  @Public()
  @Get('home-services')
  listHomeServices() {
    return this.professionals.listHomeServices();
  }

  @Public()
  @Post('home-services/:providerId/enquiry')
  enquireService(
    @Param('providerId', ParseUUIDPipe) providerId: string,
    @Body(new ZodValidationPipe(createServiceEnquirySchema))
    body: ReturnType<typeof createServiceEnquirySchema.parse>,
  ) {
    return this.professionals.submitServiceEnquiry(providerId, body);
  }
}

@Module({
  controllers: [ProfessionalsController],
  providers: [ProfessionalsService],
  exports: [ProfessionalsService],
})
export class ProfessionalsModule {}
