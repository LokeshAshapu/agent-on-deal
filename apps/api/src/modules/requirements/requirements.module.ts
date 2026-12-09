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
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CoreRequirementStatus } from '@prisma/client';
import { SystemRole } from '@aod/types';
import {
  createCoreRequirementSchema,
  updateCoreRequirementSchema,
  updateCoreRequirementStatusSchema,
} from '@aod/validation';
import { AuditService } from '../../common/audit/audit.module';
import { AuthenticatedRequestUser, CurrentUser } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AgentsModule, AgentsService } from '../agents/agents.module';
import { CoreMatchingModule, CoreMatchingService } from '../core-matching/core-matching.module';

const PLATFORM_ADMIN_ROLES = new Set<string>([
  SystemRole.SUPER_ADMIN,
  SystemRole.SUPPORT_ADMIN,
  SystemRole.MODERATION_STAFF,
]);

function serializeRequirementForOwner<
  T extends {
    budgetMin: unknown;
    budgetMax: unknown;
    minAreaSqFt: unknown;
    maxAreaSqFt: unknown;
  },
>(row: T) {
  return {
    ...row,
    budgetMin: Number(row.budgetMin),
    budgetMax: Number(row.budgetMax),
    minAreaSqFt: row.minAreaSqFt ? Number(row.minAreaSqFt) : null,
    maxAreaSqFt: row.maxAreaSqFt ? Number(row.maxAreaSqFt) : null,
  };
}

