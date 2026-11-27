import * as crypto from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { OrgMemberStatus, OrganisationType } from '@prisma/client';
import {
  createBranchSchema,
  createOrganisationSchema,
  createTeamSchema,
  inviteOrgMemberSchema,
  ORG_ALLOWED_MEMBER_ROLES,
  ORG_ALLOWED_PERMISSIONS,
  updateOrgMemberSchema,
} from '@aod/validation';
import { PERMISSIONS } from '@aod/types';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.module';
import {
  AuthenticatedRequestUser,
  CurrentUser,
  RequireOrgContext,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';

@Injectable()
export class OrganisationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listMine(userId: string) {
    return this.prisma.organisationMember.findMany({
      where: { userId, status: OrgMemberStatus.ACTIVE },
      include: {
        organisation: {
          include: {
            city: true,
            branches: true,
            teams: true,
            _count: { select: { members: true, listings: true, leads: true } },
          },
        },
        branch: true,
      },
    });
  }

  async createOrganisation(
    userId: string,
    body: {
      name: string;
      type: OrganisationType;
      tagline?: string;
      description?: string;
      email?: string;
      phone?: string;
      reraNumber?: string;
      gstNumber?: string;
      cityId?: string;
    },
  ) {
    const slug = `${body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${crypto.randomBytes(2).toString('hex')}`;
    const org = await this.prisma.$transaction(async (tx) => {
      const created = await tx.organisation.create({
        data: {
          name: body.name,
          slug,
          type: body.type,
          tagline: body.tagline,
          description: body.description,
          email: body.email,
          phone: body.phone,
          reraNumber: body.reraNumber,
          gstNumber: body.gstNumber,
          cityId: body.cityId,
        },
      });
      await tx.organisationMember.create({
        data: {
          organisationId: created.id,
          userId,
          memberRole:
            body.type === 'DEVELOPER'
              ? 'DEVELOPER'
              : body.type === 'PROPERTY_MANAGEMENT'
                ? 'PROPERTY_MANAGER_ORG'
                : 'AGENCY_OWNER',
          permissions: ORG_ALLOWED_PERMISSIONS,
          status: OrgMemberStatus.ACTIVE,
          joinedAt: new Date(),
        },
      });
      if (body.type === 'DEVELOPER') {
        await tx.developer.create({ data: { organisationId: created.id } });
      }
      return created;
    });
    await this.audit.log({
      actorUserId: userId,
      organisationId: org.id,
      action: 'ORG_CREATED',
      resourceType: 'ORGANISATION',
      resourceId: org.id,
    });
    return org;
  }

  async getWorkspaceDetails(organisationId: string) {
    const org = await this.prisma.organisation.findUnique({
      where: { id: organisationId },
      include: {
        city: true,
        branches: true,
        teams: { include: { members: true } },
        members: {
          include: {
            user: { select: { id: true, fullName: true, email: true, phone: true } },
            branch: true,
          },
        },
      },
    });
    if (!org) throw new NotFoundException('Organisation not found');
    return org;
  }

  async createBranch(
    organisationId: string,
    body: { name: string; code: string; cityId?: string; addressLine?: string; phone?: string; isHeadOffice?: boolean },
  ) {
    return this.prisma.branch.create({
      data: { organisationId, ...body },
    });
  }

  async createTeam(organisationId: string, body: { name: string; branchId?: string; description?: string }) {
    return this.prisma.team.create({
      data: { organisationId, ...body },
    });
  }

  private assertAllowedOrgRoleAndPermissions(memberRole?: string, permissions?: string[]) {
    if (memberRole !== undefined && !(ORG_ALLOWED_MEMBER_ROLES as readonly string[]).includes(memberRole)) {
      throw new BadRequestException({
        code: 'FORBIDDEN_ORG_ROLE',
        message: 'Requested memberRole cannot be assigned within an organisation.',
      });
    }
    if (permissions !== undefined) {
      const invalid = permissions.filter((p) => !ORG_ALLOWED_PERMISSIONS.includes(p as never));
      if (invalid.length > 0) {
        throw new BadRequestException({
          code: 'FORBIDDEN_ORG_PERMISSION',
          message: `Platform or unknown permission(s) cannot be granted by an organisation: ${invalid.join(', ')}`,
        });
      }
    }
  }

  async inviteMember(
    organisationId: string,
    actorUserId: string,
    body: { email: string; memberRole: string; permissions: string[]; branchId?: string },
  ) {
    this.assertAllowedOrgRoleAndPermissions(body.memberRole, body.permissions);
    const user = await this.prisma.user.findUnique({ where: { email: body.email.toLowerCase().trim() } });
    if (!user) {
      throw new BadRequestException({
        code: 'USER_NOT_FOUND',
        message: 'Target user must register an AGENT ON DEAL account first before joining the organisation.',
      });
    }
    const member = await this.prisma.organisationMember.upsert({
      where: { organisationId_userId: { organisationId, userId: user.id } },
      update: {
        memberRole: body.memberRole,
        permissions: body.permissions,
        branchId: body.branchId ?? null,
        status: OrgMemberStatus.ACTIVE,
        joinedAt: new Date(),
      },
      create: {
        organisationId,
        userId: user.id,
        memberRole: body.memberRole,
        permissions: body.permissions,
        branchId: body.branchId ?? null,
        status: OrgMemberStatus.ACTIVE,
        invitedEmail: user.email,
        joinedAt: new Date(),
      },
      include: { user: { select: { id: true, fullName: true, email: true } } },
    });

    await this.audit.log({
      actorUserId,
      organisationId,
      action: 'ORG_MEMBER_ADDED',
      resourceType: 'ORGANISATION_MEMBER',
      resourceId: member.id,
      metadata: { targetUserId: user.id, memberRole: body.memberRole },
    });
    return member;
  }

  async updateMemberPermissions(
    organisationId: string,
    memberId: string,
    actorUserId: string,
    body: { memberRole?: string; permissions?: string[]; status?: OrgMemberStatus; branchId?: string | null },
  ) {
    this.assertAllowedOrgRoleAndPermissions(body.memberRole, body.permissions);
    const existing = await this.prisma.organisationMember.findFirst({
      where: { id: memberId, organisationId },
    });
    if (!existing) throw new NotFoundException('Organisation member not found');

    const updated = await this.prisma.organisationMember.update({
      where: { id: memberId },
      data: body,
    });
    await this.audit.log({
      actorUserId,
      organisationId,
      action: 'ORG_MEMBER_UPDATED',
      resourceType: 'ORGANISATION_MEMBER',
      resourceId: memberId,
      metadata: body,
    });
    return updated;
  }
}

