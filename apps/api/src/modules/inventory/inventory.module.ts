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
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CoreInventoryStatus,
  DisclosureAuditEventType,
  DisclosureStage,
  Prisma,
} from '@prisma/client';
import { SystemRole } from '@aod/types';
import {
  attachCoreInventoryDocSchema,
  attachCoreInventoryMediaSchema,
  coreInventoryPresignSchema,
  createCoreInventorySchema,
  updateCoreInventorySchema,
  updateCoreInventoryStatusSchema,
} from '@aod/validation';
import * as crypto from 'node:crypto';
import { AuditService } from '../../common/audit/audit.module';
import { AuthenticatedRequestUser, CurrentUser } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AgentsModule, AgentsService } from '../agents/agents.module';
import { CoreMatchingModule, CoreMatchingService } from '../core-matching/core-matching.module';
import { DisclosureModule, DisclosureService } from '../disclosure/disclosure.module';
import { IntegrationsModule, IntegrationsService } from '../integrations/integrations.module';

const PLATFORM_ADMIN_ROLES = new Set<string>([
  SystemRole.SUPER_ADMIN,
  SystemRole.SUPPORT_ADMIN,
  SystemRole.MODERATION_STAFF,
]);

function serializeInventoryForOwner<
  T extends {
    askingPrice: unknown;
    builtUpAreaSqFt: unknown;
    carpetAreaSqFt: unknown;
    plotAreaSqFt: unknown;
    commissionExpectationPct: unknown;
  },
