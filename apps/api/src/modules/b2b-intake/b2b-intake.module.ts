import * as crypto from 'node:crypto';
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
import {
  AgentTrainingStatus,
  B2BMatchingAvailability,
  ListingPurpose,
  PostedByType,
  Prisma,
  PropertyCategory,
  PropertyTypeCode,
  VerificationStatus,
} from '@prisma/client';
import {
  ConstructionStatus,
  ListingPurpose as SharedListingPurpose,
  PERMISSIONS,
  PostedByType as SharedPostedByType,
  PropertyCategory as SharedPropertyCategory,
  PropertyTypeCode as SharedPropertyTypeCode,
  SystemRole,
} from '@aod/types';
import {
  presignVerificationUploadSchema,
  reviewB2BIntakeSchema,
  submitAgentPropertyEnquirySchema,
  submitBuyerRequirementSchema,
} from '@aod/validation';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.module';
import {
  AuthenticatedRequestUser,
  CurrentUser,
  RequirePermissions,
  RequirePlatformRoles,
} from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AgentOnboardingModule, AgentOnboardingService } from '../agent-onboarding/agent-onboarding.module';
import { IntegrationsModule, IntegrationsService } from '../integrations/integrations.module';
import { MatchingModule, MatchingService } from '../matching/matching.module';
import { PropertiesModule, PropertiesService } from '../properties/properties.module';
import { RealtimeGateway } from '../realtime/realtime.module';

export interface ChecklistTemplateItem {
  key: string;
  label: string;
  required: boolean;
  defaultGuidance: string;
}

export function getChecklistTemplate(propertyType: string, purpose: string): {
  templateCode: string;
  items: ChecklistTemplateItem[];
} {
  const baseMandate: ChecklistTemplateItem = {
    key: 'seller_mandate',
    label: 'Seller KYC & Commission Mandate Consent',
    required: true,
    defaultGuidance: 'Record explicit seller commission mandate undertaking and proof before verification.',
  };

  let templateCode = 'GENERAL_RESIDENTIAL';
  let items: ChecklistTemplateItem[];

  if (['RESIDENTIAL_PLOT', 'COMMERCIAL_LAND', 'FARMHOUSE'].includes(propertyType)) {
    templateCode = 'PLOT_AND_LAND';
    items = [
      { key: 'title_chain', label: '30-Year Parent Title Deed Chain', required: true, defaultGuidance: 'Advise seller to obtain certified copies from Sub-Registrar office (approx 7–14 days).' },
      { key: 'conversion_order', label: 'Land Conversion / NA / Zoning Approval', required: true, defaultGuidance: 'Apply at District Revenue / Planning Authority if conversion endorsement is missing.' },
      { key: 'survey_sketch', label: 'Approved Survey Sketch & Boundary Demarcation', required: true, defaultGuidance: 'Schedule licensed surveyor measurement with owner consent.' },
      { key: 'encumbrance_cert', label: 'Latest Encumbrance Certificate (EC)', required: true, defaultGuidance: 'Request Form 15/16 online EC from state registration portal.' },
      baseMandate,
    ];
  } else if (
    ['OFFICE_SPACE', 'SHOP', 'SHOWROOM', 'WAREHOUSE', 'INDUSTRIAL_PROPERTY', 'COWORKING_SPACE', 'COMMERCIAL_BUILDING'].includes(
      propertyType,
    )
  ) {
    templateCode = 'COMMERCIAL_ASSET';
    items = [
      { key: 'commercial_title', label: 'Commercial Conveyance / Title Deed', required: true, defaultGuidance: 'Request registered sale/leasehold deed chain from owner.' },
      { key: 'oc_fire_noc', label: 'Commercial Occupancy Certificate & Fire NOC', required: true, defaultGuidance: 'Advise municipal commercial OC renewal and Fire compliance verification.' },
      { key: 'floor_plan_sanction', label: 'Sanctioned Floor Plan & Structural Load Clearance', required: true, defaultGuidance: 'Collect sanctioned commercial building plan from developer/society.' },
      { key: 'tax_clearance', label: 'Latest Commercial Property Tax & Utility Receipts', required: true, defaultGuidance: 'Update municipal property tax portal receipt before deal terms.' },
      baseMandate,
    ];
  } else {
    items = [
      { key: 'title_deed', label: 'Registered Sale Deed / Mother Deed', required: true, defaultGuidance: 'Advise owner to retrieve registered sale deed or bank custodian letter.' },
      { key: 'encumbrance_cert', label: 'Encumbrance Certificate (EC)', required: true, defaultGuidance: 'Obtain up-to-date EC from Sub-Registrar portal within 3–7 days.' },
      { key: 'tax_khata', label: 'Khata / Mutation & Latest Tax Paid Receipt', required: true, defaultGuidance: 'Apply for mutation/tax extract on municipal portal.' },
      { key: 'rera_oc', label: 'RERA Registration / OC-CC Certificate', required: false, defaultGuidance: 'Confirm builder OC/CC or RERA completion status if post-RERA build.' },
      baseMandate,
    ];
  }

  if (purpose === 'LEASE' || purpose === 'RENT') {
    items.push({
      key: 'lease_authority',
      label: 'Authorized Leasing / Sub-Lease Permission',
      required: true,
      defaultGuidance: 'Obtain owner leasing mandate or society/association NOC for commercial/residential tenancy.',
    });
  }

  return { templateCode, items };
}

