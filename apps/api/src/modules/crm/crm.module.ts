import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Optional,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { LeadStatus, ListingStatus, SiteVisitStatus } from '@prisma/client';
import { PERMISSIONS, SystemRole } from '@aod/types';
import {
  assignLeadSchema,
  createEnquirySchema,
  createLeadNoteSchema,
  createLeadTaskSchema,
  createSiteVisitSchema,
  sendMessageSchema,
  updateLeadSchema,
  updateSiteVisitSchema,
  type CreateEnquiryInput,
  type UpdateLeadInput,
} from '@aod/validation';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.module';
import {
  AuthenticatedRequestUser,
  CurrentUser,
  Public,
} from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { RealtimeGateway } from '../realtime/realtime.module';
import { IntegrationsModule, IntegrationsService } from '../integrations/integrations.module';
import {
  buildEnquiryNotificationEmail,
  buildLeadAssignedEmail,
  buildSiteVisitEmail,
} from '../integrations/email-templates';

@Injectable()
export class CrmService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeGateway,
    @Optional() private readonly integrations?: IntegrationsService,
  ) {}

  async submitEnquiry(dto: CreateEnquiryInput, submitterUserId?: string) {
    if (!dto.propertyListingId && !dto.projectId && !dto.targetAgentUserId && !dto.targetOrganisationId) {
      throw new BadRequestException('Enquiry must reference a property, project, agent, or agency');
    }

    let targetOrgId: string | null = dto.targetOrganisationId ?? null;
    let targetAssigneeId: string | null = dto.targetAgentUserId ?? null;
    let subjectTitle = 'Property Enquiry';

    if (dto.propertyListingId) {
      const listing = await this.prisma.propertyListing.findUnique({ where: { id: dto.propertyListingId } });
      if (!listing || listing.deletedAt || listing.listingStatus !== ListingStatus.PUBLISHED) {
        throw new NotFoundException('Published property listing not found');
      }
      targetOrgId = listing.organisationId;
      targetAssigneeId = listing.assignedToUserId || listing.createdByUserId;
      subjectTitle = listing.title;
      await this.prisma.propertyListing.update({
        where: { id: listing.id },
        data: { enquiryCount: { increment: 1 } },
      });
    } else if (dto.projectId) {
      const project = await this.prisma.project.findUnique({
        where: { id: dto.projectId },
        include: { developer: true },
      });
      if (!project || project.deletedAt || project.status !== ListingStatus.PUBLISHED) {
        throw new NotFoundException('Published project not found');
      }
      targetOrgId = project.developer.organisationId;
      subjectTitle = project.name;
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const enquiry = await tx.enquiry.create({
        data: {
          submitterUserId: submitterUserId ?? null,
          propertyListingId: dto.propertyListingId ?? null,
          projectId: dto.projectId ?? null,
          unitId: dto.unitId ?? null,
          enquiryType: dto.enquiryType,
          contactName: dto.contactName,
          contactEmail: dto.contactEmail,
          contactPhone: dto.contactPhone,
          message: dto.message,
          consentAccepted: dto.consentAccepted,
        },
      });

      const lead = await tx.lead.create({
        data: {
          enquiryId: enquiry.id,
          organisationId: targetOrgId,
          assignedToUserId: targetAssigneeId,
          customerName: dto.contactName,
          customerEmail: dto.contactEmail,
          customerPhone: dto.contactPhone,
          source: dto.enquiryType === 'SITE_VISIT' ? 'SITE_VISIT_REQUEST' : 'MARKETPLACE_ENQUIRY',
          status: dto.enquiryType === 'SITE_VISIT' ? LeadStatus.SITE_VISIT_SCHEDULED : LeadStatus.NEW,
          requirementsSummary: dto.message,
        },
      });

      if (dto.preferredVisitAt) {
        await tx.siteVisit.create({
          data: {
            propertyListingId: dto.propertyListingId ?? null,
            projectId: dto.projectId ?? null,
            leadId: lead.id,
            requesterUserId: submitterUserId ?? null,
            hostUserId: targetAssigneeId,
            scheduledAt: new Date(dto.preferredVisitAt),
            status: SiteVisitStatus.REQUESTED,
            notes: dto.message,
          },
        });
      }

      if (submitterUserId && targetAssigneeId) {
        await tx.conversation.create({
          data: {
            leadId: lead.id,
            participantIds: Array.from(new Set([submitterUserId, targetAssigneeId])),
            subject: `Enquiry: ${subjectTitle}`,
            messages: {
              create: {
                senderUserId: submitterUserId,
                body: dto.message,
              },
            },
          },
        });
      }

      if (targetAssigneeId) {
        await tx.notification.create({
          data: {
            userId: targetAssigneeId,
            title: 'New Property Enquiry',
            body: `${dto.contactName} enquired about ${subjectTitle}.`,
            category: 'ENQUIRY',
            actionUrl: '/crm',
          },
        });
      }

      return { enquiry, lead };
    });

    if (targetAssigneeId) {
      this.realtime.emitToUser(targetAssigneeId, 'lead.created', result.lead);
    }
    if (targetOrgId) {
      this.realtime.emitToOrganisation(targetOrgId, 'lead.created', result.lead);
    }

    let whatsappDelivery: unknown = null;
    if (this.integrations) {
      if (targetAssigneeId) {
        const assignee = await this.prisma.user.findUnique({
          where: { id: targetAssigneeId },
          select: { email: true },
        });
        if (assignee?.email) {
          const mail = buildEnquiryNotificationEmail({
            subjectTitle,
            enquiryType: dto.enquiryType,
            customerName: dto.contactName,
            customerEmail: dto.contactEmail,
            customerPhone: dto.contactPhone,
            message: dto.message,
            businessUrl: process.env.NEXT_PUBLIC_BUSINESS_URL || 'http://localhost:3001',
          });
          await this.integrations.sendEmail({
            to: assignee.email,
            subject: mail.subject,
            html: mail.html,
            leadId: result.lead.id,
          });
        }
      }
      if (dto.enquiryType === 'WHATSAPP') {
        whatsappDelivery = await this.integrations.sendWhatsAppMessage({
          to: dto.contactPhone,
          templateName: 'property_enquiry_followup',
          body: `AGENT ON DEAL: Thank you ${dto.contactName}. Your enquiry for ${subjectTitle} has been logged.`,
          leadId: result.lead.id,
        });
      }
    }

    return whatsappDelivery ? { ...result, whatsappDelivery } : result;
  }

  async listCustomerEnquiries(userId: string) {
    return this.prisma.enquiry.findMany({
      where: { submitterUserId: userId },
      include: {
        listing: { select: { id: true, title: true, slug: true, referenceCode: true, price: true } },
        project: { select: { id: true, name: true, slug: true } },
        lead: { select: { id: true, status: true, updatedAt: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listLeads(user: AuthenticatedRequestUser, status?: LeadStatus) {
    const orgId = user.activeOrganisation?.organisationId;
    const canReadOrg =
      orgId &&
      (user.roles.includes(SystemRole.SUPER_ADMIN) ||
        user.activeOrganisation?.permissions.includes(PERMISSIONS.CRM_READ_ORG) ||
        user.permissions.includes(PERMISSIONS.CRM_READ_ORG));

    return this.prisma.lead.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(canReadOrg
          ? { organisationId: orgId }
          : orgId
            ? { organisationId: orgId, assignedToUserId: user.userId }
            : { assignedToUserId: user.userId }),
      },
      include: {
        enquiry: {
          include: {
            listing: { select: { id: true, title: true, referenceCode: true, slug: true } },
            project: { select: { id: true, name: true, slug: true } },
          },
        },
        assignedTo: { select: { id: true, fullName: true, email: true } },
        notes: { orderBy: { createdAt: 'desc' } },
        tasks: { orderBy: { dueAt: 'asc' } },
        siteVisits: { orderBy: { scheduledAt: 'asc' } },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  private async assertCanAccessLead(user: AuthenticatedRequestUser, leadId: string) {
    const lead = await this.prisma.lead.findUnique({ where: { id: leadId } });
    if (!lead) throw new NotFoundException('Lead not found');
    if (user.roles.includes(SystemRole.SUPER_ADMIN)) return lead;

    if (lead.organisationId) {
      if (user.activeOrganisation?.organisationId !== lead.organisationId) {
        throw new ForbiddenException('Lead belongs to another organisation');
      }
      const canOrg = user.activeOrganisation.permissions.includes(PERMISSIONS.CRM_READ_ORG);
      if (!canOrg && lead.assignedToUserId !== user.userId) {
        throw new ForbiddenException('You can only access leads assigned to you');
      }
      return lead;
    }

    if (lead.assignedToUserId !== user.userId) {
      throw new ForbiddenException('You do not have access to this lead');
    }
    return lead;
  }

  async updateLead(user: AuthenticatedRequestUser, leadId: string, dto: UpdateLeadInput) {
    await this.assertCanAccessLead(user, leadId);
    return this.prisma.lead.update({
      where: { id: leadId },
      data: {
        ...dto,
        ...(dto.nextFollowUpAt !== undefined
          ? { nextFollowUpAt: dto.nextFollowUpAt ? new Date(dto.nextFollowUpAt) : null }
          : {}),
      },
    });
  }

  async assignLead(
    user: AuthenticatedRequestUser,
    leadId: string,
    body: { assignedToUserId: string; reason?: string },
  ) {
    const lead = await this.assertCanAccessLead(user, leadId);
    const hasAssignPerm =
      user.roles.includes(SystemRole.SUPER_ADMIN) ||
      user.permissions.includes(PERMISSIONS.CRM_ASSIGN_LEAD) ||
      (user.activeOrganisation?.permissions ?? []).includes(PERMISSIONS.CRM_ASSIGN_LEAD);
    if (!hasAssignPerm) {
      throw new ForbiddenException({
        code: 'CRM_ASSIGN_FORBIDDEN',
        message: 'Requires crm:assign_lead permission to reassign leads.',
      });
    }
    if (lead.organisationId) {
      const mem = await this.prisma.organisationMember.findUnique({
        where: { organisationId_userId: { organisationId: lead.organisationId, userId: body.assignedToUserId } },
      });
      if (!mem || mem.status !== 'ACTIVE') {
        throw new BadRequestException('Assignee must be an active member of the organisation');
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.lead.update({
        where: { id: leadId },
        data: { assignedToUserId: body.assignedToUserId },
      });
      await tx.leadAssignment.create({
        data: {
          leadId,
          assignedByUserId: user.userId,
          assignedToUserId: body.assignedToUserId,
          reason: body.reason,
        },
      });
      await tx.notification.create({
        data: {
          userId: body.assignedToUserId,
          title: 'Lead Assigned to You',
          body: `${lead.customerName} (${lead.customerPhone}) has been assigned to you.`,
          category: 'CRM',
          actionUrl: '/crm',
        },
      });
      return next;
    });

    this.realtime.emitToUser(body.assignedToUserId, 'lead.assigned', updated);
    if (this.integrations) {
      const assignee = await this.prisma.user.findUnique({
        where: { id: body.assignedToUserId },
        select: { email: true },
      });
      if (assignee?.email) {
        const mail = buildLeadAssignedEmail({
          customerName: lead.customerName,
          customerPhone: lead.customerPhone,
          reason: body.reason,
          businessUrl: process.env.NEXT_PUBLIC_BUSINESS_URL || 'http://localhost:3001',
        });
        await this.integrations.sendEmail({
          to: assignee.email,
          subject: mail.subject,
          html: mail.html,
          leadId,
        });
      }
    }
    await this.audit.log({
      actorUserId: user.userId,
      organisationId: lead.organisationId,
      action: 'LEAD_REASSIGNED',
      resourceType: 'LEAD',
      resourceId: leadId,
      metadata: { assignedToUserId: body.assignedToUserId, reason: body.reason },
    });
    return updated;
  }

  async addLeadNote(user: AuthenticatedRequestUser, leadId: string, body: { body: string; isPrivate: boolean }) {
    await this.assertCanAccessLead(user, leadId);
    return this.prisma.leadNote.create({
      data: { leadId, authorUserId: user.userId, body: body.body, isPrivate: body.isPrivate },
    });
  }

  async addLeadTask(
    user: AuthenticatedRequestUser,
    leadId: string,
    body: { title: string; description?: string; dueAt: string },
  ) {
    const lead = await this.assertCanAccessLead(user, leadId);
    return this.prisma.leadTask.create({
      data: {
        leadId,
        assignedUserId: lead.assignedToUserId || user.userId,
        title: body.title,
        description: body.description,
        dueAt: new Date(body.dueAt),
      },
    });
  }

  async completeTask(user: AuthenticatedRequestUser, taskId: string) {
    const task = await this.prisma.leadTask.findUnique({ where: { id: taskId }, include: { lead: true } });
    if (!task) throw new NotFoundException('Task not found');
    await this.assertCanAccessLead(user, task.leadId);
    return this.prisma.leadTask.update({ where: { id: taskId }, data: { completedAt: new Date() } });
  }

  async listSiteVisits(user: AuthenticatedRequestUser) {
    return this.prisma.siteVisit.findMany({
      where: {
        OR: [{ requesterUserId: user.userId }, { hostUserId: user.userId }],
      },
      include: {
        listing: { select: { id: true, title: true, slug: true, referenceCode: true } },
        project: { select: { id: true, name: true, slug: true } },
      },
      orderBy: { scheduledAt: 'asc' },
    });
  }

  async createSiteVisit(
    user: AuthenticatedRequestUser,
    body: { leadId?: string; propertyListingId?: string; projectId?: string; scheduledAt: string; notes?: string },
  ) {
    let leadId = body.leadId ?? null;
    let hostUserId = user.userId;
    let requesterUserId: string | null = user.userId;

    if (leadId) {
      const lead = await this.assertCanAccessLead(user, leadId);
      hostUserId = lead.assignedToUserId || user.userId;
    } else if (body.propertyListingId) {
      const listing = await this.prisma.propertyListing.findFirst({
        where: { id: body.propertyListingId, deletedAt: null },
        select: { createdByUserId: true, assignedToUserId: true, listingStatus: true },
      });
      if (!listing) throw new NotFoundException('Property listing not found');
      hostUserId = listing.assignedToUserId || listing.createdByUserId;
    } else if (body.projectId) {
      const project = await this.prisma.project.findFirst({
        where: { id: body.projectId, deletedAt: null },
        include: { developer: { select: { organisationId: true } } },
      });
      if (!project) throw new NotFoundException('Project not found');
    } else {
      throw new BadRequestException('Provide leadId, propertyListingId, or projectId');
    }

    const visit = await this.prisma.siteVisit.create({
      data: {
        leadId,
        propertyListingId: body.propertyListingId ?? null,
        projectId: body.projectId ?? null,
        requesterUserId,
        hostUserId,
        scheduledAt: new Date(body.scheduledAt),
        status: SiteVisitStatus.REQUESTED,
        notes: body.notes ?? null,
      },
      include: { listing: { select: { title: true } }, project: { select: { name: true } }, lead: true },
    });

    if (this.integrations && visit.lead?.customerEmail) {
      const mail = buildSiteVisitEmail({
        subjectTitle: visit.listing?.title || visit.project?.name || 'Scheduled Property Tour',
        status: visit.status,
        scheduledAt: visit.scheduledAt.toISOString(),
        notes: body.notes,
      });
      await this.integrations.sendEmail({
        to: visit.lead.customerEmail,
        subject: mail.subject,
        html: mail.html,
        leadId: visit.lead.id,
      });
    }
    return visit;
  }

  async updateSiteVisit(
    user: AuthenticatedRequestUser,
    visitId: string,
    body: { status: SiteVisitStatus; scheduledAt?: string; notes?: string },
  ) {
    const visit = await this.prisma.siteVisit.findUnique({
      where: { id: visitId },
      include: { listing: { select: { title: true } }, project: { select: { name: true } }, lead: true },
    });
    if (!visit) throw new NotFoundException('Site visit not found');
    if (visit.requesterUserId !== user.userId && visit.hostUserId !== user.userId && !user.roles.includes(SystemRole.SUPER_ADMIN)) {
      throw new ForbiddenException('Not authorized to modify this site visit');
    }
    const updated = await this.prisma.siteVisit.update({
      where: { id: visitId },
      data: {
        status: body.status,
        ...(body.scheduledAt ? { scheduledAt: new Date(body.scheduledAt) } : {}),
        ...(body.notes ? { notes: body.notes } : {}),
      },
    });
    if (this.integrations && visit.lead?.customerEmail) {
      const mail = buildSiteVisitEmail({
        subjectTitle: visit.listing?.title || visit.project?.name || 'Scheduled Property Tour',
        status: updated.status,
        scheduledAt: updated.scheduledAt.toISOString(),
        notes: body.notes,
      });
      await this.integrations.sendEmail({
        to: visit.lead.customerEmail,
        subject: mail.subject,
        html: mail.html,
        leadId: visit.lead.id,
      });
    }
    return updated;
  }

  async listConversations(userId: string) {
    return this.prisma.conversation.findMany({
      where: { participantIds: { has: userId } },
      include: {
        messages: { orderBy: { createdAt: 'asc' }, include: { sender: { select: { id: true, fullName: true } } } },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async sendMessage(userId: string, conversationId: string, bodyText: string) {
    const conv = await this.prisma.conversation.findUnique({ where: { id: conversationId } });
    if (!conv || !conv.participantIds.includes(userId)) {
      throw new ForbiddenException('Access denied to conversation');
    }
    const msg = await this.prisma.message.create({
      data: { conversationId, senderUserId: userId, body: bodyText },
      include: { sender: { select: { id: true, fullName: true } } },
    });
    await this.prisma.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } });
    this.realtime.emitToConversation(conversationId, 'message.created', msg);
    return msg;
  }

  async listNotifications(userId: string) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });
  }

  async markNotificationRead(userId: string, id: string) {
    return this.prisma.notification.updateMany({
      where: { id, userId },
      data: { readAt: new Date() },
    });
  }
}

@ApiTags('Enquiries & CRM')
@Controller()
export class CrmController {
  constructor(private readonly crm: CrmService) {}

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @Post('enquiries')
  submitPublicEnquiry(@Body(new ZodValidationPipe(createEnquirySchema)) dto: CreateEnquiryInput) {
    return this.crm.submitEnquiry(dto);
  }

  @ApiBearerAuth()
  @Post('enquiries/authenticated')
  submitAuthEnquiry(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(createEnquirySchema)) dto: CreateEnquiryInput,
  ) {
    return this.crm.submitEnquiry(dto, user.userId);
  }

  @ApiBearerAuth()
  @Get('enquiries/mine')
  listMine(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.crm.listCustomerEnquiries(user.userId);
  }

  @ApiBearerAuth()
  @Get('leads')
  listLeads(@CurrentUser() user: AuthenticatedRequestUser, @Query('status') status?: LeadStatus) {
    return this.crm.listLeads(user, status);
  }

  @ApiBearerAuth()
  @Patch('leads/:id')
  updateLead(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateLeadSchema)) dto: UpdateLeadInput,
  ) {
    return this.crm.updateLead(user, id, dto);
  }

  @ApiBearerAuth()
  @Post('leads/:id/assign')
  assignLead(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(assignLeadSchema)) body: { assignedToUserId: string; reason?: string },
  ) {
    return this.crm.assignLead(user, id, body);
  }

  @ApiBearerAuth()
  @Post('leads/:id/notes')
  addNote(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createLeadNoteSchema)) body: { body: string; isPrivate: boolean },
  ) {
    return this.crm.addLeadNote(user, id, body);
  }

  @ApiBearerAuth()
  @Post('leads/:id/tasks')
  addTask(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createLeadTaskSchema)) body: { title: string; description?: string; dueAt: string },
  ) {
    return this.crm.addLeadTask(user, id, body);
  }

  @ApiBearerAuth()
  @Post('crm/tasks/:taskId/complete')
  completeTask(@CurrentUser() user: AuthenticatedRequestUser, @Param('taskId') taskId: string) {
    return this.crm.completeTask(user, taskId);
  }

  @ApiBearerAuth()
  @Get('site-visits')
  listSiteVisits(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.crm.listSiteVisits(user);
  }

  @ApiBearerAuth()
  @Post('site-visits')
  createSiteVisit(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(createSiteVisitSchema)) body: ReturnType<typeof createSiteVisitSchema.parse>,
  ) {
    return this.crm.createSiteVisit(user, body);
  }

  @ApiBearerAuth()
  @Patch('site-visits/:id')
  updateSiteVisit(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateSiteVisitSchema))
    body: { status: SiteVisitStatus; scheduledAt?: string; notes?: string },
  ) {
    return this.crm.updateSiteVisit(user, id, body);
  }

  @ApiBearerAuth()
  @Get('messages/conversations')
  listConversations(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.crm.listConversations(user.userId);
  }

  @ApiBearerAuth()
  @Post('messages/conversations/:id')
  sendMessage(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(sendMessageSchema)) body: { body: string },
  ) {
    return this.crm.sendMessage(user.userId, id, body.body);
  }

  @ApiBearerAuth()
  @Get('notifications')
  listNotifications(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.crm.listNotifications(user.userId);
  }

  @ApiBearerAuth()
  @Post('notifications/:id/read')
  markRead(@CurrentUser() user: AuthenticatedRequestUser, @Param('id') id: string) {
    return this.crm.markNotificationRead(user.userId, id);
  }
}

@Module({
  imports: [IntegrationsModule],
  controllers: [CrmController],
  providers: [CrmService],
  exports: [CrmService],
})
export class CrmModule {}
