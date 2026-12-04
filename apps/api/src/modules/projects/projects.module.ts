import * as crypto from 'node:crypto';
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
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  ConstructionStatus,
  ListingStatus,
  Prisma,
  PropertyCategory,
  ReservationStatus,
  UnitStatus,
} from '@prisma/client';
import { PERMISSIONS, SystemRole } from '@aod/types';
import {
  createFloorAndUnitsSchema,
  createProjectBuildingSchema,
  createProjectPhaseSchema,
  createProjectSchema,
  createUnitReservationSchema,
  registerChannelPartnerSchema,
  transitionUnitStatusSchema,
  type CreateUnitReservationInput,
  type TransitionUnitStatusInput,
} from '@aod/validation';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.module';
import {
  AuthenticatedRequestUser,
  CurrentUser,
  Public,
  RequireOrgContext,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listPublicProjects(query: { cityId?: string; category?: PropertyCategory; q?: string }) {
    return this.prisma.project.findMany({
      where: {
        status: ListingStatus.PUBLISHED,
        deletedAt: null,
        ...(query.cityId ? { cityId: query.cityId } : {}),
        ...(query.category ? { category: query.category } : {}),
        ...(query.q ? { name: { contains: query.q, mode: 'insensitive' } } : {}),
      },
      include: {
        developer: {
          include: {
            organisation: { select: { id: true, name: true, slug: true, verificationStatus: true } },
          },
        },
        city: true,
        locality: true,
        media: { orderBy: { sortOrder: 'asc' } },
        phases: {
          include: {
            buildings: {
              include: {
                floors: {
                  include: {
                    units: { select: { id: true, status: true, price: true } },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async getPublicProjectBySlug(slug: string) {
    const project = await this.prisma.project.findUnique({
      where: { slug },
      include: {
        developer: {
          include: {
            organisation: { select: { id: true, name: true, slug: true, verificationStatus: true } },
          },
        },
        city: { include: { state: true } },
        locality: true,
        media: { orderBy: { sortOrder: 'asc' } },
        floorPlans: true,
        phases: {
          include: {
            buildings: {
              include: {
                floors: {
                  orderBy: { floorNumber: 'desc' },
                  include: {
                    units: {
                      orderBy: { unitNumber: 'asc' },
                      include: {
                        unitType: true,
                        statusHistory: { orderBy: { createdAt: 'desc' }, take: 5 },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!project || project.deletedAt || project.status !== ListingStatus.PUBLISHED) {
      throw new NotFoundException('Published project not found');
    }
    return project;
  }

  async listDeveloperProjects(organisationId: string) {
    const dev = await this.prisma.developer.findUnique({ where: { organisationId } });
    if (!dev) throw new NotFoundException('Developer profile not found for this organisation');
    return this.prisma.project.findMany({
      where: { developerId: dev.id, deletedAt: null },
      include: {
        city: true,
        locality: true,
        phases: {
          include: {
            buildings: {
              include: {
                floors: {
                  include: {
                    units: { include: { unitType: true } },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createProject(
    organisationId: string,
    actorUserId: string,
    body: {
      name: string;
      category: PropertyCategory;
      cityId: string;
      localityId: string;
      addressLine: string;
      description: string;
      reraNumber?: string;
      constructionStatus?: ConstructionStatus;
      minPrice?: number;
      maxPrice?: number;
      highlights?: string[];
      amenities?: string[];
    },
  ) {
    const dev = await this.prisma.developer.upsert({
      where: { organisationId },
      update: {},
      create: { organisationId },
    });
    const slug = `${body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${crypto.randomBytes(2).toString('hex')}`;
    const project = await this.prisma.project.create({
      data: {
        developerId: dev.id,
        slug,
        name: body.name,
        category: body.category,
        cityId: body.cityId,
        localityId: body.localityId,
        addressLine: body.addressLine,
        description: body.description,
        reraNumber: body.reraNumber,
        constructionStatus: body.constructionStatus ?? ConstructionStatus.UNDER_CONSTRUCTION,
        minPrice: body.minPrice,
        maxPrice: body.maxPrice,
        highlights: body.highlights ?? [],
        amenities: body.amenities ?? [],
        status: ListingStatus.DRAFT,
      },
    });
    await this.audit.log({
      actorUserId,
      organisationId,
      action: 'PROJECT_CREATED',
      resourceType: 'PROJECT',
      resourceId: project.id,
    });
    return project;
  }

  async submitProject(organisationId: string, actorUserId: string, projectId: string) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      include: { developer: true },
    });
    if (!project || project.deletedAt) throw new NotFoundException('Project not found');
    if (project.developer.organisationId !== organisationId) {
      throw new ForbiddenException('Project belongs to another developer organisation');
    }
    const updated = await this.prisma.project.update({
      where: { id: projectId },
      data: { status: ListingStatus.SUBMITTED },
    });
    await this.audit.log({
      actorUserId,
      organisationId,
      action: 'PROJECT_SUBMITTED',
      resourceType: 'PROJECT',
      resourceId: projectId,
    });
    return updated;
  }

  async createPhase(
    organisationId: string,
    projectId: string,
    body: { name: string; phaseCode: string; reraNumber?: string },
  ) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      include: { developer: true },
    });
    if (!project || project.deletedAt) throw new NotFoundException('Project not found');
    if (project.developer.organisationId !== organisationId) {
      throw new ForbiddenException('Project belongs to another developer organisation');
    }
    return this.prisma.projectPhase.create({
      data: {
        projectId,
        name: body.name,
        phaseCode: body.phaseCode,
        reraNumber: body.reraNumber,
      },
    });
  }

  async createBuilding(
    organisationId: string,
    phaseId: string,
    body: { name: string; code: string; totalFloors: number },
  ) {
    const phase = await this.prisma.projectPhase.findUnique({
      where: { id: phaseId },
      include: { project: { include: { developer: true } } },
    });
    if (!phase) throw new NotFoundException('Project phase not found');
    if (phase.project.developer.organisationId !== organisationId) {
      throw new ForbiddenException('Phase belongs to another developer organisation');
    }
    return this.prisma.building.create({
      data: { phaseId, name: body.name, code: body.code, totalFloors: body.totalFloors },
    });
  }

  async createFloorAndUnits(
    organisationId: string,
    projectId: string,
    buildingId: string,
    body: {
      floorNumber: number;
      label: string;
      unitType: {
        name: string;
        bhkConfig: string;
        bedrooms: number;
        bathrooms: number;
        carpetAreaSqFt: number;
        builtUpAreaSqFt: number;
        basePrice: number;
      };
      unitNumbers: string[];
    },
  ) {
    const building = await this.prisma.building.findUnique({
      where: { id: buildingId },
      include: { phase: { include: { project: { include: { developer: true } } } } },
    });
    if (!building || building.phase.projectId !== projectId) {
      throw new NotFoundException('Building does not belong to specified project');
    }
    if (building.phase.project.developer.organisationId !== organisationId) {
      throw new ForbiddenException('Building belongs to another developer organisation');
    }
    return this.prisma.$transaction(async (tx) => {
      const floor = await tx.floor.upsert({
        where: { buildingId_floorNumber: { buildingId, floorNumber: body.floorNumber } },
        update: { label: body.label },
        create: { buildingId, floorNumber: body.floorNumber, label: body.label },
      });

      const unitType = await tx.unitType.create({
        data: {
          projectId,
          ...body.unitType,
        },
      });

      const units = [];
      for (const num of body.unitNumbers) {
        const ref = `UNIT-${projectId.slice(0, 4).toUpperCase()}-${body.floorNumber}-${num}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        const u = await tx.unit.create({
          data: {
            floorId: floor.id,
            unitTypeId: unitType.id,
            unitReference: ref,
            unitNumber: num,
            price: body.unitType.basePrice,
            status: UnitStatus.AVAILABLE,
          },
        });
        units.push(u);
      }
      return { floor, unitType, units };
    });
  }

  /**
   * Concurrency-safe atomic reservation workflow:
   * Uses conditional compare-and-swap on `version` inside SERIALIZABLE/RepeatableRead transaction
   * plus unique active reservation check so two concurrent requests cannot reserve the same unit.
   */
  async reserveUnit(dto: CreateUnitReservationInput, requesterUserId?: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const unit = await tx.unit.findUnique({
          where: { id: dto.unitId },
          include: { floor: { include: { building: { include: { phase: { include: { project: true } } } } } } },
        });
        if (!unit) throw new NotFoundException('Unit not found');
        if (unit.floor?.building?.phase?.project && unit.floor.building.phase.project.status !== ListingStatus.PUBLISHED) {
          throw new BadRequestException({
            code: 'PROJECT_NOT_PUBLISHED',
            message: 'Units in unpublished projects cannot be reserved publicly.',
          });
        }
        if (unit.status !== UnitStatus.AVAILABLE) {
          throw new ConflictException({
            code: 'UNIT_UNAVAILABLE',
            message: `Unit ${unit.unitReference} is currently ${unit.status} and cannot be reserved.`,
          });
        }

        // Optimistic version CAS prevents concurrent double-reservation races
        const updatedCount = await tx.unit.updateMany({
          where: { id: unit.id, status: UnitStatus.AVAILABLE, version: unit.version },
          data: { status: UnitStatus.RESERVED, version: { increment: 1 } },
        });
        if (updatedCount.count !== 1) {
          throw new ConflictException({
            code: 'CONCURRENT_RESERVATION_CONFLICT',
            message: 'Another buyer just reserved this unit. Please select an available unit.',
          });
        }

        const reservation = await tx.reservationRecord.create({
          data: {
            unitId: unit.id,
            buyerUserId: requesterUserId ?? null,
            buyerName: dto.buyerName,
            buyerEmail: dto.buyerEmail,
            buyerPhone: dto.buyerPhone,
            tokenAmount: dto.tokenAmount,
            status: ReservationStatus.CONFIRMED,
            expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000),
            notes: dto.notes,
          },
        });

        await tx.unitStatusHistory.create({
          data: {
            unitId: unit.id,
            fromStatus: UnitStatus.AVAILABLE,
            toStatus: UnitStatus.RESERVED,
            changedByUserId: requesterUserId ?? null,
            reason: `Reserved by ${dto.buyerName} (Reservation ${reservation.id})`,
          },
        });

        return reservation;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async transitionUnitStatus(
    unitId: string,
    user: AuthenticatedRequestUser,
    dto: TransitionUnitStatusInput,
  ) {
    const allowedTransitions: Record<UnitStatus, UnitStatus[]> = {
      AVAILABLE: [UnitStatus.RESERVED, UnitStatus.UNDER_OFFER, UnitStatus.ON_HOLD, UnitStatus.SOLD],
      RESERVED: [UnitStatus.AVAILABLE, UnitStatus.UNDER_OFFER, UnitStatus.SOLD, UnitStatus.ON_HOLD],
      UNDER_OFFER: [UnitStatus.AVAILABLE, UnitStatus.RESERVED, UnitStatus.SOLD, UnitStatus.ON_HOLD],
      ON_HOLD: [UnitStatus.AVAILABLE, UnitStatus.RESERVED],
      SOLD: [UnitStatus.AVAILABLE],
    };

    return this.prisma.$transaction(async (tx) => {
      const unit = await tx.unit.findUnique({
        where: { id: unitId },
        include: {
          floor: {
            include: {
              building: {
                include: {
                  phase: { include: { project: { include: { developer: true } } } },
                },
              },
            },
          },
        },
      });
      if (!unit) throw new NotFoundException('Unit not found');

      const ownerOrgId = unit.floor.building.phase.project.developer.organisationId;
      if (
        !user.roles.includes(SystemRole.SUPER_ADMIN) &&
        user.activeOrganisation?.organisationId !== ownerOrgId
      ) {
        throw new ForbiddenException('You do not belong to the developer organisation owning this unit');
      }

      if (!allowedTransitions[unit.status].includes(dto.toStatus)) {
        throw new BadRequestException({
          code: 'INVALID_UNIT_TRANSITION',
          message: `Cannot transition unit from ${unit.status} to ${dto.toStatus}`,
        });
      }

      const updated = await tx.unit.update({
        where: { id: unitId },
        data: { status: dto.toStatus, version: { increment: 1 } },
      });

      if (unit.status === UnitStatus.RESERVED && dto.toStatus === UnitStatus.AVAILABLE) {
        await tx.reservationRecord.updateMany({
          where: { unitId, status: ReservationStatus.CONFIRMED },
          data: { status: ReservationStatus.CANCELLED },
        });
      }

      await tx.unitStatusHistory.create({
        data: {
          unitId,
          fromStatus: unit.status,
          toStatus: dto.toStatus,
          changedByUserId: user.userId,
          reason: dto.reason,
        },
      });

      await this.audit.log({
        actorUserId: user.userId,
        organisationId: ownerOrgId,
        action: 'UNIT_STATUS_CHANGED',
        resourceType: 'UNIT',
        resourceId: unitId,
        metadata: { from: unit.status, to: dto.toStatus, reason: dto.reason },
      });

      return updated;
    });
  }

  async listChannelPartners(organisationId: string) {
    const dev = await this.prisma.developer.findUnique({ where: { organisationId } });
    if (!dev) return [];
    return this.prisma.channelPartner.findMany({
      where: { developerId: dev.id },
      include: { agency: true, referrals: true },
    });
  }

  async registerChannelPartner(
    organisationId: string,
    body: { agencyOrganisationId: string; commissionPct: number; approvalStatus?: string },
  ) {
    const dev = await this.prisma.developer.findUnique({ where: { organisationId } });
    if (!dev) throw new NotFoundException('Developer profile not found');
    return this.prisma.channelPartner.upsert({
      where: {
        developerId_agencyOrganisationId: {
          developerId: dev.id,
          agencyOrganisationId: body.agencyOrganisationId,
        },
      },
      update: { commissionPct: body.commissionPct, approvalStatus: body.approvalStatus || 'APPROVED' },
      create: {
        developerId: dev.id,
        agencyOrganisationId: body.agencyOrganisationId,
        commissionPct: body.commissionPct,
        approvalStatus: body.approvalStatus || 'APPROVED',
      },
    });
  }
}

@ApiTags('Projects & Units')
@Controller()
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Public()
  @Get('projects')
  listPublic(
    @Query('cityId') cityId?: string,
    @Query('category') category?: PropertyCategory,
    @Query('q') q?: string,
  ) {
    return this.projects.listPublicProjects({ cityId, category, q });
  }

  @ApiBearerAuth()
  @RequireOrgContext()
  @Get('projects/manage/mine')
  listMine(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.projects.listDeveloperProjects(user.activeOrganisation!.organisationId);
  }

  @Public()
  @Get('projects/:slug')
  getPublicBySlug(@Param('slug') slug: string) {
    return this.projects.getPublicProjectBySlug(slug);
  }

  @ApiBearerAuth()
  @RequireOrgContext()
  @RequirePermissions(PERMISSIONS.PROJECT_MANAGE)
  @Post('projects')
  createProject(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(createProjectSchema))
    body: ReturnType<typeof createProjectSchema.parse>,
  ) {
    return this.projects.createProject(user.activeOrganisation!.organisationId, user.userId, body as never);
  }

  @ApiBearerAuth()
  @RequireOrgContext()
  @RequirePermissions(PERMISSIONS.PROJECT_MANAGE)
  @Post('projects/:projectId/submit')
  submitProject(@CurrentUser() user: AuthenticatedRequestUser, @Param('projectId', ParseUUIDPipe) projectId: string) {
    return this.projects.submitProject(user.activeOrganisation!.organisationId, user.userId, projectId);
  }

  @ApiBearerAuth()
  @RequireOrgContext()
  @RequirePermissions(PERMISSIONS.PROJECT_MANAGE)
  @Post('projects/:projectId/phases')
  createPhase(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body(new ZodValidationPipe(createProjectPhaseSchema))
    body: ReturnType<typeof createProjectPhaseSchema.parse>,
  ) {
    return this.projects.createPhase(user.activeOrganisation!.organisationId, projectId, body);
  }

  @ApiBearerAuth()
  @RequireOrgContext()
  @RequirePermissions(PERMISSIONS.PROJECT_MANAGE)
  @Post('projects/phases/:phaseId/buildings')
  createBuilding(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('phaseId', ParseUUIDPipe) phaseId: string,
    @Body(new ZodValidationPipe(createProjectBuildingSchema))
    body: ReturnType<typeof createProjectBuildingSchema.parse>,
  ) {
    return this.projects.createBuilding(user.activeOrganisation!.organisationId, phaseId, body);
  }

  @ApiBearerAuth()
  @RequireOrgContext()
  @RequirePermissions(PERMISSIONS.PROJECT_MANAGE)
  @Post('projects/:projectId/buildings/:buildingId/units')
  createFloorAndUnits(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('buildingId', ParseUUIDPipe) buildingId: string,
    @Body(new ZodValidationPipe(createFloorAndUnitsSchema))
    body: ReturnType<typeof createFloorAndUnitsSchema.parse>,
  ) {
    return this.projects.createFloorAndUnits(
      user.activeOrganisation!.organisationId,
      projectId,
      buildingId,
      body,
    );
  }

  @Public()
  @Post('units/reserve')
  reserveUnit(
    @Body(new ZodValidationPipe(createUnitReservationSchema)) dto: CreateUnitReservationInput,
  ) {
    return this.projects.reserveUnit(dto);
  }

  @ApiBearerAuth()
  @RequireOrgContext()
  @RequirePermissions(PERMISSIONS.UNIT_RESERVE_UPDATE)
  @Patch('units/:unitId/status')
  transitionUnitStatus(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('unitId', ParseUUIDPipe) unitId: string,
    @Body(new ZodValidationPipe(transitionUnitStatusSchema)) dto: TransitionUnitStatusInput,
  ) {
    return this.projects.transitionUnitStatus(unitId, user, dto);
  }

  @ApiBearerAuth()
  @RequireOrgContext()
  @RequirePermissions(PERMISSIONS.CHANNEL_PARTNER_MANAGE)
  @Get('projects/channel-partners/list')
  listPartners(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.projects.listChannelPartners(user.activeOrganisation!.organisationId);
  }

  @ApiBearerAuth()
  @RequireOrgContext()
  @RequirePermissions(PERMISSIONS.CHANNEL_PARTNER_MANAGE)
  @Post('projects/channel-partners')
  registerPartner(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(registerChannelPartnerSchema))
    body: ReturnType<typeof registerChannelPartnerSchema.parse>,
  ) {
    return this.projects.registerChannelPartner(user.activeOrganisation!.organisationId, body);
  }
}

@Module({
  controllers: [ProjectsController],
  providers: [ProjectsService],
  exports: [ProjectsService],
})
export class ProjectsModule {}
