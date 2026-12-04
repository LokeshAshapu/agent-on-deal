import { PrismaClient } from '@prisma/client';
import { runAgentMatchingSweep } from '@aod/config/agent-matching';
import nodemailer from 'nodemailer';

export interface NotificationDispatchJob {
  channel: 'EMAIL' | 'SMS' | 'WHATSAPP';
  recipient: string;
  subject?: string;
  body: string;
  leadId?: string;
}

export async function processListingLifecycleSweep(prisma: PrismaClient) {
  const now = new Date();
  const expiredResult = await prisma.propertyListing.updateMany({
    where: {
      listingStatus: 'PUBLISHED',
      expiresAt: { lt: now },
      deletedAt: null,
    },
    data: { listingStatus: 'EXPIRED' },
  });

  const cmsPublished = await prisma.cmsPage.updateMany({
    where: {
      status: 'SCHEDULED',
      scheduledAt: { lte: now },
    },
    data: { status: 'PUBLISHED', publishedAt: now },
  });

  return {
    expiredListingsCount: expiredResult.count,
    scheduledCmsPublishedCount: cmsPublished.count,
  };
}

export async function processUnitReservationExpiry(prisma: PrismaClient) {
  const now = new Date();
  const expiredReservations = await prisma.reservationRecord.findMany({
    where: {
      status: 'CONFIRMED',
      expiresAt: { lt: now },
      unit: { status: 'RESERVED' },
    },
    select: { id: true, unitId: true },
  });

  let released = 0;
  for (const res of expiredReservations) {
    await prisma.$transaction(async (tx) => {
      await tx.reservationRecord.update({
        where: { id: res.id },
        data: { status: 'EXPIRED' },
      });
      await tx.unit.update({
        where: { id: res.unitId },
        data: { status: 'AVAILABLE', version: { increment: 1 } },
      });
      await tx.unitStatusHistory.create({
        data: {
          unitId: res.unitId,
          fromStatus: 'RESERVED',
          toStatus: 'AVAILABLE',
          reason: `Reservation ${res.id} expired automatically`,
        },
      });
    });
    released += 1;
  }
  return { releasedReservationsCount: released };
}