>(row: T) {
  return {
    ...row,
    askingPrice: Number(row.askingPrice),
    builtUpAreaSqFt: row.builtUpAreaSqFt ? Number(row.builtUpAreaSqFt) : null,
    carpetAreaSqFt: row.carpetAreaSqFt ? Number(row.carpetAreaSqFt) : null,
    plotAreaSqFt: row.plotAreaSqFt ? Number(row.plotAreaSqFt) : null,
    commissionExpectationPct: row.commissionExpectationPct
      ? Number(row.commissionExpectationPct)
      : null,
  };
}

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly agents: AgentsService,
    private readonly disclosure: DisclosureService,
    private readonly integrations: IntegrationsService,
    private readonly matching: CoreMatchingService,
    private readonly audit: AuditService,
  ) {}

  private buildUniqueSlug(title: string) {
    const base = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 64);
    return `inv-${base || 'property'}-${crypto.randomBytes(4).toString('hex')}`;
  }

  private async validateLocationHierarchy(stateId: string, cityId: string, localityId: string) {
    const locality = await this.prisma.locality.findUnique({
      where: { id: localityId },
      include: { city: { include: { state: true } } },
    });
    if (!locality || locality.cityId !== cityId || locality.city.stateId !== stateId) {
      throw new BadRequestException({
        code: 'INVALID_LOCATION_HIERARCHY',
        message: 'Selected locality, city, and state do not form a valid location hierarchy',
      });
    }
    return locality;
  }

  async createInventory(
    userId: string,
    dto: ReturnType<typeof createCoreInventorySchema.parse>,
  ) {
    const { agentProfile } = await this.agents.assertApprovedActiveAgent(userId);
    const locality = await this.validateLocationHierarchy(dto.stateId, dto.cityId, dto.localityId);

    const created = await this.prisma.propertyInventory.create({
      data: {
        agentUserId: userId,
        agentProfileId: agentProfile.id,
        organisationId: agentProfile.agencyOrganisationId ?? null,
        title: dto.title,
        slug: this.buildUniqueSlug(dto.title),
        summary: dto.summary,
        category: dto.category,
        propertyType: dto.propertyType,
        purpose: dto.purpose,
        status: CoreInventoryStatus.PENDING_REVIEW,
        stateId: dto.stateId,
        cityId: dto.cityId,
        localityId: dto.localityId,
        approxAreaLabel: `${locality.name}, ${locality.city.name}`,
        askingPrice: dto.askingPrice,
        currency: dto.currency,
        bedrooms: dto.bedrooms ?? null,
        bathrooms: dto.bathrooms ?? null,
        builtUpAreaSqFt: dto.builtUpAreaSqFt ?? null,
        carpetAreaSqFt: dto.carpetAreaSqFt ?? null,
        plotAreaSqFt: dto.plotAreaSqFt ?? null,
        facing: dto.facing ?? null,
        furnishing: dto.furnishing ?? null,
        possessionTimeline: dto.possessionTimeline ?? null,
        commissionExpectationPct: dto.commissionExpectationPct ?? null,
        connectivityHighlights: dto.connectivityHighlights ?? [],
        isAvailableForMatching: false,
        confidentialDetail: {
          create: {
            exactAddressLine: dto.exactAddressLine,
            landmark: dto.landmark ?? null,
            postalCode: dto.postalCode ?? null,
            unitNumberOrPlotCode: dto.unitNumberOrPlotCode ?? null,
            latitude: dto.latitude ?? null,
            longitude: dto.longitude ?? null,
            nearbyConnectivityJson: dto.nearbyConnectivityJson
              ? (dto.nearbyConnectivityJson as Prisma.InputJsonValue)
              : undefined,
            sellerReferenceLabel: dto.sellerReferenceLabel ?? null,
            sellerClientName: dto.sellerClientName ?? null,
            sellerClientPhone: dto.sellerClientPhone ?? null,
            sellerClientEmail: dto.sellerClientEmail ?? null,
            ownerAuthorizationNote: dto.ownerAuthorizationNote ?? null,
          },
        },
      },
      include: {
        state: { select: { id: true, name: true, code: true } },
        city: { select: { id: true, name: true, slug: true } },
        locality: { select: { id: true, name: true, slug: true } },
        confidentialDetail: true,
        media: { orderBy: { sortOrder: 'asc' } },
        documents: true,
      },
    });

    await this.audit.log({
      actorUserId: userId,
      action: 'CORE_INVENTORY_CREATED',
      resourceType: 'PROPERTY_INVENTORY',
      resourceId: created.id,
      metadata: { category: created.category, propertyType: created.propertyType },
    });

    await this.matching.autoMatchForInventory(created.id).catch(() => null);

    return serializeInventoryForOwner(created);
  }

  async listMyInventory(userId: string) {
    await this.agents.ensureAgentProfile(userId);
    const items = await this.prisma.propertyInventory.findMany({
      where: { agentUserId: userId, deletedAt: null },
      orderBy: { updatedAt: 'desc' },
      include: {
        state: { select: { id: true, name: true } },
        city: { select: { id: true, name: true } },
        locality: { select: { id: true, name: true } },
        confidentialDetail: true,
        media: { orderBy: { sortOrder: 'asc' } },
        documents: true,
      },
    });
    return items.map(serializeInventoryForOwner);
  }

  async getInventoryForOwnerOrAdmin(caller: AuthenticatedRequestUser, inventoryId: string) {
    const row = await this.prisma.propertyInventory.findUnique({
      where: { id: inventoryId },
      include: {
        state: { select: { id: true, name: true, code: true } },
        city: { select: { id: true, name: true, slug: true } },
        locality: { select: { id: true, name: true, slug: true } },
        confidentialDetail: true,
        media: { orderBy: { sortOrder: 'asc' } },
        documents: true,
      },
    });
    if (!row || row.deletedAt) {
      throw new NotFoundException('Property inventory item not found');
    }

    const isAdmin = caller.roles.some((r) => PLATFORM_ADMIN_ROLES.has(r));
    if (row.agentUserId !== caller.userId && !isAdmin) {
      await this.disclosure.recordAuditEvent({
        actorUserId: caller.userId,
        inventoryId: row.id,
        requestedStage: DisclosureStage.STAGE_3_FULL_DISCLOSURE,
        effectiveStage: DisclosureStage.STAGE_1_DISCOVERY,
        eventType: DisclosureAuditEventType.STAGE3_ACCESS_BLOCKED,
        allowed: false,
        reason: 'RAW_INVENTORY_IDOR_BLOCKED',
      });
      throw new ForbiddenException({
        code: 'INVENTORY_ACCESS_FORBIDDEN',
        message: 'Only the owning agent may view confidential inventory details directly.',
      });
    }

    return serializeInventoryForOwner(row);
  }

  private async assertOwnsInventory(userId: string, inventoryId: string) {
    await this.agents.assertApprovedActiveAgent(userId);
    const row = await this.prisma.propertyInventory.findUnique({
      where: { id: inventoryId },
      include: { confidentialDetail: true },
    });
    if (!row || row.deletedAt) {
      throw new NotFoundException('Property inventory item not found');
    }
    if (row.agentUserId !== userId) {
      throw new ForbiddenException('You can only modify your own property inventory');
    }
    return row;
  }

  async updateInventory(
    userId: string,
    inventoryId: string,
    dto: ReturnType<typeof updateCoreInventorySchema.parse>,
  ) {
    const existing = await this.assertOwnsInventory(userId, inventoryId);
    const targetStateId = dto.stateId ?? existing.stateId;
    const targetCityId = dto.cityId ?? existing.cityId;
    const targetLocalityId = dto.localityId ?? existing.localityId;

    let approxAreaLabel = existing.approxAreaLabel;
    if (dto.stateId || dto.cityId || dto.localityId) {
      const loc = await this.validateLocationHierarchy(targetStateId, targetCityId, targetLocalityId);
      approxAreaLabel = `${loc.name}, ${loc.city.name}`;
    }

    const updated = await this.prisma.propertyInventory.update({
      where: { id: inventoryId },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.summary !== undefined ? { summary: dto.summary } : {}),
        ...(dto.category !== undefined ? { category: dto.category } : {}),
        ...(dto.propertyType !== undefined ? { propertyType: dto.propertyType } : {}),
        ...(dto.purpose !== undefined ? { purpose: dto.purpose } : {}),
        stateId: targetStateId,
        cityId: targetCityId,
        localityId: targetLocalityId,
        approxAreaLabel,
        ...(dto.askingPrice !== undefined ? { askingPrice: dto.askingPrice } : {}),
        ...(dto.currency !== undefined ? { currency: dto.currency } : {}),
        ...(dto.bedrooms !== undefined ? { bedrooms: dto.bedrooms } : {}),
        ...(dto.bathrooms !== undefined ? { bathrooms: dto.bathrooms } : {}),
        ...(dto.builtUpAreaSqFt !== undefined ? { builtUpAreaSqFt: dto.builtUpAreaSqFt } : {}),
        ...(dto.carpetAreaSqFt !== undefined ? { carpetAreaSqFt: dto.carpetAreaSqFt } : {}),
        ...(dto.plotAreaSqFt !== undefined ? { plotAreaSqFt: dto.plotAreaSqFt } : {}),
        ...(dto.facing !== undefined ? { facing: dto.facing } : {}),
        ...(dto.furnishing !== undefined ? { furnishing: dto.furnishing } : {}),
        ...(dto.possessionTimeline !== undefined
          ? { possessionTimeline: dto.possessionTimeline }
          : {}),
        ...(dto.commissionExpectationPct !== undefined
          ? { commissionExpectationPct: dto.commissionExpectationPct }
          : {}),
        ...(dto.connectivityHighlights !== undefined
          ? { connectivityHighlights: dto.connectivityHighlights }
          : {}),
        confidentialDetail: {
          upsert: {
            create: {
              exactAddressLine: dto.exactAddressLine ?? existing.confidentialDetail?.exactAddressLine ?? '',
              landmark: dto.landmark ?? null,
              postalCode: dto.postalCode ?? null,
              unitNumberOrPlotCode: dto.unitNumberOrPlotCode ?? null,
              latitude: dto.latitude ?? null,
              longitude: dto.longitude ?? null,
              sellerReferenceLabel: dto.sellerReferenceLabel ?? null,
              sellerClientName: dto.sellerClientName ?? null,
              sellerClientPhone: dto.sellerClientPhone ?? null,
              sellerClientEmail: dto.sellerClientEmail ?? null,
              ownerAuthorizationNote: dto.ownerAuthorizationNote ?? null,
            },
            update: {
              ...(dto.exactAddressLine !== undefined
                ? { exactAddressLine: dto.exactAddressLine }
                : {}),
              ...(dto.landmark !== undefined ? { landmark: dto.landmark } : {}),
              ...(dto.postalCode !== undefined ? { postalCode: dto.postalCode } : {}),
              ...(dto.unitNumberOrPlotCode !== undefined
                ? { unitNumberOrPlotCode: dto.unitNumberOrPlotCode }
                : {}),
              ...(dto.latitude !== undefined ? { latitude: dto.latitude } : {}),
              ...(dto.longitude !== undefined ? { longitude: dto.longitude } : {}),
              ...(dto.nearbyConnectivityJson !== undefined
                ? { nearbyConnectivityJson: dto.nearbyConnectivityJson as Prisma.InputJsonValue }
                : {}),
              ...(dto.sellerReferenceLabel !== undefined
                ? { sellerReferenceLabel: dto.sellerReferenceLabel }
                : {}),
              ...(dto.sellerClientName !== undefined
                ? { sellerClientName: dto.sellerClientName }
                : {}),
              ...(dto.sellerClientPhone !== undefined
                ? { sellerClientPhone: dto.sellerClientPhone }
                : {}),
              ...(dto.sellerClientEmail !== undefined
                ? { sellerClientEmail: dto.sellerClientEmail }
                : {}),
              ...(dto.ownerAuthorizationNote !== undefined
                ? { ownerAuthorizationNote: dto.ownerAuthorizationNote }
                : {}),
            },
          },
        },
      },
      include: {
        state: { select: { id: true, name: true } },
        city: { select: { id: true, name: true } },
        locality: { select: { id: true, name: true } },
        confidentialDetail: true,
        media: { orderBy: { sortOrder: 'asc' } },
        documents: true,
      },
    });

    if (updated.status === CoreInventoryStatus.OPEN_FOR_MATCHING) {
      await this.matching.autoMatchForInventory(updated.id).catch(() => null);
    }

    return serializeInventoryForOwner(updated);
  }

  async updateStatus(
    userId: string,
    inventoryId: string,
    dto: ReturnType<typeof updateCoreInventoryStatusSchema.parse>,
  ) {
    const existing = await this.assertOwnsInventory(userId, inventoryId);
    const nextStatus = dto.status as CoreInventoryStatus;
    if (
      (existing.status === CoreInventoryStatus.PENDING_REVIEW ||
        existing.status === CoreInventoryStatus.INACTIVE) &&
      (nextStatus === CoreInventoryStatus.OPEN_FOR_MATCHING ||
        nextStatus === CoreInventoryStatus.VERIFIED)
    ) {
      throw new BadRequestException('Inventory must be verified by Super Admin before opening for matching.');
    }
    const isAvailableForMatching =
      nextStatus === CoreInventoryStatus.OPEN_FOR_MATCHING ||
      nextStatus === CoreInventoryStatus.VERIFIED;

    const updated = await this.prisma.propertyInventory.update({
      where: { id: inventoryId },
      data: {
        status: nextStatus,
        isAvailableForMatching,
        statusChangedAt: new Date(),
      },
    });

    await this.audit.log({
      actorUserId: userId,
      action: 'CORE_INVENTORY_STATUS_CHANGED',
      resourceType: 'PROPERTY_INVENTORY',
      resourceId: inventoryId,
      metadata: { status: nextStatus, reason: dto.reason ?? null },
    });

    if (nextStatus === CoreInventoryStatus.OPEN_FOR_MATCHING) {
      await this.matching.autoMatchForInventory(updated.id).catch(() => null);
    }

    return serializeInventoryForOwner(updated);
  }

  async presignUpload(
    userId: string,
    inventoryId: string,
    dto: ReturnType<typeof coreInventoryPresignSchema.parse>,
  ) {
    await this.assertOwnsInventory(userId, inventoryId);
    const cleanName = dto.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const objectKey = `core-inventory/${inventoryId}/${dto.kind.toLowerCase()}-${Date.now()}-${cleanName}`;
    return this.integrations.createPresignedUpload({
      objectKey,
      contentType: dto.contentType,
      visibility: dto.kind === 'DOCUMENT' ? 'private' : 'public',
    });
  }

  async attachMedia(
    userId: string,
    inventoryId: string,
    dto: ReturnType<typeof attachCoreInventoryMediaSchema.parse>,
  ) {
    await this.assertOwnsInventory(userId, inventoryId);
    if (!dto.objectKey.startsWith(`core-inventory/${inventoryId}/`)) {
      throw new ForbiddenException('Media objectKey does not belong to this inventory item');
    }
    return this.prisma.propertyInventoryMedia.create({
      data: {
        inventoryId,
        mediaType: dto.mediaType,
        objectKey: dto.objectKey,
        url: dto.url,
        caption: dto.caption ?? null,
        isRedactedForStage1: dto.isRedactedForStage1,
        sortOrder: dto.sortOrder,
      },
    });
  }

  async attachDocument(
    userId: string,
    inventoryId: string,
    dto: ReturnType<typeof attachCoreInventoryDocSchema.parse>,
  ) {
    await this.assertOwnsInventory(userId, inventoryId);
    if (!dto.objectKey.startsWith(`core-inventory/${inventoryId}/`)) {
      throw new ForbiddenException('Document objectKey does not belong to this inventory item');
    }
    return this.prisma.propertyInventoryDocument.create({
      data: {
        inventoryId,
        documentType: dto.documentType,
        fileName: dto.fileName,
        objectKey: dto.objectKey,
        contentType: dto.contentType,
        sizeBytes: dto.sizeBytes,
        isStage3Only: true,
      },
    });
  }

  async downloadDocument(caller: AuthenticatedRequestUser, inventoryId: string, docId: string) {
    const doc = await this.prisma.propertyInventoryDocument.findFirst({
      where: { id: docId, inventoryId },
      include: { inventory: true },
    });
    if (!doc || doc.inventory.deletedAt) {
      throw new NotFoundException('Inventory document not found');
    }

    const isAdmin = caller.roles.some((r) => PLATFORM_ADMIN_ROLES.has(r));
    const isOwner = doc.inventory.agentUserId === caller.userId;
    if (!isOwner && !isAdmin) {
      await this.disclosure.assertStage3UnlockedOrThrow({
        actorUserId: caller.userId,
        inventoryId,
        eventType: DisclosureAuditEventType.PRIVATE_DOCUMENT_BLOCKED,
      });
      const grant = await this.prisma.disclosureGrant.findFirst({
        where: {
          grantedToUserId: caller.userId,
          stage: DisclosureStage.STAGE_3_FULL_DISCLOSURE,
          isActive: true,
          revokedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
          collaboration: {
            match: { inventoryId },
          },
        },
        select: { id: true },
      });
      if (!grant) {
        await this.disclosure.recordAuditEvent({
          actorUserId: caller.userId,
          inventoryId,
          requestedStage: DisclosureStage.STAGE_3_FULL_DISCLOSURE,
          effectiveStage: DisclosureStage.STAGE_1_DISCOVERY,
          eventType: DisclosureAuditEventType.PRIVATE_DOCUMENT_BLOCKED,
          allowed: false,
          reason: 'NO_ACTIVE_STAGE3_GRANT_FOR_CALLER',
        });
        throw new ForbiddenException(
          'You do not have an approved disclosure grant for this confidential document',
        );
      }
    }

    const clean = doc.objectKey.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!clean.startsWith(`core-inventory/${inventoryId}/`) && !clean.startsWith('listings/')) {
      throw new ForbiddenException('Invalid inventory document storage prefix');
    }

    const signed = this.integrations.createPresignedDownload({
      objectKey: clean,
      visibility: doc.isStage3Only ? 'private' : 'public',
    });
    if (!signed.configured) {
      throw new ServiceUnavailableException({
        code: 'STORAGE_UNCONFIGURED',
        message: signed.message,
      });
    }

    await this.disclosure.recordAuditEvent({
      actorUserId: caller.userId,
      inventoryId,
      requestedStage: DisclosureStage.STAGE_3_FULL_DISCLOSURE,
      effectiveStage: DisclosureStage.STAGE_3_FULL_DISCLOSURE,
      eventType: DisclosureAuditEventType.PRIVATE_DOCUMENT_ACCESSED,
      allowed: true,
      reason: isOwner
        ? 'OWNER_SELF_ACCESS'
        : isAdmin
          ? 'COMPLIANCE_ADMIN_ACCESS'
          : 'GRANTED_PARTNER_ACCESS',
      metadata: { docId: doc.id },
    });

    return signed;
  }
}

