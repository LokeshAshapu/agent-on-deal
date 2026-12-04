import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { getJwtAccessSecret } from '../../common/env/secrets';
import { PrismaService } from '../../common/prisma/prisma.service';

@WebSocketGateway({
  namespace: '/realtime',
  cors: {
    origin: (process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:3001,http://localhost:3002').split(','),
    credentials: true,
  },
})
@Injectable()
export class RealtimeGateway implements OnGatewayConnection {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(@ConnectedSocket() client: Socket) {
    try {
      const token =
        (client.handshake.auth?.token as string | undefined) ||
        client.handshake.headers.authorization?.replace(/^Bearer\s+/i, '');
      if (!token) {
        client.disconnect(true);
        return;
      }
      const payload = await this.jwtService.verifyAsync<{ sub: string; orgIds?: string[] }>(token, {
        secret: getJwtAccessSecret(),
      });
      client.data.userId = payload.sub;
      await client.join(`user:${payload.sub}`);
      if (Array.isArray(payload.orgIds)) {
        for (const orgId of payload.orgIds) {
          await client.join(`org:${orgId}`);
        }
      }
    } catch {
      this.logger.warn(`Rejected unauthenticated socket connection ${client.id}`);
      client.disconnect(true);
    }
  }

  @SubscribeMessage('join_conversation')
  async handleJoinConversation(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { conversationId: string },
  ) {
    const userId = client.data?.userId as string | undefined;
    if (!userId || !data?.conversationId) {
      return { joined: false, error: 'Unauthorized' };
    }
    const coreConv = await this.prisma.coreConversation.findUnique({
      where: { id: data.conversationId },
      select: { participantOneUserId: true, participantTwoUserId: true },
    });
    if (coreConv) {
      if (coreConv.participantOneUserId !== userId && coreConv.participantTwoUserId !== userId) {
        this.logger.warn(`Blocked unauthorized core conversation room join attempt by user ${userId}`);
        return { joined: false, error: 'Forbidden' };
      }
      await client.join(`conv:${data.conversationId}`);
      return { joined: true };
    }

    const conversation = await this.prisma.conversation.findUnique({
      where: { id: data.conversationId },
      select: { participantIds: true },
    });
    if (!conversation || !conversation.participantIds.includes(userId)) {
      this.logger.warn(`Blocked unauthorized conversation room join attempt by user ${userId}`);
      return { joined: false, error: 'Forbidden' };
    }
    await client.join(`conv:${data.conversationId}`);
    return { joined: true };
  }

  emitToUser(userId: string, event: string, payload: unknown) {
    this.server?.to(`user:${userId}`).emit(event, payload);
  }

  emitToOrganisation(organisationId: string, event: string, payload: unknown) {
    this.server?.to(`org:${organisationId}`).emit(event, payload);
  }

  emitToConversation(conversationId: string, event: string, payload: unknown) {
    this.server?.to(`conv:${conversationId}`).emit(event, payload);
  }
}

@Global()
@Module({
  imports: [JwtModule.register({})],
  providers: [RealtimeGateway],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
