import {
  Body,
  Controller,
  Get,
  Global,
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
import nodemailer from 'nodemailer';
import { SystemRole } from '@aod/types';
import { updateCoreNotificationPrefsSchema } from '@aod/validation';
import { AuthenticatedRequestUser, CurrentUser } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.module';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async notifyUser(input: {
    userId: string;
    title: string;
    body: string;
    category: string;
    actionUrl?: string | null;
  }) {
    const prefs = await this.prisma.notificationPreference.findUnique({
      where: { userId: input.userId },
      select: { inAppEnabled: true },
    });
    if (prefs && !prefs.inAppEnabled) {
      return null;
    }
    const created = await this.prisma.notification.create({
      data: {
        userId: input.userId,
        title: input.title,
        body: input.body,
        category: input.category,
        actionUrl: input.actionUrl ?? null,
      },
    });
    try {
      this.realtime.emitToUser(input.userId, 'notification:created', {
        id: created.id,
        title: created.title,
        body: created.body,
        category: created.category,
        actionUrl: created.actionUrl,
        createdAt: created.createdAt,
      });
    } catch {
      // Realtime delivery must never fail persistent DB notifications.
    }
    return created;
  }

  async sendMatchEmail(input: {
    userId: string;
    toEmail?: string | null;
    subject: string;
    text: string;
  }): Promise<{ sent: boolean }> {
    const prefs = await this.prisma.notificationPreference.findUnique({
      where: { userId: input.userId },
      select: { emailEnabled: true },
    });
    if (prefs && !prefs.emailEnabled) {
      return { sent: false };
    }
    const to = input.toEmail?.trim();
    const smtpHost = process.env.SMTP_HOST?.trim() || '';
    const isLocalSmtp =
      smtpHost === 'localhost' || smtpHost === '127.0.0.1' || smtpHost === 'mailpit';
    const hasCredentials = Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
    if (!to || !smtpHost || (!isLocalSmtp && !hasCredentials)) {
      return { sent: false };
    }
    try {
      const port = Number(process.env.SMTP_PORT || 587);
      const secure = process.env.SMTP_SECURE === 'true' || port === 465;
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port,
        secure,
        ...(hasCredentials
          ? {
              auth: {
                user: process.env.SMTP_USER,
                pass: process.env.SMTP_PASS,
              },
            }
          : {}),
      });
      await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER || 'no-reply@agentondeal.local',
        to,
        subject: input.subject,
        text: input.text,
      });
      return { sent: true };
    } catch {
      return { sent: false };
    }
  }

  async notifyPlatformAdmins(input: {
    title: string;
    body: string;
    category: string;
    actionUrl?: string | null;
  }) {
    const admins = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        status: 'ACTIVE',
        userRoles: {
          some: {
            role: {
              code: { in: [SystemRole.SUPER_ADMIN, SystemRole.MODERATION_STAFF] },
            },
          },
        },
      },
      select: { id: true },
      take: 15,
    });
    await Promise.all(
      admins.map((admin) =>
        this.notifyUser({
          userId: admin.id,
          title: input.title,
          body: input.body,
          category: input.category,
          actionUrl: input.actionUrl,
        }).catch(() => null),
      ),
    );
  }

  async listMyNotifications(userId: string, unreadOnly = false) {
    const [items, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: {
          userId,
          ...(unreadOnly ? { readAt: null } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.notification.count({
        where: { userId, readAt: null },
      }),
    ]);

    return { items, unreadCount };
  }

  async markRead(userId: string, notificationId: string) {
    const existing = await this.prisma.notification.findFirst({
      where: { id: notificationId, userId },
    });
    if (!existing) {
      throw new NotFoundException('Notification not found');
    }
    return this.prisma.notification.update({
      where: { id: notificationId },
      data: { readAt: existing.readAt ?? new Date() },
    });
  }

  async markAllRead(userId: string) {
    const result = await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { markedCount: result.count };
  }

  async getPreferences(userId: string) {
    return this.prisma.notificationPreference.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });
  }

  async updatePreferences(
    userId: string,
    dto: ReturnType<typeof updateCoreNotificationPrefsSchema.parse>,
  ) {
    return this.prisma.notificationPreference.upsert({
      where: { userId },
      update: {
        ...(dto.inAppEnabled !== undefined ? { inAppEnabled: dto.inAppEnabled } : {}),
        ...(dto.emailEnabled !== undefined ? { emailEnabled: dto.emailEnabled } : {}),
        ...(dto.smsEnabled !== undefined ? { smsEnabled: dto.smsEnabled } : {}),
        ...(dto.whatsappEnabled !== undefined ? { whatsappEnabled: dto.whatsappEnabled } : {}),
      },
      create: {
        userId,
        inAppEnabled: dto.inAppEnabled ?? true,
        emailEnabled: dto.emailEnabled ?? true,
        smsEnabled: dto.smsEnabled ?? false,
        whatsappEnabled: dto.whatsappEnabled ?? false,
      },
    });
  }
}

@ApiTags('core-notifications')
@ApiBearerAuth()
@Controller('core/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  listMine(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Query('unreadOnly') unreadOnly?: string,
  ) {
    return this.notifications.listMyNotifications(user.userId, unreadOnly === 'true');
  }

  @Patch(':id/read')
  markRead(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.notifications.markRead(user.userId, id);
  }

  @Post('read-all')
  markAllRead(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.notifications.markAllRead(user.userId);
  }

  @Get('preferences')
  getPreferences(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.notifications.getPreferences(user.userId);
  }

  @Patch('preferences')
  updatePreferences(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(updateCoreNotificationPrefsSchema))
    dto: ReturnType<typeof updateCoreNotificationPrefsSchema.parse>,
  ) {
    return this.notifications.updatePreferences(user.userId, dto);
  }
}

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
