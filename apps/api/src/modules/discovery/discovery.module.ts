import { Body, Controller, Delete, Get, Injectable, Module, Param, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthenticatedRequestUser, CurrentUser } from '../../common/decorators/auth.decorators';
import { mapListingToSummary } from '../properties/properties.module';

@Injectable()
export class DiscoveryService {
  constructor(private readonly prisma: PrismaService) {}

  async listFavourites(userId: string) {
    const favs = await this.prisma.favourite.findMany({
      where: { userId },
      include: {
        listing: {
          include: {
            property: { include: { city: true, locality: true, state: true } },
            media: { orderBy: { sortOrder: 'asc' } },
            createdBy: { select: { id: true, fullName: true, slug: true, profile: { select: { verificationStatus: true } } } },
            organisation: { select: { id: true, name: true, slug: true, verificationStatus: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return favs.map((f) => mapListingToSummary(f.listing));
  }

  async toggleFavourite(userId: string, propertyListingId: string) {
    const existing = await this.prisma.favourite.findUnique({
      where: { userId_propertyListingId: { userId, propertyListingId } },
    });
    if (existing) {
      await this.prisma.$transaction([
        this.prisma.favourite.delete({ where: { id: existing.id } }),
        this.prisma.propertyListing.update({
          where: { id: propertyListingId },
          data: { favouriteCount: { decrement: 1 } },
        }),
      ]);
      return { favourited: false };
    }

    await this.prisma.$transaction([
      this.prisma.favourite.create({ data: { userId, propertyListingId } }),
      this.prisma.propertyListing.update({
        where: { id: propertyListingId },
        data: { favouriteCount: { increment: 1 } },
      }),
    ]);
    return { favourited: true };
  }

  listSavedSearches(userId: string) {
    return this.prisma.savedSearch.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } });
  }

  createSavedSearch(
    userId: string,
    body: { name: string; filters: Record<string, unknown>; alertsEnabled?: boolean; alertFrequency?: string },
  ) {
    return this.prisma.savedSearch.create({
      data: {
        userId,
        name: body.name,
        filtersJson: body.filters as Prisma.InputJsonValue,
        alertsEnabled: body.alertsEnabled ?? true,
        alertFrequency: body.alertFrequency ?? 'DAILY',
      },
    });
  }

  deleteSavedSearch(userId: string, id: string) {
    return this.prisma.savedSearch.deleteMany({ where: { id, userId } });
  }

  async getRecentlyViewed(userId: string) {
    const rows = await this.prisma.recentlyViewed.findMany({
      where: { userId },
      orderBy: { viewedAt: 'desc' },
      take: 12,
      include: {
        listing: {
          include: {
            property: { include: { city: true, locality: true, state: true } },
            media: { orderBy: { sortOrder: 'asc' } },
          },
        },
      },
    });
    return rows.map((r) => mapListingToSummary(r.listing));
  }

  async saveComparison(userId: string, listingIds: string[], title?: string) {
    const uniqueIds = Array.from(new Set(listingIds)).slice(0, 4);
    const existing = await this.prisma.comparison.findFirst({ where: { userId } });
    if (existing) {
      return this.prisma.comparison.update({
        where: { id: existing.id },
        data: { listingIds: uniqueIds, ...(title ? { title } : {}) },
      });
    }
    return this.prisma.comparison.create({
      data: { userId, listingIds: uniqueIds, title: title || 'Property Comparison' },
    });
  }

  async getComparisonDetails(userId: string) {
    const comp = await this.prisma.comparison.findFirst({ where: { userId } });
    if (!comp || comp.listingIds.length === 0) return { title: 'Property Comparison', items: [] };
    const rows = await this.prisma.propertyListing.findMany({
      where: { id: { in: comp.listingIds } },
      include: {
        property: {
          include: { city: true, locality: true, state: true, amenities: { include: { amenity: true } } },
        },
        media: { orderBy: { sortOrder: 'asc' } },
      },
    });
    return { title: comp.title, items: rows };
  }
}

@ApiTags('Customer Discovery')
@ApiBearerAuth()
@Controller('favourites')
export class DiscoveryController {
  constructor(private readonly discovery: DiscoveryService) {}

  @Get()
  listFavourites(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.discovery.listFavourites(user.userId);
  }

  @Post(':listingId/toggle')
  toggle(@CurrentUser() user: AuthenticatedRequestUser, @Param('listingId') listingId: string) {
    return this.discovery.toggleFavourite(user.userId, listingId);
  }

  @Get('saved-searches')
  listSavedSearches(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.discovery.listSavedSearches(user.userId);
  }

  @Post('saved-searches')
  createSavedSearch(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body() body: { name: string; filters: Record<string, unknown>; alertsEnabled?: boolean; alertFrequency?: string },
  ) {
    return this.discovery.createSavedSearch(user.userId, body);
  }

  @Delete('saved-searches/:id')
  deleteSavedSearch(@CurrentUser() user: AuthenticatedRequestUser, @Param('id') id: string) {
    return this.discovery.deleteSavedSearch(user.userId, id);
  }

  @Get('recently-viewed')
  getRecentlyViewed(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.discovery.getRecentlyViewed(user.userId);
  }

  @Get('comparisons')
  getComparison(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.discovery.getComparisonDetails(user.userId);
  }

  @Put('comparisons')
  saveComparison(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body() body: { listingIds: string[]; title?: string },
  ) {
    return this.discovery.saveComparison(user.userId, body.listingIds, body.title);
  }
}

@Module({
  controllers: [DiscoveryController],
  providers: [DiscoveryService],
  exports: [DiscoveryService],
})
export class DiscoveryModule {}
