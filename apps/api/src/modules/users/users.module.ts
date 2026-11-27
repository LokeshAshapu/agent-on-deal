import { Body, Controller, Get, Injectable, Module, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  updateNotificationPrefsSchema,
  updateProfileSchema,
  type UpdateProfileInput,
} from '@aod/validation';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthenticatedRequestUser, CurrentUser } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async getMyDashboard(userId: string) {
    const [
      user,
      favouritesCount,
      savedSearchesCount,
      enquiriesCount,
      visitsCount,
      unreadNotificationsCount,
      ownedListingsCount,
    ] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          phone: true,
          fullName: true,
          slug: true,
          status: true,
          emailVerified: true,
          phoneVerified: true,
          twoFactorEnabled: true,
          lastLoginAt: true,
          createdAt: true,
          profile: { include: { city: true } },
          notificationPreference: true,
        },
      }),
      this.prisma.favourite.count({ where: { userId } }),
      this.prisma.savedSearch.count({ where: { userId } }),
      this.prisma.enquiry.count({ where: { submitterUserId: userId } }),
      this.prisma.siteVisit.count({ where: { requesterUserId: userId } }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
      this.prisma.propertyListing.count({ where: { createdByUserId: userId, deletedAt: null } }),
    ]);

    return {
      user,
      metrics: {
        favouritesCount,
        savedSearchesCount,
        enquiriesCount,
        visitsCount,
        unreadNotificationsCount,
        ownedListingsCount,
      },
    };
  }

  async updateProfile(userId: string, dto: UpdateProfileInput) {
    return this.prisma.$transaction(async (tx) => {
      if (dto.fullName || dto.phone !== undefined) {
        await tx.user.update({
          where: { id: userId },
          data: {
            ...(dto.fullName ? { fullName: dto.fullName } : {}),
            ...(dto.phone !== undefined ? { phone: dto.phone || null } : {}),
          },
        });
      }
      await tx.userProfile.upsert({
        where: { userId },
        update: {
          ...(dto.bio !== undefined ? { bio: dto.bio } : {}),
          ...(dto.cityId !== undefined ? { cityId: dto.cityId } : {}),
          ...(dto.preferredCurrency ? { preferredCurrency: dto.preferredCurrency } : {}),
          ...(dto.preferredContactChannel ? { preferredContactChannel: dto.preferredContactChannel } : {}),
          ...(dto.languages ? { languages: dto.languages } : {}),
          ...(dto.specialisations ? { specialisations: dto.specialisations } : {}),
        },
        create: {
          userId,
          bio: dto.bio ?? null,
          cityId: dto.cityId ?? null,
          preferredCurrency: dto.preferredCurrency ?? 'INR',
          preferredContactChannel: dto.preferredContactChannel ?? 'IN_APP',
          languages: dto.languages ?? [],
          specialisations: dto.specialisations ?? [],
        },
      });
      return tx.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          phone: true,
          fullName: true,
          slug: true,
          status: true,
          emailVerified: true,
          phoneVerified: true,
          twoFactorEnabled: true,
          lastLoginAt: true,
          createdAt: true,
          profile: true,
        },
      });
    });
  }

  async updateNotificationPreferences(
    userId: string,
    body: {
      inAppEnabled?: boolean;
      emailEnabled?: boolean;
      smsEnabled?: boolean;
      whatsappEnabled?: boolean;
      marketingOptIn?: boolean;
    },
  ) {
    return this.prisma.notificationPreference.upsert({
      where: { userId },
      update: body,
      create: { userId, ...body },
    });
  }
}

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me/dashboard')
  getMyDashboard(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.users.getMyDashboard(user.userId);
  }

  @Patch('me/profile')
  updateProfile(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(updateProfileSchema)) dto: UpdateProfileInput,
  ) {
    return this.users.updateProfile(user.userId, dto);
  }

  @Patch('me/preferences')
  updatePreferences(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(updateNotificationPrefsSchema))
    body: ReturnType<typeof updateNotificationPrefsSchema.parse>,
  ) {
    return this.users.updateNotificationPreferences(user.userId, body);
  }
}

@Module({
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