@Injectable()
export class RequirementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly agents: AgentsService,
    private readonly matching: CoreMatchingService,
    private readonly audit: AuditService,
  ) {}

  private async validateCityAndLocalities(cityId: string, localityIds: string[]) {
    const city = await this.prisma.city.findUnique({ where: { id: cityId }, select: { id: true } });
    if (!city) {
      throw new BadRequestException({ code: 'INVALID_CITY', message: 'Invalid cityId' });
    }
    const localities = await this.prisma.locality.findMany({
      where: { id: { in: localityIds }, cityId },
      select: { id: true },
    });
    if (localities.length !== new Set(localityIds).size) {
      throw new BadRequestException({
        code: 'INVALID_LOCALITIES',
        message: 'One or more preferred localities do not belong to the selected city',
      });
    }
  }

  async createRequirement(
    userId: string,
    dto: ReturnType<typeof createCoreRequirementSchema.parse>,
  ) {
    const { agentProfile } = await this.agents.assertApprovedActiveAgent(userId);
    await this.validateCityAndLocalities(dto.cityId, dto.preferredLocalityIds);

    const created = await this.prisma.coreRequirement.create({
      data: {
        agentUserId: userId,
        agentProfileId: agentProfile.id,
        organisationId: agentProfile.agencyOrganisationId ?? null,
        title: dto.title,
        summary: dto.summary,
        category: dto.category,
        propertyType: dto.propertyType,
        purpose: dto.purpose,
        status: CoreRequirementStatus.OPEN_FOR_MATCHING,
        cityId: dto.cityId,
        budgetMin: dto.budgetMin,
        budgetMax: dto.budgetMax,
        currency: dto.currency,
        minAreaSqFt: dto.minAreaSqFt ?? null,
        maxAreaSqFt: dto.maxAreaSqFt ?? null,
        minBedrooms: dto.minBedrooms ?? null,
        preferredFacing: dto.preferredFacing ?? null,
        furnishingPreference: dto.furnishingPreference ?? null,
        urgencyLabel: dto.urgencyLabel ?? null,
        additionalPreferences: dto.additionalPreferences ?? null,
        preferredLocalities: {
          create: Array.from(new Set(dto.preferredLocalityIds)).map((localityId) => ({ localityId })),
        },
        confidentialDetail: {
          create: {
            buyerClientName: dto.buyerClientName ?? null,
            buyerClientPhone: dto.buyerClientPhone ?? null,
            buyerClientEmail: dto.buyerClientEmail ?? null,
            buyerFundingNote: dto.buyerFundingNote ?? null,
          },
        },
      },
      include: {
        city: { select: { id: true, name: true } },
        preferredLocalities: { include: { locality: { select: { id: true, name: true } } } },
        confidentialDetail: true,
      },
    });

    await this.audit.log({
      actorUserId: userId,
      action: 'CORE_REQUIREMENT_CREATED',
      resourceType: 'CORE_REQUIREMENT',
      resourceId: created.id,
      metadata: { category: created.category, propertyType: created.propertyType },
    });

    await this.matching.autoMatchForRequirement(created.id).catch(() => null);

    return serializeRequirementForOwner(created);
  }

  async listMyRequirements(userId: string) {
    await this.agents.ensureAgentProfile(userId);
    const items = await this.prisma.coreRequirement.findMany({
      where: { agentUserId: userId, deletedAt: null },
      orderBy: { updatedAt: 'desc' },
      include: {
        city: { select: { id: true, name: true } },
        preferredLocalities: { include: { locality: { select: { id: true, name: true } } } },
        confidentialDetail: true,
      },
    });
    return items.map(serializeRequirementForOwner);
  }

  async getRequirementForOwnerOrAdmin(caller: AuthenticatedRequestUser, requirementId: string) {
    const row = await this.prisma.coreRequirement.findUnique({
      where: { id: requirementId },
      include: {
        city: { select: { id: true, name: true } },
        preferredLocalities: { include: { locality: { select: { id: true, name: true } } } },
        confidentialDetail: true,
      },
    });
    if (!row || row.deletedAt) {
      throw new NotFoundException('Buyer requirement not found');
    }
    const isAdmin = caller.roles.some((r) => PLATFORM_ADMIN_ROLES.has(r));
    if (row.agentUserId !== caller.userId && !isAdmin) {
      throw new ForbiddenException('You can only access confidential details of your own requirements');
    }
    return serializeRequirementForOwner(row);
  }

  private async assertOwnsRequirement(userId: string, requirementId: string) {
    await this.agents.assertApprovedActiveAgent(userId);
    const row = await this.prisma.coreRequirement.findUnique({ where: { id: requirementId } });
    if (!row || row.deletedAt) {
      throw new NotFoundException('Buyer requirement not found');
    }
    if (row.agentUserId !== userId) {
      throw new ForbiddenException('You can only modify your own buyer requirements');
    }
    return row;
  }

  async updateRequirement(
    userId: string,
    requirementId: string,
    dto: ReturnType<typeof updateCoreRequirementSchema.parse>,
  ) {
    const existing = await this.assertOwnsRequirement(userId, requirementId);
    const targetCityId = dto.cityId ?? existing.cityId;
    const minBudget = dto.budgetMin ?? Number(existing.budgetMin);
    const maxBudget = dto.budgetMax ?? Number(existing.budgetMax);
    if (maxBudget < minBudget) {
      throw new BadRequestException('budgetMax must be greater than or equal to budgetMin');
    }

    if (dto.preferredLocalityIds) {
      await this.validateCityAndLocalities(targetCityId, dto.preferredLocalityIds);
    } else if (dto.cityId && dto.cityId !== existing.cityId) {
      throw new BadRequestException('Provide preferredLocalityIds when changing cityId');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.preferredLocalityIds) {
        await tx.coreRequirementLocality.deleteMany({ where: { requirementId } });
        for (const localityId of Array.from(new Set(dto.preferredLocalityIds))) {
          await tx.coreRequirementLocality.create({ data: { requirementId, localityId } });
        }
      }

      return tx.coreRequirement.update({
        where: { id: requirementId },
        data: {
          ...(dto.title !== undefined ? { title: dto.title } : {}),
          ...(dto.summary !== undefined ? { summary: dto.summary } : {}),
          ...(dto.category !== undefined ? { category: dto.category } : {}),
          ...(dto.propertyType !== undefined ? { propertyType: dto.propertyType } : {}),
          ...(dto.purpose !== undefined ? { purpose: dto.purpose } : {}),
          cityId: targetCityId,
          ...(dto.budgetMin !== undefined ? { budgetMin: dto.budgetMin } : {}),
          ...(dto.budgetMax !== undefined ? { budgetMax: dto.budgetMax } : {}),
          ...(dto.minAreaSqFt !== undefined ? { minAreaSqFt: dto.minAreaSqFt } : {}),
          ...(dto.maxAreaSqFt !== undefined ? { maxAreaSqFt: dto.maxAreaSqFt } : {}),
          ...(dto.minBedrooms !== undefined ? { minBedrooms: dto.minBedrooms } : {}),
          ...(dto.preferredFacing !== undefined ? { preferredFacing: dto.preferredFacing } : {}),
          ...(dto.furnishingPreference !== undefined
            ? { furnishingPreference: dto.furnishingPreference }
            : {}),
          ...(dto.urgencyLabel !== undefined ? { urgencyLabel: dto.urgencyLabel } : {}),
          ...(dto.additionalPreferences !== undefined
            ? { additionalPreferences: dto.additionalPreferences }
            : {}),
          confidentialDetail: {
            upsert: {
              create: {
                buyerClientName: dto.buyerClientName ?? null,
                buyerClientPhone: dto.buyerClientPhone ?? null,
                buyerClientEmail: dto.buyerClientEmail ?? null,
                buyerFundingNote: dto.buyerFundingNote ?? null,
              },
              update: {
                ...(dto.buyerClientName !== undefined
                  ? { buyerClientName: dto.buyerClientName }
                  : {}),
                ...(dto.buyerClientPhone !== undefined
                  ? { buyerClientPhone: dto.buyerClientPhone }
                  : {}),
                ...(dto.buyerClientEmail !== undefined
                  ? { buyerClientEmail: dto.buyerClientEmail }
                  : {}),
                ...(dto.buyerFundingNote !== undefined
                  ? { buyerFundingNote: dto.buyerFundingNote }
                  : {}),
              },
            },
          },
        },
        include: {
          city: { select: { id: true, name: true } },
          preferredLocalities: { include: { locality: { select: { id: true, name: true } } } },
          confidentialDetail: true,
        },
      });
    });

    if (updated.status === CoreRequirementStatus.OPEN_FOR_MATCHING) {
      await this.matching.autoMatchForRequirement(updated.id).catch(() => null);
    }

    return serializeRequirementForOwner(updated);
  }

  async updateStatus(
    userId: string,
    requirementId: string,
    dto: ReturnType<typeof updateCoreRequirementStatusSchema.parse>,
  ) {
    await this.assertOwnsRequirement(userId, requirementId);
    const updated = await this.prisma.coreRequirement.update({
      where: { id: requirementId },
      data: {
        status: dto.status as CoreRequirementStatus,
      },
    });
    await this.audit.log({
      actorUserId: userId,
      action: 'CORE_REQUIREMENT_STATUS_CHANGED',
      resourceType: 'CORE_REQUIREMENT',
      resourceId: requirementId,
      metadata: { status: dto.status, reason: dto.reason ?? null },
    });
    if (updated.status === CoreRequirementStatus.OPEN_FOR_MATCHING) {
      await this.matching.autoMatchForRequirement(updated.id).catch(() => null);
    }
    return serializeRequirementForOwner(updated);
  }
}

@ApiTags('core-requirements')
@ApiBearerAuth()
@Controller('core/requirements')
export class RequirementsController {
  constructor(private readonly requirements: RequirementsService) {}

  @Post()
  create(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(createCoreRequirementSchema))
    dto: ReturnType<typeof createCoreRequirementSchema.parse>,
  ) {
    return this.requirements.createRequirement(user.userId, dto);
  }

  @Get('mine')
  listMine(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.requirements.listMyRequirements(user.userId);
  }

  @Get(':id')
  getOne(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.requirements.getRequirementForOwnerOrAdmin(user, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateCoreRequirementSchema))
    dto: ReturnType<typeof updateCoreRequirementSchema.parse>,
  ) {
    return this.requirements.updateRequirement(user.userId, id, dto);
  }

  @Patch(':id/status')
  updateStatus(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateCoreRequirementStatusSchema))
    dto: ReturnType<typeof updateCoreRequirementStatusSchema.parse>,
  ) {
    return this.requirements.updateStatus(user.userId, id, dto);
  }
}

@Module({
  imports: [AgentsModule, CoreMatchingModule],
  controllers: [RequirementsController],
  providers: [RequirementsService],
  exports: [RequirementsService],
})
export class RequirementsModule {}
