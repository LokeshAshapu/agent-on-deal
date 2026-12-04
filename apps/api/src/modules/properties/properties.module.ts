import * as crypto from 'node:crypto';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Headers,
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
import { JwtModule, JwtService } from '@nestjs/jwt';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ListingStatus, Prisma, VerificationStatus } from '@prisma/client';
import { PERMISSIONS, SystemRole, type PropertySummaryDto } from '@aod/types';
import {
  attachDocumentSchema,
  attachMediaSchema,
  createPropertySchema,
  presignMediaSchema,
  updatePropertySchema,
  type CreatePropertyInput,
  type UpdatePropertyInput,
} from '@aod/validation';
import { getJwtAccessSecret } from '../../common/env/secrets';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.module';
import {
  AuthenticatedRequestUser,
  CurrentUser,
  Public,
} from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { IntegrationsModule, IntegrationsService } from '../integrations/integrations.module';

export function mapListingToSummary(row: {
  id: string;
  referenceCode: string;
  slug: string;
  title: string;
  purpose: string;
  listingStatus: string;
  verificationStatus: string;
  isFeatured: boolean;
  isSponsored: boolean;
  postedByType: string;
  currency: string;
  price: Prisma.Decimal | number;
  pricePerSqFt: Prisma.Decimal | number | null;
  viewCount: number;
  favouriteCount: number;
  publishedAt: Date | null;
  property: {
    category: string;
    propertyType: string;
    bedrooms: number | null;
    bathrooms: number | null;
    builtUpAreaSqFt: Prisma.Decimal | number | null;
    carpetAreaSqFt: Prisma.Decimal | number | null;
    plotAreaSqFt: Prisma.Decimal | number | null;
    furnishing: string | null;
    reraNumber: string | null;
    countryCode: string;
    latitude: number | null;
    longitude: number | null;
    hideExactAddress: boolean;
    city: { name: string };
    locality: { name: string };
    state: { name: string };
  };
  constructionStatus: string;
  media?: Array<{ url: string; isCover: boolean; sortOrder: number }>;
  createdBy?: { id: string; fullName: string; slug: string | null; profile?: { verificationStatus: string } | null };
  organisation?: { id: string; name: string; slug: string; verificationStatus: string } | null;
}, options?: { includeCoordinates?: boolean }): PropertySummaryDto {
  const cover = row.media?.find((m) => m.isCover) || row.media?.[0];
  const allowCoordinates = Boolean(options?.includeCoordinates) && !row.property.hideExactAddress;
  return {
    id: row.id,
    referenceCode: row.referenceCode,
    slug: row.slug,
    title: row.title,
    purpose: row.purpose,
    category: row.property.category,
    propertyType: row.property.propertyType,
    listingStatus: row.listingStatus,
    verificationStatus: row.verificationStatus,
    isFeatured: row.isFeatured,
    isSponsored: row.isSponsored,
    postedByType: row.postedByType,
    currency: row.currency,
    price: Number(row.price),
    pricePerSqFt: row.pricePerSqFt ? Number(row.pricePerSqFt) : null,
    bedrooms: row.property.bedrooms,
    bathrooms: row.property.bathrooms,
    builtUpAreaSqFt: row.property.builtUpAreaSqFt ? Number(row.property.builtUpAreaSqFt) : null,
    carpetAreaSqFt: row.property.carpetAreaSqFt ? Number(row.property.carpetAreaSqFt) : null,
    plotAreaSqFt: row.property.plotAreaSqFt ? Number(row.property.plotAreaSqFt) : null,
    furnishing: row.property.furnishing,
    constructionStatus: row.constructionStatus,
    reraNumber: row.property.reraNumber,
    coverImageUrl: cover?.url ?? null,
    cityName: row.property.city.name,
    localityName: row.property.locality.name,
    stateName: row.property.state.name,
    countryCode: row.property.countryCode,
    latitude: allowCoordinates ? row.property.latitude : null,
    longitude: allowCoordinates ? row.property.longitude : null,
    viewCount: row.viewCount,
    favouriteCount: row.favouriteCount,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    postedBy: row.createdBy
      ? {
        id: row.organisation?.id || row.createdBy.id,
        name: row.createdBy.fullName,
        organisationName: row.organisation?.name ?? null,
        verificationStatus: row.organisation?.verificationStatus || row.createdBy.profile?.verificationStatus || 'UNVERIFIED',
        slug: row.organisation?.slug || row.createdBy.slug,
      }
      : undefined,
  };
}

