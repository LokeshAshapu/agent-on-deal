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
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CoreCollaborationStatus } from '@prisma/client';
import { sendCoreMessageSchema } from '@aod/validation';
import { AuthenticatedRequestUser, CurrentUser } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AgentsModule, AgentsService } from '../agents/agents.module';
import { NotificationsService } from '../notifications/notifications.module';
import { RealtimeGateway } from '../realtime/realtime.module';

@Injectable()
export class MessagingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly agents: AgentsService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  private async assertConversationParticipant(userId: string, conversationId: string) {
    const conv = await this.prisma.coreConversation.findUnique({
      where: { id: conversationId },
      include: {
        collaboration: { select: { id: true, status: true, currentDisclosureStage: true } },
        participantOne: { select: { id: true, fullName: true, slug: true } },
        participantTwo: { select: { id: true, fullName: true, slug: true } },
      },
    });
    if (!conv) {
      throw new NotFoundException('Conversation not found');
    }
    if (conv.participantOneUserId !== userId && conv.participantTwoUserId !== userId) {
      throw new ForbiddenException('You are not a participant in this collaboration conversation');
    }
    return conv;
  }

  async listConversations(userId: string) {
    await this.agents.ensureAgentProfile(userId);
    const items = await this.prisma.coreConversation.findMany({
      where: {
        OR: [{ participantOneUserId: userId }, { participantTwoUserId: userId }],
      },
      orderBy: [{ lastMessageAt: 'desc' }, { createdAt: 'desc' }],
      include: {
        collaboration: {
          select: {
            id: true,
            status: true,
            currentDisclosureStage: true,
            match: {
              select: {
                inventory: { select: { id: true, title: true, approxAreaLabel: true } },
                requirement: { select: { id: true, title: true } },
              },
            },
          },
        },
        participantOne: { select: { id: true, fullName: true, slug: true } },
        participantTwo: { select: { id: true, fullName: true, slug: true } },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        _count: {
          select: {
            messages: {
              where: { senderUserId: { not: userId }, isRead: false },
            },
          },
        },
      },
    });

    return items.map((c) => ({
      id: c.id,
      collaborationId: c.collaborationId ?? null,
      connectionId: c.connectionId ?? null,
      collaborationStatus: c.collaboration?.status ?? 'ACTIVE',
      disclosureStage: c.collaboration?.currentDisclosureStage ?? 'STAGE_2_MATCHED',
      counterpart:
        c.participantOneUserId === userId ? c.participantTwo : c.participantOne,
      context: c.collaboration?.match ?? {
        inventory: {
          id: c.id,
          title: 'Direct Agent Connection',
          approxAreaLabel: 'Partner Network',
        },
        requirement: {
          id: c.id,
          title: 'General B2B Discussion',
        },
      },
      lastMessage: c.messages[0] ?? null,
      unreadCount: c._count.messages,
      lastMessageAt: c.lastMessageAt,
    }));
  }

  async getMessages(userId: string, conversationId: string) {
    const conv = await this.assertConversationParticipant(userId, conversationId);
    await this.prisma.coreMessage.updateMany({
      where: { conversationId, senderUserId: { not: userId }, isRead: false },
      data: { isRead: true },
    });
    const messages = await this.prisma.coreMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' },
      include: {
        sender: { select: { id: true, fullName: true, slug: true } },
      },
    });
    return { conversation: conv, messages };
  }

  async sendMessage(
    userId: string,
    conversationId: string,
    dto: ReturnType<typeof sendCoreMessageSchema.parse>,
  ) {
    await this.agents.assertApprovedActiveAgent(userId);
    const conv = await this.assertConversationParticipant(userId, conversationId);
    if (conv.collaboration && conv.collaboration.status !== CoreCollaborationStatus.ACTIVE) {
      throw new BadRequestException({
        code: 'COLLABORATION_NOT_ACTIVE',
        message: 'Cannot post messages in a paused or closed collaboration',
      });
    }

    const message = await this.prisma.$transaction(async (tx) => {
      const created = await tx.coreMessage.create({
        data: {
          conversationId,
          senderUserId: userId,
          body: dto.body,
        },
        include: {
          sender: { select: { id: true, fullName: true, slug: true } },
        },
      });
      await tx.coreConversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: new Date() },
      });
      return created;
    });

    const recipientUserId =
      conv.participantOneUserId === userId
        ? conv.participantTwoUserId
        : conv.participantOneUserId;
    await this.notifications.notifyUser({
      userId: recipientUserId,
      title: 'New Agent Collaboration Message',
      body: dto.body.slice(0, 120),
      category: 'CORE_MESSAGE',
      actionUrl: `/messages?conversationId=${conversationId}`,
    });

    try {
      const eventPayload = {
        id: message.id,
        conversationId: message.conversationId,
        collaborationId: conv.collaboration?.id ?? conv.connectionId ?? conv.id,
        senderUserId: message.senderUserId,
        sender: message.sender,
        body: message.body,
        createdAt: message.createdAt,
      };
      this.realtime.emitToConversation(conversationId, 'core:message:created', eventPayload);
      this.realtime.emitToUser(recipientUserId, 'core:message:created', eventPayload);
    } catch {
      // Realtime delivery is best-effort over persisted database message.
    }

    return message;
  }

  async startDirectConversation(userId: string, recipientUserId: string) {
    if (userId === recipientUserId) {
      throw new BadRequestException({
        code: 'SELF_CONVERSATION_NOT_ALLOWED',
        message: 'Cannot start a direct conversation with yourself.',
      });
    }
    await this.agents.ensureAgentProfile(userId);
    await this.agents.ensureAgentProfile(recipientUserId);

    const existing = await this.prisma.coreConversation.findFirst({
      where: {
        collaborationId: null,
        OR: [
          { participantOneUserId: userId, participantTwoUserId: recipientUserId },
          { participantOneUserId: recipientUserId, participantTwoUserId: userId },
        ],
      },
      select: { id: true },
    });
    if (existing) {
      return { conversationId: existing.id };
    }
    const created = await this.prisma.coreConversation.create({
      data: {
        participantOneUserId: userId,
        participantTwoUserId: recipientUserId,
      },
      select: { id: true },
    });
    return { conversationId: created.id };
  }
}

@ApiTags('core-messaging')
@ApiBearerAuth()
@Controller('core/messaging')
export class MessagingController {
  constructor(private readonly messaging: MessagingService) {}

  @Get('conversations')
  listConversations(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.messaging.listConversations(user.userId);
  }

  @Get('conversations/:id/messages')
  getMessages(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.messaging.getMessages(user.userId, id);
  }

  @Post('direct/:recipientUserId')
  startDirectConversation(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('recipientUserId', ParseUUIDPipe) recipientUserId: string,
  ) {
    return this.messaging.startDirectConversation(user.userId, recipientUserId);
  }

  @Post('conversations/:id/messages')
  sendMessage(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(sendCoreMessageSchema))
    dto: ReturnType<typeof sendCoreMessageSchema.parse>,
  ) {
    return this.messaging.sendMessage(user.userId, id, dto);
  }
}

@Module({
  imports: [AgentsModule],
  controllers: [MessagingController],
  providers: [MessagingService],
  exports: [MessagingService],
})
export class MessagingModule {}
