import { Controller, Get, Injectable, Module, NotFoundException, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ListingStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Public } from '../../common/decorators/auth.decorators';

@Injectable()
export class LocationsService {
  constructor(private readonly prisma: PrismaService) {}

  async getHierarchy() {
    const [countries, amenities, propertyTypes, stampDutyRules] = await Promise.all([
      this.prisma.country.findMany({
        where: { isActive: true },
        include: {
          states: {
            orderBy: { name: 'asc' },
            include: {
              cities: {
                orderBy: { name: 'asc' },
                include: {
                  localities: { orderBy: { name: 'asc' } },
                },
              },
            },
          },
        },
      }),
      this.prisma.amenity.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.propertyType.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.jurisdictionStampDutyRule.findMany({ include: { state: true } }),
    ]);

    return { countries, amenities, propertyTypes, stampDutyRules };
  }

  async autocomplete(q: string) {
    const term = q.trim();
    if (!term) {
      return this.getPopularLocalities();
    }

    const [cities, localities, projects, aliases] = await Promise.all([
      this.prisma.city.findMany({
        where: { name: { contains: term, mode: 'insensitive' } },
        take: 6,
        include: { state: true },
      }),
      this.prisma.locality.findMany({
        where: { name: { contains: term, mode: 'insensitive' } },
        take: 10,
        include: { city: true },
      }),
      this.prisma.project.findMany({
        where: { name: { contains: term, mode: 'insensitive' }, status: ListingStatus.PUBLISHED },
        take: 5,
        include: { city: true, locality: true },
      }),
      this.prisma.locationAlias.findMany({
        where: { alias: { contains: term, mode: 'insensitive' } },
        take: 5,
        include: { locality: { include: { city: true } } },
      }),
    ]);

    return {
      suggestions: [
        ...cities.map((c) => ({ type: 'CITY', id: c.id, label: c.name, sublabel: c.state.name, slug: c.slug })),
        ...localities.map((l) => ({
          type: 'LOCALITY',
          id: l.id,
          cityId: l.cityId,
          label: l.name,
          sublabel: l.city.name,
          slug: l.slug,
        })),
        ...aliases.map((a) => ({
          type: 'LOCALITY',
          id: a.locality.id,
          cityId: a.locality.cityId,
          label: `${a.alias} (${a.locality.name})`,
          sublabel: a.locality.city.name,
          slug: a.locality.slug,
        })),
        ...projects.map((p) => ({
          type: 'PROJECT',
          id: p.id,
          label: p.name,
          sublabel: `${p.locality.name}, ${p.city.name}`,
          slug: p.slug,
        })),
      ],
    };
  }

  async getPopularLocalities() {
    const [cities, localities] = await Promise.all([
      this.prisma.city.findMany({ where: { isPopular: true }, include: { state: true }, take: 8 }),
      this.prisma.locality.findMany({
        where: { isPopular: true },
        include: {
          city: true,
          _count: { select: { properties: true, projects: true } },
        },
        take: 12,
      }),
    ]);
    return { cities, localities };
  }

  async getLocationGuideBySlug(slug: string) {
    const locality = await this.prisma.locality.findUnique({
      where: { slug },
      include: {
        city: { include: { state: true } },
        neighbourhoods: true,
        projects: {
          where: { status: ListingStatus.PUBLISHED },
          take: 6,
          include: {
            developer: {
              include: {
                organisation: { select: { id: true, name: true, slug: true, verificationStatus: true } },
              },
            },
          },
        },
      },
    });
    if (locality) {
      const listingsCount = await this.prisma.propertyListing.count({
        where: { listingStatus: ListingStatus.PUBLISHED, deletedAt: null, property: { localityId: locality.id } },
      });
      return { kind: 'LOCALITY', locality, listingsCount };
    }

    const city = await this.prisma.city.findUnique({
      where: { slug },
      include: { state: true, localities: true },
    });
    if (!city) throw new NotFoundException('Location guide not found');
    return { kind: 'CITY', city };
  }
}

@ApiTags('Locations')
@Public()
@Controller('locations')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  @Get('hierarchy')
  getHierarchy() {
    return this.locations.getHierarchy();
  }

  @Get('autocomplete')
  autocomplete(@Query('q') q = '') {
    return this.locations.autocomplete(q);
  }

  @Get('popular')
  getPopular() {
    return this.locations.getPopularLocalities();
  }

  @Get('guides/:slug')
  getGuide(@Param('slug') slug: string) {
    return this.locations.getLocationGuideBySlug(slug);
  }
}

@Module({
  controllers: [LocationsController],
  providers: [LocationsService],
  exports: [LocationsService],
})
export class LocationsModule {}
