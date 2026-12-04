import * as path from 'node:path';
import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './common/prisma/prisma.module';
import { RedisModule } from './common/redis/redis.module';
import { AuditModule } from './common/audit/audit.module';
import { JwtAuthGuard, RbacAndOrgGuard } from './common/guards/auth.guards';
import { ApiExceptionFilter, ResponseEnvelopeInterceptor } from './common/http/envelope';
import { IntegrationsModule } from './modules/integrations/integrations.module';
import { AgentOnboardingModule } from './modules/agent-onboarding/agent-onboarding.module';
import { B2bIntakeModule } from './modules/b2b-intake/b2b-intake.module';
import { DealsModule } from './modules/deals/deals.module';
import { MatchingModule } from './modules/matching/matching.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { OrganisationsModule } from './modules/organisations/organisations.module';
import { LocationsModule } from './modules/locations/locations.module';
import { PropertiesModule } from './modules/properties/properties.module';
import { SearchModule } from './modules/search/search.module';
import { DiscoveryModule } from './modules/discovery/discovery.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { CrmModule } from './modules/crm/crm.module';
import { ProfessionalsModule } from './modules/professionals/professionals.module';
import { CommercialModule } from './modules/commercial/commercial.module';
import { OperationsModule } from './modules/operations/operations.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { DisclosureModule } from './modules/disclosure/disclosure.module';
import { AgentsModule } from './modules/agents/agents.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { RequirementsModule } from './modules/requirements/requirements.module';
import { CoreMatchingModule } from './modules/core-matching/core-matching.module';
import { CollaborationsModule } from './modules/collaborations/collaborations.module';
import { MessagingModule } from './modules/messaging/messaging.module';
import { AdminModule } from './modules/admin/admin.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: process.env.NODE_ENV === 'test' || Boolean(process.env.JEST_WORKER_ID),
      envFilePath: [
        path.resolve(process.cwd(), '.env.local'),
        path.resolve(process.cwd(), '.env'),
        path.resolve(process.cwd(), '../../.env.local'),
        path.resolve(process.cwd(), '../../.env'),
      ],
    }),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 180 }]),
    PrismaModule,
    RedisModule,
    AuditModule,
    IntegrationsModule,
    RealtimeModule,
    AuthModule,
    UsersModule,
    OrganisationsModule,
    LocationsModule,
    PropertiesModule,
    SearchModule,
    DiscoveryModule,
    ProjectsModule,
    CrmModule,
    ProfessionalsModule,
    CommercialModule,
    OperationsModule,
    AgentOnboardingModule,
    B2bIntakeModule,
    MatchingModule,
    DealsModule,
    NotificationsModule,
    DisclosureModule,
    AgentsModule,
    InventoryModule,
    RequirementsModule,
    CoreMatchingModule,
    CollaborationsModule,
    MessagingModule,
    AdminModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RbacAndOrgGuard },
    { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
  ],
})
export class AppModule {}