@ApiTags('Organisations')
@ApiBearerAuth()
@Controller('organisations')
export class OrganisationsController {
  constructor(private readonly orgs: OrganisationsService) {}

  @Get('mine')
  listMine(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.orgs.listMine(user.userId);
  }

  @Post()
  createOrganisation(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(createOrganisationSchema))
    body: ReturnType<typeof createOrganisationSchema.parse>,
  ) {
    return this.orgs.createOrganisation(user.userId, {
      ...body,
      type: body.type as OrganisationType,
      email: body.email || undefined,
      phone: body.phone || undefined,
    });
  }

  @RequireOrgContext()
  @Get('current')
  getCurrent(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.orgs.getWorkspaceDetails(user.activeOrganisation!.organisationId);
  }

  @RequireOrgContext()
  @RequirePermissions(PERMISSIONS.ORG_MANAGE_BRANCHES)
  @Post('current/branches')
  createBranch(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(createBranchSchema)) body: ReturnType<typeof createBranchSchema.parse>,
  ) {
    return this.orgs.createBranch(user.activeOrganisation!.organisationId, body);
  }

  @RequireOrgContext()
  @RequirePermissions(PERMISSIONS.ORG_MANAGE_MEMBERS)
  @Post('current/teams')
  createTeam(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(createTeamSchema)) body: ReturnType<typeof createTeamSchema.parse>,
  ) {
    return this.orgs.createTeam(user.activeOrganisation!.organisationId, body);
  }

  @RequireOrgContext()
  @RequirePermissions(PERMISSIONS.ORG_MANAGE_MEMBERS)
  @Post('current/members')
  inviteMember(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(inviteOrgMemberSchema)) body: ReturnType<typeof inviteOrgMemberSchema.parse>,
  ) {
    return this.orgs.inviteMember(user.activeOrganisation!.organisationId, user.userId, body);
  }

  @RequireOrgContext()
  @RequirePermissions(PERMISSIONS.ORG_MANAGE_MEMBERS)
  @Patch('current/members/:memberId')
  updateMember(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('memberId', new ParseUUIDPipe()) memberId: string,
    @Body(new ZodValidationPipe(updateOrgMemberSchema)) body: ReturnType<typeof updateOrgMemberSchema.parse>,
  ) {
    return this.orgs.updateMemberPermissions(
      user.activeOrganisation!.organisationId,
      memberId,
      user.userId,
      body as { memberRole?: string; permissions?: string[]; status?: OrgMemberStatus; branchId?: string | null },
    );
  }
}

@Module({
  controllers: [OrganisationsController],
  providers: [OrganisationsService],
  exports: [OrganisationsService],
})
export class OrganisationsModule {}
