import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ListingStatus, Prisma, VerificationStatus } from '@prisma/client';
import { propertySearchQuerySchema, type PropertySearchQueryInput } from '@aod/validation';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Public } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { mapListingToSummary } from '../properties/properties.module';

export interface SearchEngineAdapter {
  searchProperties(query: PropertySearchQueryInput): Promise<{
    items: ReturnType<typeof mapListingToSummary>[];
    meta: { page: number; limit: number; total: number; totalPages: number; engine: string };
  }>;
}

@Injectable()
export class PostgresPostgisSearchAdapter implements SearchEngineAdapter {
  constructor(private readonly prisma: PrismaService) {}

  async searchProperties(query: PropertySearchQueryInput) {
    const propertyWhere: Prisma.PropertyWhereInput = {
      ...(query.countryCode ? { countryCode: query.countryCode } : {}),
      ...(query.stateId ? { stateId: query.stateId } : {}),
      ...(query.cityId ? { cityId: query.cityId } : {}),
      ...(query.localityId ? { localityId: query.localityId } : {}),
      ...(query.neighbourhoodId ? { neighbourhoodId: query.neighbourhoodId } : {}),
      ...(query.projectId ? { projectId: query.projectId } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.propertyType ? { propertyType: query.propertyType } : {}),
      ...(query.bedrooms !== undefined ? { bedrooms: { gte: query.bedrooms } } : {}),
      ...(query.bathrooms !== undefined ? { bathrooms: { gte: query.bathrooms } } : {}),
      ...(query.furnishing ? { furnishing: query.furnishing } : {}),
      ...(query.facing ? { facing: query.facing } : {}),
      ...(query.maxAgeYears !== undefined ? { propertyAgeYears: { lte: query.maxAgeYears } } : {}),
      ...(query.hasRera ? { reraNumber: { not: null } } : {}),
      ...(query.minArea !== undefined || query.maxArea !== undefined
        ? {
            builtUpAreaSqFt: {
              ...(query.minArea !== undefined ? { gte: query.minArea } : {}),
              ...(query.maxArea !== undefined ? { lte: query.maxArea } : {}),
            },
          }
        : {}),
    };

    if (query.amenityCodes) {
      const codes = query.amenityCodes
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
      if (codes.length > 0) {
        propertyWhere.amenities = { some: { amenity: { code: { in: codes } } } };
      }
    }

    // Spatial PostGIS query pre-filter with coarse public granularity floor (blocks exact-coordinate trilateration)
    let spatialPropertyIds: string[] | undefined;
    if (query.bounds) {
      const [rawSouth, rawWest, rawNorth, rawEast] = query.bounds.split(',').map(Number);
      if (
        [rawSouth, rawWest, rawNorth, rawEast].every((n) => Number.isFinite(n)) &&
        rawSouth! < rawNorth! &&
        rawWest! < rawEast!
      ) {
        const minSpanDeg = 0.02; // ~2.2 km floor
        const centerLat = (rawSouth! + rawNorth!) / 2;
        const centerLng = (rawWest! + rawEast!) / 2;
        const halfLatSpan = Math.max((rawNorth! - rawSouth!) / 2, minSpanDeg / 2);
        const halfLngSpan = Math.max((rawEast! - rawWest!) / 2, minSpanDeg / 2);
        const south = Math.max(-90, centerLat - halfLatSpan);
        const north = Math.min(90, centerLat + halfLatSpan);
        const west = Math.max(-180, centerLng - halfLngSpan);
        const east = Math.min(180, centerLng + halfLngSpan);
        const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM properties
          WHERE "deletedAt" IS NULL
            AND (
              ("geoPoint" IS NOT NULL AND ST_Within("geoPoint", ST_MakeEnvelope(${west}, ${south}, ${east}, ${north}, 4326)))
              OR (latitude BETWEEN ${south} AND ${north} AND longitude BETWEEN ${west} AND ${east})
            )
        `;
        spatialPropertyIds = rows.map((r) => r.id);
      }
    } else if (query.lat !== undefined && query.lng !== undefined && query.radiusKm) {
      const clampedRadiusKm = Math.max(2, Math.min(250, query.radiusKm));
      const radiusMeters = clampedRadiusKm * 1000;
      const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM properties
        WHERE "deletedAt" IS NULL
          AND "geoPoint" IS NOT NULL
          AND ST_DWithin("geoPoint"::geography, ST_SetSRID(ST_MakePoint(${query.lng}, ${query.lat}), 4326)::geography, ${radiusMeters})
      `;
      spatialPropertyIds = rows.map((r) => r.id);
    }

    if (spatialPropertyIds) {
      propertyWhere.id = { in: spatialPropertyIds };
    }

    const where: Prisma.PropertyListingWhereInput = {
      listingStatus: ListingStatus.PUBLISHED,
      deletedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      ...(query.purpose ? { purpose: query.purpose } : {}),
      ...(query.constructionStatus ? { constructionStatus: query.constructionStatus } : {}),
      ...(query.postedByType ? { postedByType: query.postedByType } : {}),
      ...(query.verifiedOnly ? { verificationStatus: VerificationStatus.VERIFIED } : {}),
      ...(query.featuredOnly ? { isFeatured: true } : {}),
      ...(query.minPrice !== undefined || query.maxPrice !== undefined
        ? {
            price: {
              ...(query.minPrice !== undefined ? { gte: query.minPrice } : {}),
              ...(query.maxPrice !== undefined ? { lte: query.maxPrice } : {}),
            },
          }
        : {}),
      ...(query.postedWithinDays
        ? { publishedAt: { gte: new Date(Date.now() - query.postedWithinDays * 86400000) } }
        : {}),
      property: propertyWhere,
      ...(query.q
        ? {
            AND: [
              {
                OR: [
                  { title: { contains: query.q, mode: 'insensitive' } },
                  { description: { contains: query.q, mode: 'insensitive' } },
                  { referenceCode: { contains: query.q, mode: 'insensitive' } },
                  { property: { locality: { name: { contains: query.q, mode: 'insensitive' } } } },
                  { property: { city: { name: { contains: query.q, mode: 'insensitive' } } } },
                ],
              },
            ],
          }
        : {}),
    };

    const orderBy: Prisma.PropertyListingOrderByWithRelationInput[] =
      query.sortBy === 'price_asc'
        ? [{ price: 'asc' }]
        : query.sortBy === 'price_desc'
          ? [{ price: 'desc' }]
          : query.sortBy === 'newest'
            ? [{ publishedAt: 'desc' }]
            : query.sortBy === 'popularity'
              ? [{ viewCount: 'desc' }, { favouriteCount: 'desc' }]
              : [{ isFeatured: 'desc' }, { verificationStatus: 'desc' }, { publishedAt: 'desc' }];

    const skip = (query.page - 1) * query.limit;
    const [total, rows] = await Promise.all([
      this.prisma.propertyListing.count({ where }),
      this.prisma.propertyListing.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
        include: {
          property: { include: { city: true, locality: true, state: true } },
          media: { orderBy: { sortOrder: 'asc' } },
          createdBy: { select: { id: true, fullName: true, slug: true, profile: { select: { verificationStatus: true } } } },
          organisation: { select: { id: true, name: true, slug: true, verificationStatus: true } },
        },
      }),
    ]);

    return {
      items: rows.map((r) => mapListingToSummary(r, { includeCoordinates: false })),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
        engine: 'postgres-postgis',
      },
    };
  }
}

@ApiTags('Search')
@Public()
@Controller('search')
export class SearchController {
  constructor(private readonly searchAdapter: PostgresPostgisSearchAdapter) {}

  @Get('properties')
  searchProperties(
    @Query(new ZodValidationPipe(propertySearchQuerySchema)) query: PropertySearchQueryInput,
  ) {
    return this.searchAdapter.searchProperties(query);
  }
}

@Module({
  controllers: [SearchController],
  providers: [PostgresPostgisSearchAdapter],
  exports: [PostgresPostgisSearchAdapter],
})
export class SearchModule {}
