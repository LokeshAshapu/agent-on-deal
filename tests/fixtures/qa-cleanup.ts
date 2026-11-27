import * as path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { loadRootEnv } from '@aod/config/load-env';

loadRootEnv({ appDir: path.resolve(__dirname, '../..') });

/**
 * Deletes only ephemeral QA-tagged records matching `tag` so seeded and user data remain untouched.
 */
export async function cleanupQaRecordsByTag(tag: string) {
  if (!tag || tag.length < 4) {
    throw new Error('Refusing QA cleanup with empty or overly short tag');
  }
  const prisma = new PrismaClient();
  try {
    const listings = await prisma.propertyListing.findMany({
      where: {
        OR: [{ title: { contains: tag } }, { slug: { contains: tag } }, { referenceCode: { contains: tag } }],
      },
      select: { id: true, propertyId: true },
    });
    const listingIds = listings.map((l) => l.id);
    const propertyIds = listings.map((l) => l.propertyId);

    const leads = await prisma.lead.findMany({
      where: {
        OR: [
          { customerEmail: { contains: tag } },
          { customerName: { contains: tag } },
          ...(listingIds.length > 0 ? [{ enquiry: { propertyListingId: { in: listingIds } } }] : []),
        ],
      },
      select: { id: true },
    });
    const leadIds = leads.map((l) => l.id);

    await prisma.notification.deleteMany({ where: { body: { contains: tag } } });
    if (leadIds.length > 0 || listingIds.length > 0) {
      await prisma.siteVisit.deleteMany({
        where: {
          OR: [
            ...(leadIds.length > 0 ? [{ leadId: { in: leadIds } }] : []),
            ...(listingIds.length > 0 ? [{ propertyListingId: { in: listingIds } }] : []),
          ],
        },
      });
    }
    if (leadIds.length > 0) {
      await prisma.message.deleteMany({ where: { conversation: { leadId: { in: leadIds } } } });
      await prisma.conversation.deleteMany({ where: { leadId: { in: leadIds } } });
      await prisma.leadAssignment.deleteMany({ where: { leadId: { in: leadIds } } });
      await prisma.leadNote.deleteMany({ where: { leadId: { in: leadIds } } });
      await prisma.leadTask.deleteMany({ where: { leadId: { in: leadIds } } });
      await prisma.lead.deleteMany({ where: { id: { in: leadIds } } });
    }

    await prisma.enquiry.deleteMany({
      where: {
        OR: [
          { contactEmail: { contains: tag } },
          { contactName: { contains: tag } },
          ...(listingIds.length > 0 ? [{ propertyListingId: { in: listingIds } }] : []),
        ],
      },
    });

    const users = await prisma.user.findMany({
      where: { email: { contains: tag } },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);

    // Phase 1 Agent-to-Agent cleanup strictly scoped to QA tag users/listings
    const qaEnquiries = await prisma.agentPropertyEnquiry.findMany({
      where: {
        OR: [
          ...(userIds.length > 0 ? [{ submittingAgentUserId: { in: userIds } }, { mentorUserId: { in: userIds } }] : []),
          ...(listingIds.length > 0 ? [{ propertyListingId: { in: listingIds } }] : []),
          { sellerName: { contains: tag } },
        ],
      },
      select: { id: true },
    });
    const qaEnquiryIds = qaEnquiries.map((e) => e.id);

    const qaRequirements = await prisma.buyerRequirement.findMany({
      where: {
        OR: [
          ...(userIds.length > 0 ? [{ submittingAgentUserId: { in: userIds } }, { mentorUserId: { in: userIds } }] : []),
          { buyerName: { contains: tag } },
          { referenceCode: { contains: tag } },
        ],
      },
      select: { id: true },
    });
    const qaRequirementIds = qaRequirements.map((r) => r.id);

    const qaDeals = await prisma.dealCollaboration.findMany({
      where: {
        OR: [
          ...(userIds.length > 0
            ? [
                { propertyAgentUserId: { in: userIds } },
                { requirementAgentUserId: { in: userIds } },
                { mentorUserId: { in: userIds } },
              ]
            : []),
          ...(qaEnquiryIds.length > 0 ? [{ propertyEnquiryId: { in: qaEnquiryIds } }] : []),
          ...(qaRequirementIds.length > 0 ? [{ buyerRequirementId: { in: qaRequirementIds } }] : []),
        ],
      },
      select: { id: true, conversationId: true },
    });
    const qaDealIds = qaDeals.map((d) => d.id);
    const qaConvIds = qaDeals.map((d) => d.conversationId).filter((c): c is string => Boolean(c));

    await prisma.agentComplaint.deleteMany({
      where: {
        OR: [
          { subject: { contains: tag } },
          ...(userIds.length > 0 ? [{ complainantUserId: { in: userIds } }, { respondentUserId: { in: userIds } }] : []),
          ...(qaDealIds.length > 0 ? [{ dealId: { in: qaDealIds } }] : []),
        ],
      },
    });
    if (qaDealIds.length > 0 || userIds.length > 0) {
      await prisma.assistedDealRecord.deleteMany({
        where: {
          OR: [
            ...(qaDealIds.length > 0 ? [{ dealCollaborationId: { in: qaDealIds } }] : []),
            ...(userIds.length > 0 ? [{ menteeUserId: { in: userIds } }, { mentorUserId: { in: userIds } }] : []),
          ],
        },
      });
    }
    if (qaDealIds.length > 0) {
      await prisma.dealFailureRecord.deleteMany({ where: { dealId: { in: qaDealIds } } });
      await prisma.dealCommissionSettlement.deleteMany({ where: { dealId: { in: qaDealIds } } });
      await prisma.dealCommissionSplitAgreement.deleteMany({ where: { dealId: { in: qaDealIds } } });
      await prisma.dealRegistrationMilestone.deleteMany({ where: { dealId: { in: qaDealIds } } });
      await prisma.dealAdvancePayment.deleteMany({ where: { dealId: { in: qaDealIds } } });
      await prisma.dealActivityEntry.deleteMany({ where: { dealId: { in: qaDealIds } } });
      await prisma.dealCollaboration.deleteMany({ where: { id: { in: qaDealIds } } });
    }
    if (qaConvIds.length > 0 || userIds.length > 0) {
      await prisma.message.deleteMany({
        where: {
          OR: [
            ...(qaConvIds.length > 0 ? [{ conversationId: { in: qaConvIds } }] : []),
            ...(userIds.length > 0 ? [{ senderUserId: { in: userIds } }] : []),
          ],
        },
      });
      if (qaConvIds.length > 0) {
        await prisma.conversation.deleteMany({ where: { id: { in: qaConvIds } } });
      }
    }
    if (qaEnquiryIds.length > 0 || qaRequirementIds.length > 0 || userIds.length > 0) {
      await prisma.agentMatch.deleteMany({
        where: {
          OR: [
            ...(qaEnquiryIds.length > 0 ? [{ propertyEnquiryId: { in: qaEnquiryIds } }] : []),
            ...(qaRequirementIds.length > 0 ? [{ buyerRequirementId: { in: qaRequirementIds } }] : []),
            ...(userIds.length > 0 ? [{ propertyAgentUserId: { in: userIds } }, { requirementAgentUserId: { in: userIds } }] : []),
          ],
        },
      });
    }
    if (qaEnquiryIds.length > 0) {
      await prisma.agentPropertyEnquiry.deleteMany({ where: { id: { in: qaEnquiryIds } } });
    }
    if (qaRequirementIds.length > 0) {
      await prisma.buyerRequirement.deleteMany({ where: { id: { in: qaRequirementIds } } });
    }

    if (listingIds.length > 0) {
      await prisma.moderationRecord.deleteMany({ where: { propertyListingId: { in: listingIds } } });
      await prisma.propertyStatusHistory.deleteMany({ where: { propertyListingId: { in: listingIds } } });
      await prisma.propertyDocument.deleteMany({ where: { propertyListingId: { in: listingIds } } });
      await prisma.propertyMedia.deleteMany({ where: { propertyListingId: { in: listingIds } } });
      await prisma.favourite.deleteMany({ where: { propertyListingId: { in: listingIds } } });
      await prisma.propertyListing.deleteMany({ where: { id: { in: listingIds } } });
    }
    if (propertyIds.length > 0) {
      await prisma.propertyAmenity.deleteMany({ where: { propertyId: { in: propertyIds } } });
      await prisma.property.deleteMany({ where: { id: { in: propertyIds } } });
    }

    const projects = await prisma.project.findMany({
      where: { OR: [{ name: { contains: tag } }, { slug: { contains: tag } }] },
      select: { id: true },
    });
    const projectIds = projects.map((p) => p.id);
    if (projectIds.length > 0) {
      const units = await prisma.unit.findMany({
        where: { floor: { building: { phase: { projectId: { in: projectIds } } } } },
        select: { id: true },
      });
      const unitIds = units.map((u) => u.id);
      if (unitIds.length > 0) {
        await prisma.reservationRecord.deleteMany({ where: { unitId: { in: unitIds } } });
        await prisma.unitStatusHistory.deleteMany({ where: { unitId: { in: unitIds } } });
        await prisma.unit.deleteMany({ where: { id: { in: unitIds } } });
      }
      await prisma.unitType.deleteMany({ where: { projectId: { in: projectIds } } });
      await prisma.floorPlan.deleteMany({ where: { projectId: { in: projectIds } } });
      await prisma.projectMedia.deleteMany({ where: { projectId: { in: projectIds } } });
      await prisma.floor.deleteMany({ where: { building: { phase: { projectId: { in: projectIds } } } } });
      await prisma.building.deleteMany({ where: { phase: { projectId: { in: projectIds } } } });
      await prisma.projectPhase.deleteMany({ where: { projectId: { in: projectIds } } });
      await prisma.project.deleteMany({ where: { id: { in: projectIds } } });
    }

    await prisma.branch.deleteMany({ where: { name: { contains: tag } } });
    await prisma.team.deleteMany({ where: { name: { contains: tag } } });

    const invoices = await prisma.invoice.findMany({
      where: { invoiceNumber: { contains: tag } },
      select: { id: true, subscriptionId: true },
    });
    const invoiceIds = invoices.map((i) => i.id);
    const subIds = invoices.map((i) => i.subscriptionId).filter((s): s is string => Boolean(s));
    if (invoiceIds.length > 0) {
      await prisma.payment.deleteMany({ where: { invoiceId: { in: invoiceIds } } });
      await prisma.invoice.deleteMany({ where: { id: { in: invoiceIds } } });
    }
    if (subIds.length > 0) {
      await prisma.entitlement.deleteMany({ where: { subscriptionId: { in: subIds } } });
      await prisma.listingCredit.deleteMany({ where: { subscriptionId: { in: subIds } } });
      await prisma.promotionCredit.deleteMany({ where: { subscriptionId: { in: subIds } } });
      await prisma.subscription.deleteMany({ where: { id: { in: subIds } } });
    }

    await prisma.communicationEvent.deleteMany({ where: { recipient: { contains: tag } } });

    if (userIds.length > 0) {
      await prisma.mentorshipAssignment.deleteMany({
        where: { OR: [{ menteeUserId: { in: userIds } }, { mentorUserId: { in: userIds } }] },
      });
      await prisma.assessmentAttempt.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.trainingProgress.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.agentOnboardingProfile.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.verificationCase.deleteMany({ where: { subjectUserId: { in: userIds } } });
      await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
      await prisma.organisationMember.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.notificationPreference.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.credential.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.userProfile.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.userRole.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
  } finally {
    await prisma.$disconnect();
  }
}

/**
 * Restores a specific project unit back to AVAILABLE after isolated reservation tests.
 */
export async function resetReservationForUnit(unitReference: string, emailContains: string) {
  const prisma = new PrismaClient();
  try {
    const unit = await prisma.unit.findUnique({ where: { unitReference } });
    if (!unit) return;
    await prisma.reservationRecord.deleteMany({
      where: { unitId: unit.id, buyerEmail: { contains: emailContains } },
    });
    await prisma.unitStatusHistory.deleteMany({
      where: { unitId: unit.id, reason: { contains: emailContains } },
    });
    await prisma.unit.update({
      where: { id: unit.id },
      data: { status: 'AVAILABLE' },
    });
  } finally {
    await prisma.$disconnect();
  }
}