@Injectable()
export class PropertiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly integrations: IntegrationsService,
    private readonly jwtService: JwtService,
  ) { }

  private computeCanonicalHash(dto: CreatePropertyInput): string {
    const norm = [
      dto.cityId,
      dto.localityId,
      dto.propertyType,
      dto.postalCode.trim().toLowerCase(),
      dto.addressLine.trim().toLowerCase().replace(/[^a-z0-9]/g, ''),
      String(dto.bedrooms ?? ''),
      String(Math.round(dto.builtUpAreaSqFt ?? dto.carpetAreaSqFt ?? dto.plotAreaSqFt ?? 0)),
    ].join('|');
    return crypto.createHash('sha256').update(norm).digest('hex');
  }

  private async enforceQuotaForUserOrOrg(userId: string, organisationId?: string | null) {
    const sub = await this.prisma.subscription.findFirst({
      where: {
        ...(organisationId ? { organisationId } : { userId }),
        status: { in: ['ACTIVE', 'TRIALING'] },
      },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    });
    const maxAllowed = sub?.plan.maxActiveListings ?? 3;
    const currentCount = await this.prisma.propertyListing.count({
      where: {
        ...(organisationId ? { organisationId } : { createdByUserId: userId, organisationId: null }),
        deletedAt: null,
        listingStatus: { in: [ListingStatus.SUBMITTED, ListingStatus.UNDER_REVIEW, ListingStatus.APPROVED, ListingStatus.PUBLISHED] },
      },
    });
    if (currentCount >= maxAllowed) {
      throw new ForbiddenException({
        code: 'LISTING_QUOTA_EXCEEDED',
        message: `Active/pending listing limit (${maxAllowed}) reached for current plan. Upgrade subscription or pause an existing listing.`,
      });
    }
  }

  async createListing(user: AuthenticatedRequestUser, dto: CreatePropertyInput) {
    const orgId = dto.organisationId || user.activeOrganisation?.organisationId || null;
    if (orgId && !user.roles.includes(SystemRole.SUPER_ADMIN)) {
      const mem = await this.prisma.organisationMember.findUnique({
        where: { organisationId_userId: { organisationId: orgId, userId: user.userId } },
      });
      if (!mem || mem.status !== 'ACTIVE') {
        throw new ForbiddenException({ code: 'ORG_ACCESS_DENIED', message: 'Not a member of specified organisation' });
      }
    }

    await this.enforceQuotaForUserOrOrg(user.userId, orgId);

    const canonicalHash = this.computeCanonicalHash(dto);
    const possibleDuplicate = await this.prisma.propertyListing.findFirst({
      where: {
        deletedAt: null,
        listingStatus: { notIn: [ListingStatus.ARCHIVED, ListingStatus.REJECTED] },
        purpose: dto.purpose,
        property: { canonicalHash },
      },
      select: { id: true, referenceCode: true, title: true },
    });

    if (possibleDuplicate) {
      throw new ConflictException({
        code: 'DUPLICATE_PROPERTY_DETECTED',
        message: `A matching active listing already exists (Ref: ${possibleDuplicate.referenceCode}). Update or renew the existing authoritative record instead.`,
        details: possibleDuplicate,
      });
    }

    const ref = `AOD-${dto.countryCode}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const slug = `${dto.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}-${ref.toLowerCase()}`;
    const area = dto.builtUpAreaSqFt ?? dto.carpetAreaSqFt ?? dto.plotAreaSqFt;

    let latitude = dto.latitude ?? null;
    let longitude = dto.longitude ?? null;
    if (latitude === null || longitude === null) {
      const loc = await this.prisma.locality.findUnique({
        where: { id: dto.localityId },
        select: { latitude: true, longitude: true },
      });
      if (loc) {
        latitude = latitude ?? loc.latitude;
        longitude = longitude ?? loc.longitude;
      }
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const property = await tx.property.create({
        data: {
          canonicalHash,
          category: dto.category,
          propertyType: dto.propertyType,
          countryCode: dto.countryCode,
          stateId: dto.stateId,
          cityId: dto.cityId,
          localityId: dto.localityId,
          neighbourhoodId: dto.neighbourhoodId ?? null,
          projectId: dto.projectId ?? null,
          addressLine: dto.addressLine,
          hideExactAddress: dto.hideExactAddress,
          postalCode: dto.postalCode,
          landmark: dto.landmark ?? null,
          latitude,
          longitude,
          bedrooms: dto.bedrooms ?? null,
          bathrooms: dto.bathrooms ?? null,
          balconies: dto.balconies ?? null,
          builtUpAreaSqFt: dto.builtUpAreaSqFt ?? null,
          carpetAreaSqFt: dto.carpetAreaSqFt ?? null,
          plotAreaSqFt: dto.plotAreaSqFt ?? null,
          floorNumber: dto.floorNumber ?? null,
          totalFloors: dto.totalFloors ?? null,
          furnishing: dto.furnishing ?? null,
          facing: dto.facing ?? null,
          propertyAgeYears: dto.propertyAgeYears ?? null,
          reraNumber: dto.reraNumber ?? null,
          ownershipType: dto.ownershipType,
          amenities: {
            create: dto.amenityIds.map((amenityId) => ({ amenityId })),
          },
        },
      });

      return tx.propertyListing.create({
        data: {
          referenceCode: ref,
          slug,
          propertyId: property.id,
          createdByUserId: user.userId,
          assignedToUserId: user.userId,
          organisationId: orgId,
          postedByType: dto.postedByType,
          purpose: dto.purpose,
          title: dto.title,
          description: dto.description,
          currency: dto.currency,
          price: dto.price,
          pricePerSqFt: area ? Math.round(dto.price / area) : null,
          securityDeposit: dto.securityDeposit ?? null,
          maintenanceMonthly: dto.maintenanceMonthly ?? null,
          priceNegotiable: dto.priceNegotiable,
          constructionStatus: dto.constructionStatus,
          availableFrom: dto.availableFrom ? new Date(dto.availableFrom) : null,
          listingStatus: ListingStatus.DRAFT,
          verificationStatus: VerificationStatus.UNVERIFIED,
          statusHistory: {
            create: {
              toStatus: ListingStatus.DRAFT,
              changedByUserId: user.userId,
              reason: 'Listing created as draft',
            },
          },
        },
        include: {
          property: { include: { city: true, locality: true, state: true } },
          media: true,
        },
      });
    });

    await this.audit.log({
      actorUserId: user.userId,
      organisationId: orgId,
      action: 'LISTING_CREATED',
      resourceType: 'PROPERTY_LISTING',
      resourceId: created.id,
    });

    return mapListingToSummary(created, { includeCoordinates: true });
  }

  private async assertCanMutateListing(user: AuthenticatedRequestUser, listingId: string) {
    const listing = await this.prisma.propertyListing.findUnique({
      where: { id: listingId },
      include: { property: true },
    });
    if (!listing || listing.deletedAt) {
      throw new NotFoundException('Property listing not found');
    }
    if (user.roles.includes(SystemRole.SUPER_ADMIN) || user.roles.includes(SystemRole.MODERATION_STAFF)) {
      return listing;
    }
    const isCreator = listing.createdByUserId === user.userId || listing.assignedToUserId === user.userId;
    const canEditOrgInventory =
      Boolean(listing.organisationId) &&
      user.activeOrganisation?.organisationId === listing.organisationId &&
      user.activeOrganisation.permissions.includes(PERMISSIONS.LISTING_UPDATE_ORG);
    if (!isCreator && !canEditOrgInventory) {
      throw new ForbiddenException({ code: 'LISTING_ACCESS_DENIED', message: 'You do not own or hold org edit permission for this listing' });
    }
    return listing;
  }

  async updateListing(user: AuthenticatedRequestUser, id: string, dto: UpdatePropertyInput) {
    const existing = await this.assertCanMutateListing(user, id);
    const previousPrice = Number(existing.price);
    const nextPrice = dto.price ?? previousPrice;
    const nextArea =
      dto.builtUpAreaSqFt ??
      dto.carpetAreaSqFt ??
      dto.plotAreaSqFt ??
      (existing.property.builtUpAreaSqFt ? Number(existing.property.builtUpAreaSqFt) : null) ??
      (existing.property.carpetAreaSqFt ? Number(existing.property.carpetAreaSqFt) : null) ??
      (existing.property.plotAreaSqFt ? Number(existing.property.plotAreaSqFt) : null);

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.property.update({
        where: { id: existing.propertyId },
        data: {
          ...(dto.addressLine ? { addressLine: dto.addressLine } : {}),
          ...(dto.hideExactAddress !== undefined ? { hideExactAddress: dto.hideExactAddress } : {}),
          ...(dto.postalCode ? { postalCode: dto.postalCode } : {}),
          ...(dto.landmark !== undefined ? { landmark: dto.landmark } : {}),
          ...(dto.latitude !== undefined ? { latitude: dto.latitude } : {}),
          ...(dto.longitude !== undefined ? { longitude: dto.longitude } : {}),
          ...(dto.bedrooms !== undefined ? { bedrooms: dto.bedrooms } : {}),
          ...(dto.bathrooms !== undefined ? { bathrooms: dto.bathrooms } : {}),
          ...(dto.builtUpAreaSqFt !== undefined ? { builtUpAreaSqFt: dto.builtUpAreaSqFt } : {}),
          ...(dto.carpetAreaSqFt !== undefined ? { carpetAreaSqFt: dto.carpetAreaSqFt } : {}),
          ...(dto.plotAreaSqFt !== undefined ? { plotAreaSqFt: dto.plotAreaSqFt } : {}),
          ...(dto.furnishing !== undefined ? { furnishing: dto.furnishing } : {}),
          ...(dto.facing !== undefined ? { facing: dto.facing } : {}),
          ...(dto.reraNumber !== undefined ? { reraNumber: dto.reraNumber } : {}),
        },
      });

      return tx.propertyListing.update({
        where: { id },
        data: {
          ...(dto.title ? { title: dto.title } : {}),
          ...(dto.description ? { description: dto.description } : {}),
          ...(dto.price ? { price: dto.price } : {}),
          ...(nextArea && nextArea > 0 ? { pricePerSqFt: Math.round(nextPrice / nextArea) } : {}),
          ...(dto.priceNegotiable !== undefined ? { priceNegotiable: dto.priceNegotiable } : {}),
          ...(dto.constructionStatus ? { constructionStatus: dto.constructionStatus } : {}),
        },
        include: { property: { include: { city: true, locality: true, state: true } }, media: true },
      });
    });

    if (dto.price && dto.price !== previousPrice) {
      await this.audit.log({
        actorUserId: user.userId,
        organisationId: existing.organisationId,
        action: 'LISTING_PRICE_CHANGED',
        resourceType: 'PROPERTY_LISTING',
        resourceId: id,
        metadata: { previousPrice, newPrice: dto.price },
      });
    }
    return mapListingToSummary(updated, { includeCoordinates: true });
  }

  async transitionStatus(
    user: AuthenticatedRequestUser,
    id: string,
    toStatus: ListingStatus,
    reason?: string,
  ) {
    const existing = await this.assertCanMutateListing(user, id);
    const ownerAllowedTargets: ListingStatus[] = [
      ListingStatus.SUBMITTED,
      ListingStatus.PAUSED,
      ListingStatus.ARCHIVED,
      ListingStatus.DRAFT,
    ];
    const isAdminOrMod =
      user.roles.includes(SystemRole.SUPER_ADMIN) || user.roles.includes(SystemRole.MODERATION_STAFF);

    if (!isAdminOrMod && !ownerAllowedTargets.includes(toStatus)) {
      throw new ForbiddenException({
        code: 'MODERATION_REQUIRED',
        message: 'Publishing, approving, or suspending listings requires platform moderation approval.',
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.propertyListing.update({
        where: { id },
        data: {
          listingStatus: toStatus,
          ...(toStatus === ListingStatus.PUBLISHED ? { publishedAt: new Date(), expiresAt: new Date(Date.now() + 90 * 86400000) } : {}),
          ...(reason ? { moderationReason: reason } : {}),
        },
      });
      await tx.propertyStatusHistory.create({
        data: {
          propertyListingId: id,
          fromStatus: existing.listingStatus,
          toStatus,
          changedByUserId: user.userId,
          reason: reason || `Status updated to ${toStatus}`,
        },
      });
      return next;
    });

    await this.audit.log({
      actorUserId: user.userId,
      action: 'LISTING_STATUS_TRANSITION',
      resourceType: 'PROPERTY_LISTING',
      resourceId: id,
      metadata: { from: existing.listingStatus, to: toStatus, reason },
    });

    return updated;
  }

  async renewListing(user: AuthenticatedRequestUser, id: string) {
    const existing = await this.assertCanMutateListing(user, id);
    const renewableStatuses: ListingStatus[] = [
      ListingStatus.EXPIRED,
      ListingStatus.PAUSED,
      ListingStatus.PUBLISHED,
    ];
    if (!renewableStatuses.includes(existing.listingStatus)) {
      throw new BadRequestException('Only published, paused, or expired listings can be renewed');
    }
    const nextExpiry = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
    return this.prisma.propertyListing.update({
      where: { id },
      data: {
        listingStatus: existing.listingStatus === ListingStatus.EXPIRED ? ListingStatus.PUBLISHED : existing.listingStatus,
        expiresAt: nextExpiry,
      },
    });
  }

  async listMyInventory(user: AuthenticatedRequestUser, scope: 'mine' | 'org') {
    const where: Prisma.PropertyListingWhereInput =
      scope === 'org' && user.activeOrganisation
        ? { organisationId: user.activeOrganisation.organisationId, deletedAt: null }
        : { createdByUserId: user.userId, deletedAt: null };

    const rows = await this.prisma.propertyListing.findMany({
      where,
      include: {
        property: { include: { city: true, locality: true, state: true } },
        media: { orderBy: { sortOrder: 'asc' } },
        createdBy: { select: { id: true, fullName: true, slug: true, profile: { select: { verificationStatus: true } } } },
        organisation: { select: { id: true, name: true, slug: true, verificationStatus: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((row) => mapListingToSummary(row, { includeCoordinates: true }));
  }

  async getOwnListingById(user: AuthenticatedRequestUser, listingId: string) {
    await this.assertCanMutateListing(user, listingId);
    const listing = await this.prisma.propertyListing.findUnique({
      where: { id: listingId },
      include: {
        property: {
          include: {
            state: true,
            city: true,
            locality: true,
            amenities: { include: { amenity: true } },
            features: true,
          },
        },
        media: { orderBy: { sortOrder: 'asc' } },
        documents: true,
        organisation: { select: { id: true, name: true, slug: true, verificationStatus: true } },
      },
    });
    if (!listing || listing.deletedAt) throw new NotFoundException('Property listing not found');
    return {
      ...listing,
      price: Number(listing.price),
      pricePerSqFt: listing.pricePerSqFt ? Number(listing.pricePerSqFt) : null,
      property: {
        ...listing.property,
        builtUpAreaSqFt: listing.property.builtUpAreaSqFt ? Number(listing.property.builtUpAreaSqFt) : null,
        carpetAreaSqFt: listing.property.carpetAreaSqFt ? Number(listing.property.carpetAreaSqFt) : null,
        plotAreaSqFt: listing.property.plotAreaSqFt ? Number(listing.property.plotAreaSqFt) : null,
      },
    };
  }

  async getPublicBySlug(slug: string, viewerUserId?: string) {
    const listing = await this.prisma.propertyListing.findUnique({
      where: { slug },
      include: {
        property: {
          include: {
            state: true,
            city: true,
            locality: true,
            neighbourhood: true,
            project: { select: { id: true, name: true, slug: true } },
            amenities: { include: { amenity: true } },
            features: true,
          },
        },
        media: { orderBy: { sortOrder: 'asc' } },
        createdBy: {
          select: {
            id: true,
            fullName: true,
            slug: true,
            profile: { select: { verificationStatus: true, bio: true, experienceYears: true } },
          },
        },
        organisation: {
          select: { id: true, name: true, slug: true, verificationStatus: true },
        },
      },
    });

    if (!listing || listing.deletedAt || listing.listingStatus !== ListingStatus.PUBLISHED) {
      throw new NotFoundException('Published property listing not found');
    }

    await this.prisma.propertyListing.update({
      where: { id: listing.id },
      data: { viewCount: { increment: 1 } },
    });

    if (viewerUserId) {
      await this.prisma.recentlyViewed.upsert({
        where: { userId_propertyListingId: { userId: viewerUserId, propertyListingId: listing.id } },
        update: { viewedAt: new Date() },
        create: { userId: viewerUserId, propertyListingId: listing.id },
      });
    }

    const similarRaw = await this.prisma.propertyListing.findMany({
      where: {
        id: { not: listing.id },
        listingStatus: ListingStatus.PUBLISHED,
        deletedAt: null,
        purpose: listing.purpose,
        property: { cityId: listing.property.cityId, category: listing.property.category },
      },
      include: {
        property: { include: { city: true, locality: true, state: true } },
        media: { orderBy: { sortOrder: 'asc' } },
        createdBy: { select: { id: true, fullName: true, slug: true, profile: { select: { verificationStatus: true } } } },
        organisation: { select: { id: true, name: true, slug: true, verificationStatus: true } },
      },
      take: 4,
    });

    return {
      listing: {
        ...listing,
        price: Number(listing.price),
        pricePerSqFt: listing.pricePerSqFt ? Number(listing.pricePerSqFt) : null,
        documents: [],
        property: {
          ...listing.property,
          addressLine: `${listing.property.locality.name}, ${listing.property.city.name} (Exact location disclosed only after approved confirmation)`,
          postalCode: null,
          landmark: null,
          latitude: null,
          longitude: null,
          builtUpAreaSqFt: listing.property.builtUpAreaSqFt ? Number(listing.property.builtUpAreaSqFt) : null,
          carpetAreaSqFt: listing.property.carpetAreaSqFt ? Number(listing.property.carpetAreaSqFt) : null,
          plotAreaSqFt: listing.property.plotAreaSqFt ? Number(listing.property.plotAreaSqFt) : null,
        },
      },
      similarProperties: similarRaw.map((row) => mapListingToSummary(row, { includeCoordinates: false })),
    };
  }

  async requestMediaUploadUrl(
    user: AuthenticatedRequestUser,
    listingId: string,
    body: { fileName: string; contentType: string; sizeBytes: number; isPrivate?: boolean },
  ) {
    await this.assertCanMutateListing(user, listingId);
    const allowedMime = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'video/mp4'];
    if (!allowedMime.includes(body.contentType)) {
      throw new BadRequestException({ code: 'INVALID_FILE_TYPE', message: 'Unsupported file content type' });
    }
    if (body.sizeBytes > 25 * 1024 * 1024) {
      throw new BadRequestException({ code: 'FILE_TOO_LARGE', message: 'File exceeds 25 MB limit' });
    }
    const cleanName = body.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const objectKey = `listings/${listingId}/${Date.now()}-${cleanName}`;
    return this.integrations.createPresignedUpload({
      objectKey,
      contentType: body.contentType,
      visibility: body.isPrivate ? 'private' : 'public',
    });
  }

  async getFeaturedListings() {
    const rows = await this.prisma.propertyListing.findMany({
      where: { listingStatus: ListingStatus.PUBLISHED, deletedAt: null, isFeatured: true },
      include: {
        property: { include: { city: true, locality: true, state: true } },
        media: { orderBy: { sortOrder: 'asc' } },
        createdBy: { select: { id: true, fullName: true, slug: true, profile: { select: { verificationStatus: true } } } },
        organisation: { select: { id: true, name: true, slug: true, verificationStatus: true } },
      },
      take: 8,
      orderBy: [{ isSponsored: 'desc' }, { publishedAt: 'desc' }],
    });
    return rows.map((row) => mapListingToSummary(row, { includeCoordinates: false }));
  }

  async resolveOptionalUserId(authHeader?: string): Promise<string | undefined> {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return undefined;
    try {
      const token = authHeader.slice(7);
      const payload = await this.jwtService.verifyAsync<{ sub?: string }>(token, {
        secret: getJwtAccessSecret(),
      });
      return payload.sub;
    } catch {
      return undefined;
    }
  }

  async getSignedPrivateDocumentUrl(user: AuthenticatedRequestUser, listingId: string, docId: string) {
    await this.assertCanMutateListing(user, listingId);
    const doc = await this.prisma.propertyDocument.findFirst({
      where: { id: docId, propertyListingId: listingId },
    });
    if (!doc) throw new NotFoundException('Property document not found');
    const safeKey = this.assertSafeListingObjectKey(listingId, doc.objectKey);
    const signed = this.integrations.createPresignedDownload({
      objectKey: safeKey,
      visibility: doc.isPrivate ? 'private' : 'public',
    });
    if (!signed.configured) {
      throw new ServiceUnavailableException({ code: 'STORAGE_UNCONFIGURED', message: signed.message });
    }
    return signed;
  }

  private assertSafeListingObjectKey(listingId: string, objectKey: string): string {
    const clean = (objectKey || '').replace(/\\/g, '/').replace(/^\/+/, '').trim();
    if (!clean || clean.includes('..')) {
      throw new BadRequestException({
        code: 'INVALID_OBJECT_KEY',
        message: 'Invalid document objectKey',
      });
    }
    if (!clean.startsWith(`listings/${listingId}/`)) {
      throw new ForbiddenException({
        code: 'INVALID_DOCUMENT_SCOPE',
        message: `Object key must belong strictly to listings/${listingId}/`,
      });
    }
    return clean;
  }

  async attachDocument(
    user: AuthenticatedRequestUser,
    listingId: string,
    body: { objectKey: string; title: string; docType: string; isPrivate?: boolean; mimeType?: string; sizeBytes?: number },
  ) {
    await this.assertCanMutateListing(user, listingId);
    const safeKey = this.assertSafeListingObjectKey(listingId, body.objectKey);
    return this.prisma.propertyDocument.create({
      data: {
        propertyListingId: listingId,
        objectKey: safeKey,
        title: body.title,
        docType: body.docType,
        isPrivate: body.isPrivate ?? true,
        mimeType: body.mimeType,
        sizeBytes: body.sizeBytes,
      },
    });
  }

  async attachMedia(
    user: AuthenticatedRequestUser,
    listingId: string,
    body: { objectKey: string; url: string; mediaType?: string; isCover?: boolean; altText?: string },
  ) {
    await this.assertCanMutateListing(user, listingId);
    const safeUrl = body.url.trim();
    if (!/^https?:\/\//i.test(safeUrl) && !safeUrl.startsWith('/')) {
      throw new BadRequestException({ code: 'INVALID_MEDIA_URL', message: 'Media URL must use http(s) or relative path' });
    }
    const safeKey = this.assertSafeListingObjectKey(listingId, body.objectKey);
    if (body.isCover) {
      await this.prisma.propertyMedia.updateMany({ where: { propertyListingId: listingId }, data: { isCover: false } });
    }
    const count = await this.prisma.propertyMedia.count({ where: { propertyListingId: listingId } });
    return this.prisma.propertyMedia.create({
      data: {
        propertyListingId: listingId,
        objectKey: safeKey,
        url: safeUrl,
        thumbnailUrl: safeUrl,
        mediaType: body.mediaType || 'IMAGE',
        isCover: body.isCover ?? count === 0,
        altText: body.altText,
        sortOrder: count,
      },
    });
  }

  async archiveListing(user: AuthenticatedRequestUser, id: string) {
    await this.assertCanMutateListing(user, id);
    return this.prisma.propertyListing.update({
      where: { id },
      data: { listingStatus: ListingStatus.ARCHIVED, deletedAt: new Date() },
    });
  }
}

@ApiTags('Properties')
@Controller('properties')
export class PropertiesController {
  constructor(private readonly properties: PropertiesService) { }

  @Public()
  @Get('featured')
  getFeatured() {
    return this.properties.getFeaturedListings();
  }

  @ApiBearerAuth()
  @Get('my-inventory')
  listMine(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Query('scope') scope: 'mine' | 'org' = 'mine',
  ) {
    return this.properties.listMyInventory(user, scope);
  }

  @ApiBearerAuth()
  @Get('item/:id')
  getOwnById(@CurrentUser() user: AuthenticatedRequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.properties.getOwnListingById(user, id);
  }

  @Public()
  @Get(':slug')
  async getBySlug(@Param('slug') slug: string, @Headers('authorization') authHeader?: string) {
    const viewerUserId = await this.properties.resolveOptionalUserId(authHeader);
    return this.properties.getPublicBySlug(slug, viewerUserId);
  }

  @ApiBearerAuth()
  @Get(':id/documents/:docId/download')
  downloadPrivateDocument(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('docId', ParseUUIDPipe) docId: string,
  ) {
    return this.properties.getSignedPrivateDocumentUrl(user, id, docId);
  }

  @ApiBearerAuth()
  @Post()
  create(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(createPropertySchema)) dto: CreatePropertyInput,
  ) {
    return this.properties.createListing(user, dto);
  }

  @ApiBearerAuth()
  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updatePropertySchema)) dto: UpdatePropertyInput,
  ) {
    return this.properties.updateListing(user, id, dto);
  }

  @ApiBearerAuth()
  @Post(':id/submit')
  submitForModeration(@CurrentUser() user: AuthenticatedRequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.properties.transitionStatus(user, id, ListingStatus.SUBMITTED, 'Submitted for moderation review');
  }

  @ApiBearerAuth()
  @Post(':id/pause')
  pause(@CurrentUser() user: AuthenticatedRequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.properties.transitionStatus(user, id, ListingStatus.PAUSED, 'Paused by owner/agent');
  }

  @ApiBearerAuth()
  @Post(':id/renew')
  renew(@CurrentUser() user: AuthenticatedRequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.properties.renewListing(user, id);
  }

  @ApiBearerAuth()
  @Post(':id/media/presign')
  presignMedia(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(presignMediaSchema)) body: ReturnType<typeof presignMediaSchema.parse>,
  ) {
    return this.properties.requestMediaUploadUrl(user, id, body);
  }

  @ApiBearerAuth()
  @Post(':id/media')
  attachMedia(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(attachMediaSchema)) body: ReturnType<typeof attachMediaSchema.parse>,
  ) {
    return this.properties.attachMedia(user, id, body);
  }

  @ApiBearerAuth()
  @Post(':id/documents')
  attachDocument(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(attachDocumentSchema)) body: ReturnType<typeof attachDocumentSchema.parse>,
  ) {
    return this.properties.attachDocument(user, id, body);
  }

  @ApiBearerAuth()
  @Delete(':id')
  archive(@CurrentUser() user: AuthenticatedRequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.properties.archiveListing(user, id);
  }
}

@Module({
  imports: [IntegrationsModule, JwtModule.register({})],
  controllers: [PropertiesController],
  providers: [PropertiesService],
  exports: [PropertiesService],
})
export class PropertiesModule { }