export const DEFAULT_GENUINITY_CHECKLIST = [
  { key: 'identity_verified', label: 'Buyer / Decision Maker Identity & Authority Confirmed' },
  { key: 'funds_prequalified', label: 'Budget Readiness / Loan Pre-Qualification Validated' },
  { key: 'timeline_confirmed', label: 'Acquisition / Possession Timeline Confirmed' },
  { key: 'mandate_briefed', label: 'Commission Structure & AOD B2B Process Briefed' },
];

@Injectable()
export class B2bIntakeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly onboarding: AgentOnboardingService,
    private readonly properties: PropertiesService,
    private readonly integrations: IntegrationsService,
    private readonly realtime: RealtimeGateway,
    @Optional() private readonly matching?: MatchingService,
  ) {}

  private assertSafeMandateKey(userId: string, objectKey?: string | null): string | null {
    if (!objectKey) return null;
    const clean = objectKey.replace(/\\/g, '/').replace(/^\/+/, '').trim();
    if (!clean || clean.includes('..')) {
      throw new BadRequestException({ code: 'INVALID_OBJECT_KEY', message: 'Invalid mandate objectKey' });
    }
    if (!clean.startsWith(`verification/${userId}/`)) {
      throw new ForbiddenException({
        code: 'INVALID_DOCUMENT_SCOPE',
        message: `Mandate document objectKey must start with verification/${userId}/`,
      });
    }
    return clean;
  }

  private async resolveSubmissionAuthority(userId: string) {
    const profile = await this.onboarding.recomputeAndPersistProfile(userId);
    if (profile.trainingStatus !== AgentTrainingStatus.COMPLETED) {
      throw new ForbiddenException({
        code: 'TRAINING_REQUIRED',
        message: 'Complete your training modules and qualification assessments before submitting B2B enquiries or requirements.',
      });
    }

    if (profile.independentWorkEligible) {
      return { requiresMentorSupervision: false, mentorUserId: null as string | null, profile };
    }

    const activeMentor = await this.prisma.mentorshipAssignment.findFirst({
      where: { menteeUserId: userId, status: 'ACTIVE' },
      select: { mentorUserId: true },
    });
    if (!activeMentor) {
      throw new ForbiddenException({
        code: 'MENTORSHIP_OR_RERA_REQUIRED',
        message:
          profile.eligibilityNotes ||
          'Independent work is restricted until RERA & onboarding requirements are verified, or an active Senior Mentor supervises your submission.',
      });
    }
    return { requiresMentorSupervision: true, mentorUserId: activeMentor.mentorUserId, profile };
  }

  async presignMandateDoc(userId: string, dto: ReturnType<typeof presignVerificationUploadSchema.parse>) {
    const cleanName = dto.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const objectKey = `verification/${userId}/mandate-${Date.now()}-${cleanName}`;
    return this.integrations.createPresignedUpload({
      objectKey,
      contentType: dto.contentType,
      visibility: 'private',
    });
  }

  async submitPropertyEnquiry(
    user: AuthenticatedRequestUser,
    dto: ReturnType<typeof submitAgentPropertyEnquirySchema.parse>,
  ) {
    const authority = await this.resolveSubmissionAuthority(user.userId);
    const safeMandateKey = this.assertSafeMandateKey(user.userId, dto.commissionMandateDocKey);

    let listingId = dto.existingListingId;
    if (!listingId) {
      if (
        !dto.title ||
        !dto.description ||
        !dto.stateId ||
        !dto.cityId ||
        !dto.localityId ||
        !dto.addressLine ||
        !dto.postalCode ||
        !dto.price
      ) {
        throw new BadRequestException(
          'Provide existingListingId or full property title, description, location IDs, address, postalCode, and price',
        );
      }
      const createdListing = await this.properties.createListing(user, {
        title: dto.title,
        description: dto.description,
        category: dto.category as unknown as SharedPropertyCategory,
        propertyType: dto.propertyType as unknown as SharedPropertyTypeCode,
        purpose: dto.purpose as unknown as SharedListingPurpose,
        postedByType: SharedPostedByType.AGENT,
        countryCode: 'IN',
        stateId: dto.stateId,
        cityId: dto.cityId,
        localityId: dto.localityId,
        addressLine: dto.addressLine,
        hideExactAddress: true,
        postalCode: dto.postalCode,
        currency: 'INR',
        price: dto.price,
        priceNegotiable: true,
        constructionStatus: ConstructionStatus.READY_TO_MOVE,
        ownershipType: 'FREEHOLD',
        amenityIds: [],
        bedrooms: dto.bedrooms ?? undefined,
        bathrooms: dto.bathrooms ?? undefined,
        builtUpAreaSqFt: dto.builtUpAreaSqFt ?? undefined,
      });
      listingId = createdListing.id;
    } else {
      const existing = await this.prisma.propertyListing.findUnique({
        where: { id: listingId },
        select: { createdByUserId: true, assignedToUserId: true, agentEnquiry: { select: { id: true } } },
      });
      if (!existing) throw new NotFoundException('Property listing not found');
      if (existing.createdByUserId !== user.userId && existing.assignedToUserId !== user.userId) {
        throw new ForbiddenException('You can only submit an agent property enquiry for your own inventory');
      }
      if (existing.agentEnquiry) {
        throw new BadRequestException('An Agent Property Enquiry already exists for this listing');
      }
    }

    const requiredItems = dto.checklistItems.filter((item) => item.required);
    const allRequiredChecklistPassed = requiredItems.every(
      (item) => item.completed && item.docStatus === 'AVAILABLE',
    );

    const enquiry = await this.prisma.agentPropertyEnquiry.create({
      data: {
        propertyListingId: listingId!,
        submittingAgentUserId: user.userId,
        mentorUserId: authority.mentorUserId,
        requiresMentorSupervision: authority.requiresMentorSupervision,
        mentorApproved: !authority.requiresMentorSupervision,
        sellerName: dto.sellerName,
        sellerPhone: dto.sellerPhone,
        sellerWhatsapp: dto.sellerWhatsapp || null,
        sellerEmail: dto.sellerEmail || null,
        sellerOwnershipNote: dto.sellerOwnershipNote || null,
        checklistTemplateCode: dto.checklistTemplateCode,
        checklistItemsJson: dto.checklistItems as unknown as Prisma.InputJsonValue,
        allRequiredChecklistPassed,
        missingDocsAdviceSummary: dto.missingDocsAdviceSummary || null,
        expectedDocCompletionDate: dto.expectedDocCompletionDate ? new Date(dto.expectedDocCompletionDate) : null,
        commissionMandateAccepted: dto.commissionMandateAccepted,
        commissionMandateConsentAt: new Date(),
        commissionMandateTermsText: dto.commissionMandateTermsText,
        commissionMandateDocKey: safeMandateKey,
        disclaimerAccepted: dto.disclaimerAccepted,
        verificationStatus: VerificationStatus.PENDING,
        matchingAvailability: B2BMatchingAvailability.PAUSED,
      },
      include: {
        listing: { include: { property: { include: { city: true, locality: true } } } },
      },
    });

    if (authority.requiresMentorSupervision && authority.mentorUserId) {
      await this.prisma.notification.create({
        data: {
          userId: authority.mentorUserId,
          title: 'Mentored Property Enquiry Pending Mentor Sign-Off',
          body: `Mentee submitted "${enquiry.listing.title}" for sale/lease enquiry review.`,
          category: 'MENTORSHIP',
          actionUrl: '/enquiries',
        },
      });
    }

    await this.audit.log({
      actorUserId: user.userId,
      action: 'B2B_PROPERTY_ENQUIRY_SUBMITTED',
      resourceType: 'AGENT_PROPERTY_ENQUIRY',
      resourceId: enquiry.id,
      metadata: {
        propertyListingId: listingId,
        allRequiredChecklistPassed,
        requiresMentorSupervision: authority.requiresMentorSupervision,
      },
    });
    return enquiry;
  }

  async listMyPropertyEnquiries(userId: string) {
    return this.prisma.agentPropertyEnquiry.findMany({
      where: {
        OR: [{ submittingAgentUserId: userId }, { mentorUserId: userId }],
      },
      include: {
        listing: { include: { property: { include: { city: true, locality: true } } } },
        submittingAgent: { select: { id: true, fullName: true } },
        mentor: { select: { id: true, fullName: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async mentorApprovePropertyEnquiry(mentorUserId: string, enquiryId: string) {
    const enquiry = await this.prisma.agentPropertyEnquiry.findUnique({ where: { id: enquiryId } });
    if (!enquiry) throw new NotFoundException('Agent property enquiry not found');
    if (enquiry.mentorUserId !== mentorUserId) {
      throw new ForbiddenException('Only the assigned Senior Mentor can approve this submission');
    }
    return this.prisma.agentPropertyEnquiry.update({
      where: { id: enquiryId },
      data: { mentorApproved: true, mentorApprovedAt: new Date() },
    });
  }

  async submitBuyerRequirement(
    user: AuthenticatedRequestUser,
    dto: ReturnType<typeof submitBuyerRequirementSchema.parse>,
  ) {
    const authority = await this.resolveSubmissionAuthority(user.userId);
    if (dto.budgetMax < dto.budgetMin) {
      throw new BadRequestException('Maximum budget must be greater than or equal to minimum budget');
    }
    const safeMandateKey = this.assertSafeMandateKey(user.userId, dto.commissionMandateDocKey);
    const refCode = `REQ-${crypto.randomBytes(3).toString('hex').toUpperCase()}-${Date.now().toString().slice(-4)}`;

    const requirement = await this.prisma.buyerRequirement.create({
      data: {
        referenceCode: refCode,
        submittingAgentUserId: user.userId,
        mentorUserId: authority.mentorUserId,
        requiresMentorSupervision: authority.requiresMentorSupervision,
        mentorApproved: !authority.requiresMentorSupervision,
        buyerName: dto.buyerName,
        buyerPhone: dto.buyerPhone,
        buyerWhatsapp: dto.buyerWhatsapp || null,
        buyerEmail: dto.buyerEmail || null,
        purpose: dto.purpose as ListingPurpose,
        propertyCategory: dto.propertyCategory as PropertyCategory,
        preferredPropertyTypes: dto.preferredPropertyTypes as PropertyTypeCode[],
        cityId: dto.cityId,
        preferredLocalityIds: dto.preferredLocalityIds,
        budgetMin: dto.budgetMin,
        budgetMax: dto.budgetMax,
        currency: dto.currency,
        minAreaSqFt: dto.minAreaSqFt ?? null,
        maxAreaSqFt: dto.maxAreaSqFt ?? null,
        minBedrooms: dto.minBedrooms ?? null,
        requirementsSummary: dto.requirementsSummary,
        urgencyLevel: dto.urgencyLevel,
        genuinityValidated: dto.genuinityValidated,
        genuinityChecklistJson: dto.genuinityChecklist as unknown as Prisma.InputJsonValue,
        genuinityNotes: dto.genuinityNotes,
        commissionMandateAccepted: dto.commissionMandateAccepted,
        commissionMandateConsentAt: new Date(),
        commissionMandateTermsText: dto.commissionMandateTermsText,
        commissionMandateDocKey: safeMandateKey,
        disclaimerAccepted: dto.disclaimerAccepted,
        verificationStatus: VerificationStatus.PENDING,
        availabilityStatus: B2BMatchingAvailability.PAUSED,
      },
      include: { city: true },
    });

    await this.audit.log({
      actorUserId: user.userId,
      action: 'B2B_BUYER_REQUIREMENT_SUBMITTED',
      resourceType: 'BUYER_REQUIREMENT',
      resourceId: requirement.id,
      metadata: {
        referenceCode: refCode,
        requiresMentorSupervision: authority.requiresMentorSupervision,
      },
    });
    return requirement;
  }

  async listMyBuyerRequirements(userId: string) {
    return this.prisma.buyerRequirement.findMany({
      where: {
        OR: [{ submittingAgentUserId: userId }, { mentorUserId: userId }],
      },
      include: {
        city: true,
        submittingAgent: { select: { id: true, fullName: true } },
        mentor: { select: { id: true, fullName: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async mentorApproveRequirement(mentorUserId: string, reqId: string) {
    const req = await this.prisma.buyerRequirement.findUnique({ where: { id: reqId } });
    if (!req) throw new NotFoundException('Buyer requirement not found');
    if (req.mentorUserId !== mentorUserId) {
      throw new ForbiddenException('Only the assigned Senior Mentor can approve this requirement');
    }
    return this.prisma.buyerRequirement.update({
      where: { id: reqId },
      data: { mentorApproved: true },
    });
  }

  // Super Admin Verification Queues
  async listPropertyEnquiriesForAdmin() {
    return this.prisma.agentPropertyEnquiry.findMany({
      include: {
        listing: { include: { property: { include: { city: true, locality: true } } } },
        submittingAgent: {
          select: {
            id: true,
            fullName: true,
            email: true,
            agentOnboardingProfile: {
              select: { track: true, legalEligible: true, independentWorkEligible: true, rankingTier: true },
            },
          },
        },
        mentor: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async verifyPropertyEnquiry(
    adminId: string,
    enquiryId: string,
    dto: ReturnType<typeof reviewB2BIntakeSchema.parse>,
  ) {
    const existing = await this.prisma.agentPropertyEnquiry.findUnique({ where: { id: enquiryId } });
    if (!existing) throw new NotFoundException('Property enquiry not found');
    if (dto.status === 'VERIFIED' && existing.requiresMentorSupervision && !existing.mentorApproved) {
      throw new BadRequestException({
        code: 'MENTOR_APPROVAL_REQUIRED',
        message: 'This supervised submission requires Senior Mentor sign-off before matching verification.',
      });
    }
    if (dto.status === 'VERIFIED' && !existing.allRequiredChecklistPassed) {
      throw new BadRequestException({
        code: 'CHECKLIST_INCOMPLETE',
        message: 'Required property-type verification checklist documents must be marked available before approval.',
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.agentPropertyEnquiry.update({
        where: { id: enquiryId },
        data: {
          verificationStatus: dto.status as VerificationStatus,
          verifiedByUserId: adminId,
          verifiedAt: dto.status === 'VERIFIED' ? new Date() : null,
          verificationNotes: dto.verificationNotes,
          matchingAvailability:
            dto.status === 'VERIFIED' ? B2BMatchingAvailability.OPEN_FOR_MATCHING : B2BMatchingAvailability.PAUSED,
        },
      });
      await tx.propertyListing.update({
        where: { id: existing.propertyListingId },
        data: { verificationStatus: dto.status as VerificationStatus },
      });
      return next;
    });

    await this.audit.log({
      actorUserId: adminId,
      action: `B2B_PROPERTY_ENQUIRY_${dto.status}`,
      resourceType: 'AGENT_PROPERTY_ENQUIRY',
      resourceId: enquiryId,
      metadata: { verificationNotes: dto.verificationNotes },
    });
    await this.prisma.notification.create({
      data: {
        userId: existing.submittingAgentUserId,
        title: `Property Enquiry ${dto.status}`,
        body:
          dto.status === 'VERIFIED'
            ? 'Your property enquiry checklist and seller mandate were verified. Eligible for Agent Matching.'
            : `Property enquiry review note: ${dto.verificationNotes}`,
        category: 'INTAKE',
        actionUrl: '/enquiries',
      },
    });
    this.realtime.emitToUser(existing.submittingAgentUserId, 'intake.verified', updated);
    if (dto.status === 'VERIFIED') {
      await this.matching?.enqueueAsyncMatchingRefresh(adminId);
    }
    return updated;
  }

  async listBuyerRequirementsForAdmin() {
    return this.prisma.buyerRequirement.findMany({
      include: {
        city: true,
        submittingAgent: {
          select: {
            id: true,
            fullName: true,
            email: true,
            agentOnboardingProfile: {
              select: { track: true, legalEligible: true, independentWorkEligible: true, rankingTier: true },
            },
          },
        },
        mentor: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async verifyBuyerRequirement(
    adminId: string,
    reqId: string,
    dto: ReturnType<typeof reviewB2BIntakeSchema.parse>,
  ) {
    const existing = await this.prisma.buyerRequirement.findUnique({ where: { id: reqId } });
    if (!existing) throw new NotFoundException('Buyer requirement not found');
    if (dto.status === 'VERIFIED' && existing.requiresMentorSupervision && !existing.mentorApproved) {
      throw new BadRequestException({
        code: 'MENTOR_APPROVAL_REQUIRED',
        message: 'This supervised buyer requirement requires Senior Mentor sign-off first.',
      });
    }

    const updated = await this.prisma.buyerRequirement.update({
      where: { id: reqId },
      data: {
        verificationStatus: dto.status as VerificationStatus,
        verifiedByUserId: adminId,
        verifiedAt: dto.status === 'VERIFIED' ? new Date() : null,
        verificationNotes: dto.verificationNotes,
        availabilityStatus:
          dto.status === 'VERIFIED' ? B2BMatchingAvailability.OPEN_FOR_MATCHING : B2BMatchingAvailability.PAUSED,
      },
    });

    await this.audit.log({
      actorUserId: adminId,
      action: `B2B_BUYER_REQUIREMENT_${dto.status}`,
      resourceType: 'BUYER_REQUIREMENT',
      resourceId: reqId,
      metadata: { verificationNotes: dto.verificationNotes },
    });
    await this.prisma.notification.create({
      data: {
        userId: existing.submittingAgentUserId,
        title: `Buyer Requirement ${dto.status}`,
        body:
          dto.status === 'VERIFIED'
            ? 'Buyer genuinity & commission mandate verified. Requirement is open for Agent Matching.'
            : `Requirement review note: ${dto.verificationNotes}`,
        category: 'INTAKE',
        actionUrl: '/requirements',
      },
    });
    this.realtime.emitToUser(existing.submittingAgentUserId, 'intake.verified', updated);
    if (dto.status === 'VERIFIED') {
      await this.matching?.enqueueAsyncMatchingRefresh(adminId);
    }
    return updated;
  }
}

@ApiTags('Agent B2B Property Enquiries & Buyer Requirements')
@ApiBearerAuth()
@Controller('b2b-intake')
export class B2bIntakeController {
  constructor(private readonly service: B2bIntakeService) {}

  @Get('checklists')
  getChecklist(
    @Query('propertyType') propertyType = 'APARTMENT',
    @Query('purpose') purpose = 'RESALE',
  ) {
    return {
      ...getChecklistTemplate(propertyType, purpose),
      genuinityChecklist: DEFAULT_GENUINITY_CHECKLIST,
    };
  }

  @Post('mandate/presign')
  presignMandate(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(presignVerificationUploadSchema))
    dto: ReturnType<typeof presignVerificationUploadSchema.parse>,
  ) {
    return this.service.presignMandateDoc(user.userId, dto);
  }

  @Post('property-enquiries')
  submitPropertyEnquiry(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(submitAgentPropertyEnquirySchema))
    dto: ReturnType<typeof submitAgentPropertyEnquirySchema.parse>,
  ) {
    return this.service.submitPropertyEnquiry(user, dto);
  }

  @Get('property-enquiries/mine')
  listMyPropertyEnquiries(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.service.listMyPropertyEnquiries(user.userId);
  }

  @Post('property-enquiries/:id/mentor-approve')
  mentorApproveProperty(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.service.mentorApprovePropertyEnquiry(user.userId, id);
  }

  @Post('requirements')
  submitRequirement(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(submitBuyerRequirementSchema))
    dto: ReturnType<typeof submitBuyerRequirementSchema.parse>,
  ) {
    return this.service.submitBuyerRequirement(user, dto);
  }

  @Get('requirements/mine')
  listMyRequirements(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.service.listMyBuyerRequirements(user.userId);
  }

  @Post('requirements/:id/mentor-approve')
  mentorApproveReq(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.service.mentorApproveRequirement(user.userId, id);
  }

  // Super Admin Verification Queues
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.MODERATION_STAFF)
  @RequirePermissions(PERMISSIONS.VERIFICATION_REVIEW)
  @Get('admin/property-enquiries')
  adminListProperties() {
    return this.service.listPropertyEnquiriesForAdmin();
  }

  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.MODERATION_STAFF)
  @RequirePermissions(PERMISSIONS.VERIFICATION_REVIEW)
  @Patch('admin/property-enquiries/:id/verify')
  adminVerifyProperty(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(reviewB2BIntakeSchema)) dto: ReturnType<typeof reviewB2BIntakeSchema.parse>,
  ) {
    return this.service.verifyPropertyEnquiry(user.userId, id, dto);
  }

  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.MODERATION_STAFF)
  @RequirePermissions(PERMISSIONS.VERIFICATION_REVIEW)
  @Get('admin/requirements')
  adminListRequirements() {
    return this.service.listBuyerRequirementsForAdmin();
  }

  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.MODERATION_STAFF)
  @RequirePermissions(PERMISSIONS.VERIFICATION_REVIEW)
  @Patch('admin/requirements/:id/verify')
  adminVerifyRequirement(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(reviewB2BIntakeSchema)) dto: ReturnType<typeof reviewB2BIntakeSchema.parse>,
  ) {
    return this.service.verifyBuyerRequirement(user.userId, id, dto);
  }
}

@Module({
  imports: [AgentOnboardingModule, PropertiesModule, IntegrationsModule, MatchingModule],
  controllers: [B2bIntakeController],
  providers: [B2bIntakeService],
  exports: [B2bIntakeService],
})
export class B2bIntakeModule {}