@ApiTags('core-inventory')
@ApiBearerAuth()
@Controller('core/inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Post()
  create(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(createCoreInventorySchema))
    dto: ReturnType<typeof createCoreInventorySchema.parse>,
  ) {
    return this.inventory.createInventory(user.userId, dto);
  }

  @Get('mine')
  listMine(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.inventory.listMyInventory(user.userId);
  }

  @Get(':id')
  getOne(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.inventory.getInventoryForOwnerOrAdmin(user, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateCoreInventorySchema))
    dto: ReturnType<typeof updateCoreInventorySchema.parse>,
  ) {
    return this.inventory.updateInventory(user.userId, id, dto);
  }

  @Patch(':id/status')
  updateStatus(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateCoreInventoryStatusSchema))
    dto: ReturnType<typeof updateCoreInventoryStatusSchema.parse>,
  ) {
    return this.inventory.updateStatus(user.userId, id, dto);
  }

  @Post(':id/upload/presign')
  presign(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(coreInventoryPresignSchema))
    dto: ReturnType<typeof coreInventoryPresignSchema.parse>,
  ) {
    return this.inventory.presignUpload(user.userId, id, dto);
  }

  @Post(':id/media')
  attachMedia(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(attachCoreInventoryMediaSchema))
    dto: ReturnType<typeof attachCoreInventoryMediaSchema.parse>,
  ) {
    return this.inventory.attachMedia(user.userId, id, dto);
  }

  @Post(':id/documents')
  attachDocument(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(attachCoreInventoryDocSchema))
    dto: ReturnType<typeof attachCoreInventoryDocSchema.parse>,
  ) {
    return this.inventory.attachDocument(user.userId, id, dto);
  }

  @Get(':id/documents/:docId/download')
  downloadDoc(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('docId', ParseUUIDPipe) docId: string,
  ) {
    return this.inventory.downloadDocument(user, id, docId);
  }
}

@Module({
  imports: [AgentsModule, DisclosureModule, IntegrationsModule, CoreMatchingModule],
  controllers: [InventoryController],
  providers: [InventoryService],
  exports: [InventoryService],
})
export class InventoryModule {}