export async function dispatchExternalNotification(
  prisma: PrismaClient,
  job: NotificationDispatchJob,
) {
  let deliveryStatus = 'UNCONFIGURED';
  let provider = 'none';
  let isSimulated = false;
  let errorMessage: string | null = 'Provider credentials not configured in environment';

  if (job.channel === 'EMAIL') {
    if (process.env.EMAIL_PROVIDER === 'resend' && process.env.RESEND_API_KEY) {
      provider = 'resend';
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || 'AGENT ON DEAL <no-reply@agentondeal.local>',
          to: [job.recipient],
          subject: job.subject || 'Notification from AGENT ON DEAL',
          html: job.body,
        }),
      });
      deliveryStatus = res.ok ? 'SENT' : 'FAILED';
      errorMessage = res.ok ? null : `HTTP ${res.status}`;
    } else if (process.env.SMTP_HOST) {
      const smtpHost = process.env.SMTP_HOST;
      const isMailpit = smtpHost === 'localhost' || smtpHost === '127.0.0.1' || smtpHost === 'mailpit';
      provider = isMailpit ? 'mailpit_smtp' : 'nodemailer_smtp';
      try {
        const transporter = nodemailer.createTransport({
          host: smtpHost,
          port: Number(process.env.SMTP_PORT || 1025),
          secure: process.env.SMTP_SECURE === 'true',
          ...(process.env.SMTP_USER && process.env.SMTP_PASS
            ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } }
            : {}),
        });
        await transporter.sendMail({
          from: process.env.EMAIL_FROM || 'AGENT ON DEAL <no-reply@agentondeal.local>',
          to: job.recipient,
          subject: job.subject || 'Notification from AGENT ON DEAL',
          html: job.body,
        });
        deliveryStatus = 'SENT';
        errorMessage = null;
      } catch (err) {
        deliveryStatus = 'FAILED';
        errorMessage = err instanceof Error ? err.message : 'SMTP error';
      }
    }
  } else if (job.channel === 'SMS' && process.env.SMS_PROVIDER === 'local_dev') {
    if (process.env.NODE_ENV === 'production') {
      provider = 'local_dev';
      deliveryStatus = 'UNCONFIGURED';
      isSimulated = false;
      errorMessage = 'local_dev SMS simulation is blocked when NODE_ENV=production';
    } else {
      provider = 'local_dev';
      deliveryStatus = 'SIMULATED_LOCAL';
      isSimulated = true;
      errorMessage = null;
    }
  } else if (job.channel === 'WHATSAPP') {
    if (process.env.WHATSAPP_PROVIDER === 'local_dev') {
      if (process.env.NODE_ENV === 'production') {
        provider = 'local_dev';
        deliveryStatus = 'UNCONFIGURED';
        isSimulated = false;
        errorMessage = 'local_dev WhatsApp simulation is blocked when NODE_ENV=production';
      } else {
        provider = 'local_dev';
        deliveryStatus = 'SIMULATED_LOCAL';
        isSimulated = true;
        errorMessage = null;
      }
    } else if (process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN) {
      provider = 'meta_cloud';
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: job.recipient,
            type: 'text',
            text: { body: job.body },
          }),
        },
      );
      deliveryStatus = res.ok ? 'SENT' : 'FAILED';
      errorMessage = res.ok ? null : `WhatsApp HTTP ${res.status}`;
    }
  }

  await prisma.communicationEvent.create({
    data: {
      leadId: job.leadId ?? null,
      channel: job.channel,
      provider,
      recipient: job.recipient,
      subject: job.subject ?? null,
      body: job.body.slice(0, 4000),
      isSimulated,
      deliveryStatus,
      errorMessage,
    },
  });

  return { deliveryStatus, provider, isSimulated };
}

export async function processAgentMatchingSweep(prisma: PrismaClient) {
  return runAgentMatchingSweep(prisma);
}

export async function processCoreMatchExpiry(prisma: PrismaClient) {
  const now = new Date();
  const expiredCandidates = await prisma.coreMatch.findMany({
    where: {
      status: 'REQUESTED',
      expiresAt: { lt: now },
    },
    select: {
      id: true,
      inventoryAgentUserId: true,
      requirementAgentUserId: true,
      expiresAt: true,
    },
    take: 100,
  });

  let expiredCount = 0;
  for (const m of expiredCandidates) {
    const claim = await prisma.coreMatch.updateMany({
      where: { id: m.id, status: 'REQUESTED' },
      data: {
        status: 'EXPIRED',
        expiredAt: now,
      },
    });
    if (claim.count === 0) continue;
    expiredCount += 1;

    await Promise.all([
      prisma.notification.createMany({
        data: [
          {
            userId: m.inventoryAgentUserId,
            title: 'Collaboration Match Expired',
            body: 'The 8-hour response window elapsed before acceptance. Under one-time rules, this match has expired.',
            category: 'CORE_MATCH_EXPIRED',
            actionUrl: '/matches?tab=collaborations',
          },
          {
            userId: m.requirementAgentUserId,
            title: 'Collaboration Match Expired',
            body: 'The 8-hour response window elapsed before acceptance. Under one-time rules, this match has expired.',
            category: 'CORE_MATCH_EXPIRED',
            actionUrl: '/matches?tab=collaborations',
          },
        ],
      }),
      prisma.auditLog.create({
        data: {
          actorUserId: m.requirementAgentUserId,
          action: 'CORE_MATCH_EXPIRED_SWEEP',
          resourceType: 'CORE_MATCH',
          resourceId: m.id,
          metadataJson: { expiresAt: m.expiresAt?.toISOString() ?? null },
        },
      }),
    ]);
  }

  return { expiredCoreMatchesCount: expiredCount };
}
