import * as crypto from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Req,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { BillingInterval, PaymentStatus, SubscriptionPlanTier, SubscriptionStatus } from '@prisma/client';
import { PERMISSIONS, SystemRole } from '@aod/types';
import {
  checkoutSubscriptionSchema,
  createCampaignSchema,
  createSubscriptionPlanSchema,
  paymentFailedSchema,
  processRefundSchema,
  promoteListingSchema,
  verifyRazorpayPaymentSchema,
} from '@aod/validation';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.module';
import {
  AuthenticatedRequestUser,
  CurrentUser,
  Public,
  RequirePermissions,
  RequirePlatformRoles,
} from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { IntegrationsModule, IntegrationsService } from '../integrations/integrations.module';
import { buildSubscriptionReceiptEmail } from '../integrations/email-templates';

@Injectable()
export class CommercialService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly integrations: IntegrationsService,
  ) {}

  listPlans() {
    return this.prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: { monthlyPrice: 'asc' },
    });
  }

  async getMyBillingSummary(user: AuthenticatedRequestUser) {
    const orgId = user.activeOrganisation?.organisationId;
    const [subscriptions, invoices, campaigns] = await Promise.all([
      this.prisma.subscription.findMany({
        where: orgId ? { organisationId: orgId } : { userId: user.userId },
        include: { plan: true, entitlements: true, listingCredits: true, promotionCredits: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.invoice.findMany({
        where: orgId ? { organisationId: orgId } : { userId: user.userId },
        include: { payments: { include: { refunds: true } } },
        orderBy: { issuedAt: 'desc' },
      }),
      orgId
        ? this.prisma.campaign.findMany({ where: { organisationId: orgId }, include: { advertisements: true } })
        : Promise.resolve([]),
    ]);

    return { subscriptions, invoices, campaigns };
  }

  async checkoutSubscription(
    user: AuthenticatedRequestUser,
    body: { planId: string; interval: BillingInterval; couponCode?: string; gstin?: string },
  ) {
    const plan = await this.prisma.subscriptionPlan.findUnique({ where: { id: body.planId } });
    if (!plan || !plan.isActive) throw new NotFoundException('Subscription plan not found');

    const basePrice = body.interval === BillingInterval.ANNUAL ? Number(plan.annualPrice) : Number(plan.monthlyPrice);
    let discountPct = 0;
    let couponId: string | null = null;
    if (body.couponCode) {
      const coupon = await this.prisma.coupon.findUnique({ where: { code: body.couponCode.toUpperCase() } });
      if (!coupon || !coupon.isActive || coupon.usedCount >= coupon.maxUses) {
        throw new BadRequestException('Coupon code is invalid or expired');
      }
      discountPct = coupon.discountPct;
      couponId = coupon.id;
    }

    const subtotal = Math.max(0, basePrice * (1 - discountPct / 100));
    const taxAmount = Math.round(subtotal * 0.18); // 18% GST configurable invoice tax line
    const totalAmount = subtotal + taxAmount;
    const orgId = user.activeOrganisation?.organisationId ?? null;
    const invoiceNumber = `INV-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    // Free plan or trial activates directly without calling external gateway
    if (totalAmount === 0 || plan.trialDays > 0) {
      const sub = await this.prisma.$transaction(async (tx) => {
        if (couponId) {
          await tx.coupon.update({
            where: { id: couponId },
            data: { usedCount: { increment: 1 } },
          });
        }
        const createdSub = await tx.subscription.create({
          data: {
            planId: plan.id,
            userId: orgId ? null : user.userId,
            organisationId: orgId,
            interval: body.interval,
            status: plan.trialDays > 0 && totalAmount > 0 ? SubscriptionStatus.TRIALING : SubscriptionStatus.ACTIVE,
            currentPeriodEnd: new Date(
              Date.now() + (plan.trialDays > 0 ? plan.trialDays : 30) * 86400000,
            ),
          },
        });
        await tx.invoice.create({
          data: {
            invoiceNumber,
            subscriptionId: createdSub.id,
            userId: user.userId,
            organisationId: orgId,
            subtotal,
            taxAmount,
            totalAmount,
            gstin: body.gstin,
            status: totalAmount === 0 ? 'PAID' : 'TRIAL_DEFERRED',
          },
        });
        await tx.listingCredit.create({
          data: { subscriptionId: createdSub.id, totalCredits: plan.maxActiveListings, usedCredits: 0 },
        });
        await tx.promotionCredit.create({
          data: { subscriptionId: createdSub.id, totalCredits: plan.featuredCredits, usedCredits: 0 },
        });
        await tx.entitlement.createMany({
          data: [
            { subscriptionId: createdSub.id, key: 'max_active_listings', limitValue: plan.maxActiveListings },
            { subscriptionId: createdSub.id, key: 'monthly_lead_credits', limitValue: plan.monthlyLeadCredits },
            { subscriptionId: createdSub.id, key: 'featured_credits', limitValue: plan.featuredCredits },
          ],
        });
        return createdSub;
      });
      return { activatedImmediately: true, subscription: sub, invoiceNumber };
    }

    // Paid checkout requires configured payment gateway credentials (never fake capture!)
    const order = await this.integrations.createPaymentOrder({
      invoiceNumber,
      amountMinorOrMajor: totalAmount,
      currency: plan.currency,
    });

    if (!order.configured) {
      throw new ServiceUnavailableException({
        code: 'PAYMENT_GATEWAY_UNCONFIGURED',
        message: order.message,
      });
    }

    const idempotencyKey = `pay_${invoiceNumber}_${crypto.randomBytes(4).toString('hex')}`;
    const invoice = await this.prisma.invoice.create({
      data: {
        invoiceNumber,
        userId: user.userId,
        organisationId: orgId,
        currency: plan.currency,
        subtotal,
        taxAmount,
        totalAmount,
        gstin: body.gstin,
        status: 'PENDING_PAYMENT',
        payments: {
          create: {
            provider: order.provider,
            providerOrderId: order.orderId,
            idempotencyKey,
            currency: plan.currency,
            amount: totalAmount,
            status: PaymentStatus.PENDING,
            rawMetaJson: { planId: plan.id, interval: body.interval },
          },
        },
      },
    });

    return {
      activatedImmediately: false,
      invoice,
      isTestMode: order.isTestMode ?? true,
      checkoutPayload: order.checkoutPayload,
    };
  }

  private async activatePaidSubscriptionTx(
    payment: {
      id: string;
      invoiceId: string;
      providerPaymentId: string | null;
      amount: unknown;
      currency: string;
      rawMetaJson: unknown;
      invoice: {
        invoiceNumber: string;
        userId: string | null;
        organisationId: string | null;
      };
    },
    providerPaymentId?: string,
  ) {
    const meta = (payment.rawMetaJson || {}) as { planId?: string; interval?: BillingInterval };
    const plan = meta.planId ? await this.prisma.subscriptionPlan.findUnique({ where: { id: meta.planId } }) : null;

    const claimed = await this.prisma.$transaction(async (tx) => {
      if (typeof tx.payment.updateMany === 'function') {
        const claim = await tx.payment.updateMany({
          where: { id: payment.id, status: { not: PaymentStatus.CAPTURED } },
          data: {
            status: PaymentStatus.CAPTURED,
            providerPaymentId: providerPaymentId || payment.providerPaymentId,
          },
        });
        if (claim.count === 0) {
          return false;
        }
      } else {
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: PaymentStatus.CAPTURED,
            providerPaymentId: providerPaymentId || payment.providerPaymentId,
          },
        });
      }
      await tx.invoice.update({ where: { id: payment.invoiceId }, data: { status: 'PAID' } });

      if (meta.planId && plan) {
        const sub = await tx.subscription.create({
          data: {
            planId: meta.planId,
            userId: payment.invoice.organisationId ? null : payment.invoice.userId,
            organisationId: payment.invoice.organisationId,
            interval: meta.interval || BillingInterval.MONTHLY,
            status: SubscriptionStatus.ACTIVE,
            currentPeriodEnd: new Date(
              Date.now() + ((meta.interval || 'MONTHLY') === 'ANNUAL' ? 365 : 30) * 86400000,
            ),
          },
        });
        await tx.invoice.update({ where: { id: payment.invoiceId }, data: { subscriptionId: sub.id } });
        await tx.listingCredit.create({
          data: { subscriptionId: sub.id, totalCredits: plan.maxActiveListings, usedCredits: 0 },
        });
        await tx.promotionCredit.create({
          data: { subscriptionId: sub.id, totalCredits: plan.featuredCredits, usedCredits: 0 },
        });
        await tx.entitlement.createMany({
          data: [
            { subscriptionId: sub.id, key: 'max_active_listings', limitValue: plan.maxActiveListings },
            { subscriptionId: sub.id, key: 'monthly_lead_credits', limitValue: plan.monthlyLeadCredits },
            { subscriptionId: sub.id, key: 'featured_credits', limitValue: plan.featuredCredits },
          ],
        });
      }
      return true;
    });

    if (!claimed) {
      return { idempotent: true };
    }

    if (payment.invoice.userId && plan) {
      const userRecord = await this.prisma.user.findUnique({
        where: { id: payment.invoice.userId },
        select: { email: true },
      });
      if (userRecord?.email) {
        const receiptMail = buildSubscriptionReceiptEmail({
          planName: plan.name,
          invoiceNumber: payment.invoice.invoiceNumber,
          totalAmount: Number(payment.amount),
          currency: payment.currency,
          isTestMode: (process.env.RAZORPAY_KEY_ID || '').startsWith('rzp_test_'),
          businessUrl: process.env.NEXT_PUBLIC_BUSINESS_URL || 'http://localhost:3001',
        });
        await this.integrations.sendEmail({
          to: userRecord.email,
          subject: receiptMail.subject,
          html: receiptMail.html,
        });
      }
    }
  }

  async verifyRazorpayCheckout(
    user: AuthenticatedRequestUser,
    body: { razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string },
  ) {
    const check = this.integrations.verifyRazorpayCheckoutSignature({
      orderId: body.razorpayOrderId,
      paymentId: body.razorpayPaymentId,
      signature: body.razorpaySignature,
    });
    if (!check.valid) {
      throw new UnauthorizedException({ code: 'INVALID_PAYMENT_SIGNATURE', message: check.reason });
    }

    const payment = await this.prisma.payment.findFirst({
      where: { providerOrderId: body.razorpayOrderId },
      include: { invoice: true },
    });
    if (!payment) {
      throw new NotFoundException('Payment order record not found');
    }

    const orgId = user.activeOrganisation?.organisationId;
    const owns =
      payment.invoice.userId === user.userId ||
      (payment.invoice.organisationId && payment.invoice.organisationId === orgId);
    if (!owns && !user.roles.includes(SystemRole.SUPER_ADMIN)) {
      throw new ForbiddenException('You are not authorized to confirm this payment order');
    }

    if (payment.status === PaymentStatus.CAPTURED) {
      return { idempotent: true, verified: true, paymentId: payment.id };
    }

    await this.activatePaidSubscriptionTx(payment, body.razorpayPaymentId);
    await this.audit.log({
      actorUserId: user.userId,
      organisationId: orgId ?? null,
      action: 'RAZORPAY_PAYMENT_VERIFIED',
      resourceType: 'PAYMENT',
      resourceId: payment.id,
      metadata: { orderId: body.razorpayOrderId, razorpayPaymentId: body.razorpayPaymentId },
    });
    return { verified: true, paymentId: payment.id, invoiceNumber: payment.invoice.invoiceNumber };
  }

  async recordFailedCheckout(
    user: AuthenticatedRequestUser,
    body: { providerOrderId: string; reason?: string },
  ) {
    const payment = await this.prisma.payment.findFirst({
      where: { providerOrderId: body.providerOrderId },
      include: { invoice: true },
    });
    if (!payment) throw new NotFoundException('Payment order record not found');
    const orgId = user.activeOrganisation?.organisationId;
    const owns =
      payment.invoice.userId === user.userId ||
      (payment.invoice.organisationId && payment.invoice.organisationId === orgId);
    if (!owns) throw new ForbiddenException('Access denied');
    if (payment.status === PaymentStatus.CAPTURED) {
      return { status: PaymentStatus.CAPTURED };
    }
    await this.prisma.$transaction([
      this.prisma.payment.update({
        where: { id: payment.id },
        data: { status: PaymentStatus.FAILED },
      }),
      this.prisma.invoice.update({
        where: { id: payment.invoiceId },
        data: { status: 'FAILED' },
      }),
    ]);
    return { recorded: true, status: PaymentStatus.FAILED, reason: body.reason };
  }

  async cancelSubscription(user: AuthenticatedRequestUser, subscriptionId: string) {
    const sub = await this.prisma.subscription.findUnique({ where: { id: subscriptionId } });
    if (!sub) throw new NotFoundException('Subscription not found');
    const owns = sub.userId === user.userId || (sub.organisationId && user.activeOrganisation?.organisationId === sub.organisationId);
    if (!owns && !user.roles.includes(SystemRole.SUPER_ADMIN)) {
      throw new UnauthorizedException('Access denied');
    }
    return this.prisma.subscription.update({
      where: { id: subscriptionId },
      data: { cancelAtPeriodEnd: true },
    });
  }

  /**
   * Verified & idempotent webhook handler:
   * - Validates HMAC signature against provider webhook secret
   * - Never grants subscription entitlements without valid signature
   * - Safely deduplicates repeated delivery retries
   */
  async handlePaymentWebhook(
    provider: 'razorpay' | 'cashfree',
    rawBody: string,
    signatureHeader: string | undefined,
    payload: {
      event?: string;
      orderId?: string;
      paymentId?: string;
      status?: string;
      payload?: { payment?: { entity?: { order_id?: string; id?: string; status?: string } } };
      data?: { order?: { order_id?: string }; payment?: { cf_payment_id?: string; payment_status?: string } };
    },
  ) {
    const check = this.integrations.verifyPaymentWebhookSignature(provider, rawBody, signatureHeader);
    if (!check.valid) {
      throw new UnauthorizedException({ code: 'INVALID_WEBHOOK_SIGNATURE', message: check.reason });
    }

    const orderId =
      payload.orderId ||
      payload.payload?.payment?.entity?.order_id ||
      payload.data?.order?.order_id;
    const paymentId =
      payload.paymentId ||
      payload.payload?.payment?.entity?.id ||
      payload.data?.payment?.cf_payment_id;
    const rawStatus = (
      payload.status ||
      payload.payload?.payment?.entity?.status ||
      payload.data?.payment?.payment_status ||
      payload.event ||
      ''
    ).toLowerCase();

    if (!orderId) {
      throw new BadRequestException('Webhook missing orderId');
    }

    const payment = await this.prisma.payment.findFirst({
      where: { providerOrderId: orderId },
      include: { invoice: true },
    });
    if (!payment) {
      throw new NotFoundException('Payment order record not found');
    }

    if (rawStatus.includes('fail') || rawStatus.includes('cancelled') || rawStatus.includes('expired')) {
      if (payment.status !== PaymentStatus.CAPTURED) {
        await this.prisma.$transaction([
          this.prisma.payment.update({ where: { id: payment.id }, data: { status: PaymentStatus.FAILED } }),
          this.prisma.invoice.update({ where: { id: payment.invoiceId }, data: { status: 'FAILED' } }),
        ]);
      }
      return { processed: true, status: PaymentStatus.FAILED, paymentId: payment.id };
    }

    // Idempotent guard: already captured payments return cleanly without duplicating subscription grants
    if (payment.status === PaymentStatus.CAPTURED) {
      return { idempotent: true, status: payment.status };
    }

    await this.activatePaidSubscriptionTx(payment, paymentId);

    return { processed: true, paymentId: payment.id };
  }

  async promoteListing(user: AuthenticatedRequestUser, listingId: string, days = 14) {
    const listing = await this.prisma.propertyListing.findUnique({ where: { id: listingId } });
    if (!listing || listing.deletedAt) throw new NotFoundException('Listing not found');

    const isOwner = listing.createdByUserId === user.userId || listing.assignedToUserId === user.userId;
    const isOrgMember =
      Boolean(listing.organisationId) && user.activeOrganisation?.organisationId === listing.organisationId;
    if (!isOwner && !isOrgMember && !user.roles.includes(SystemRole.SUPER_ADMIN)) {
      throw new ForbiddenException('You are not authorized to promote this listing');
    }

    const orgId = listing.organisationId || user.activeOrganisation?.organisationId;
    const activeSub = await this.prisma.subscription.findFirst({
      where: {
        ...(orgId ? { organisationId: orgId } : { userId: user.userId }),
        status: { in: ['ACTIVE', 'TRIALING'] },
      },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    });

    const allowedCredits = activeSub?.plan.featuredCredits ?? 0;
    if (!activeSub || allowedCredits <= 0) {
      throw new BadRequestException({
        code: 'NO_PROMOTION_CREDITS',
        message: 'Current plan has no featured promotion credits remaining.',
      });
    }

    const activePromotedCount = await this.prisma.propertyListing.count({
      where: {
        ...(orgId ? { organisationId: orgId } : { createdByUserId: user.userId, organisationId: null }),
        isSponsored: true,
        sponsoredUntil: { gt: new Date() },
        deletedAt: null,
      },
    });
    if (activePromotedCount >= allowedCredits) {
      throw new ForbiddenException({
        code: 'PROMOTION_QUOTA_EXCEEDED',
        message: `All ${allowedCredits} featured promotion slots are currently in use.`,
      });
    }

    return this.prisma.propertyListing.update({
      where: { id: listingId },
      data: {
        isFeatured: true,
        isSponsored: true,
        sponsoredUntil: new Date(Date.now() + days * 86400000),
      },
    });
  }

  async createCampaign(
    user: AuthenticatedRequestUser,
    body: { name: string; placementType: string; budget: number; startsAt: string; endsAt: string; targetUrl: string },
  ) {
    return this.prisma.campaign.create({
      data: {
        organisationId: user.activeOrganisation?.organisationId ?? null,
        name: body.name,
        placementType: body.placementType,
        budget: body.budget,
        startsAt: new Date(body.startsAt),
        endsAt: new Date(body.endsAt),
        advertisements: {
          create: {
            title: body.name,
            targetUrl: body.targetUrl,
            slotCode: body.placementType,
          },
        },
      },
      include: { advertisements: true },
    });
  }

  async processRefund(adminUserId: string, paymentId: string, body: { amount: number; reason: string }) {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment) throw new NotFoundException('Payment not found');
    if (payment.status !== PaymentStatus.CAPTURED && payment.status !== PaymentStatus.PARTIALLY_REFUNDED) {
      throw new BadRequestException('Only captured payments can be refunded');
    }

    let providerRefundId: string | null = null;
    if (payment.provider === 'razorpay' && payment.providerPaymentId) {
      const gw = await this.integrations.createRazorpayRefund({
        providerPaymentId: payment.providerPaymentId,
        amountMajor: body.amount,
        reason: body.reason,
      });
      if (!gw.configured || !gw.ok) {
        throw new BadRequestException({ code: 'RAZORPAY_REFUND_FAILED', message: gw.message });
      }
      providerRefundId = gw.refundId;
    }

    const refund = await this.prisma.$transaction(async (tx) => {
      const created = await tx.refund.create({
        data: {
          paymentId,
          amount: body.amount,
          reason: body.reason,
          status: 'PROCESSED',
          providerRefundId,
          processedById: adminUserId,
        },
      });
      await tx.payment.update({
        where: { id: paymentId },
        data: {
          status:
            body.amount >= Number(payment.amount)
              ? PaymentStatus.REFUNDED
              : PaymentStatus.PARTIALLY_REFUNDED,
        },
      });
      return created;
    });
    await this.audit.log({
      actorUserId: adminUserId,
      action: 'PAYMENT_REFUNDED',
      resourceType: 'PAYMENT',
      resourceId: paymentId,
      metadata: { ...body, providerRefundId },
    });
    return refund;
  }

  async getAdminBillingOverview() {
    const [plans, invoices, campaigns] = await Promise.all([
      this.prisma.subscriptionPlan.findMany({ orderBy: { monthlyPrice: 'asc' } }),
      this.prisma.invoice.findMany({
        include: { payments: { include: { refunds: true } } },
        orderBy: { issuedAt: 'desc' },
        take: 60,
      }),
      this.prisma.campaign.findMany({
        include: { organisation: { select: { id: true, name: true } }, advertisements: true },
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
    ]);
    return { plans, invoices, campaigns };
  }

  async createPlan(body: {
    code: string;
    name: string;
    tier: SubscriptionPlanTier;
    description: string;
    monthlyPrice: number;
    annualPrice: number;
    maxActiveListings: number;
    monthlyLeadCredits: number;
    featuredCredits: number;
  }) {
    return this.prisma.subscriptionPlan.create({ data: body });
  }
}

@ApiTags('Subscriptions, Payments & Advertising')
@Controller()
export class CommercialController {
  constructor(private readonly commercial: CommercialService) {}

  @Public()
  @Get('subscriptions/plans')
  listPlans() {
    return this.commercial.listPlans();
  }

  @ApiBearerAuth()
  @Get('subscriptions/me')
  mySummary(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.commercial.getMyBillingSummary(user);
  }

  @ApiBearerAuth()
  @Post('subscriptions/checkout')
  checkout(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(checkoutSubscriptionSchema))
    body: ReturnType<typeof checkoutSubscriptionSchema.parse>,
  ) {
    return this.commercial.checkoutSubscription(user, {
      ...body,
      interval: body.interval as BillingInterval,
    });
  }

  @ApiBearerAuth()
  @Post('subscriptions/verify-payment')
  verifyCheckoutPayment(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(verifyRazorpayPaymentSchema))
    body: ReturnType<typeof verifyRazorpayPaymentSchema.parse>,
  ) {
    return this.commercial.verifyRazorpayCheckout(user, body);
  }

  @ApiBearerAuth()
  @Post('subscriptions/payment-failed')
  paymentFailed(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(paymentFailedSchema))
    body: ReturnType<typeof paymentFailedSchema.parse>,
  ) {
    return this.commercial.recordFailedCheckout(user, body);
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.SUPPORT_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_AUDIT_VIEW)
  @Get('admin/billing/overview')
  adminBillingOverview() {
    return this.commercial.getAdminBillingOverview();
  }

  @ApiBearerAuth()
  @Post('subscriptions/:id/cancel')
  cancel(@CurrentUser() user: AuthenticatedRequestUser, @Param('id') id: string) {
    return this.commercial.cancelSubscription(user, id);
  }

  @Public()
  @Post('payments/webhooks/:provider')
  webhook(
    @Param('provider') provider: 'razorpay' | 'cashfree',
    @Req() req: Request & { rawBody?: Buffer },
    @Headers('x-razorpay-signature') razorpaySig: string | undefined,
    @Headers('x-webhook-signature') cashfreeSig: string | undefined,
    @Body() body: { orderId?: string; paymentId?: string; status?: string },
  ) {
    const raw = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(body);
    return this.commercial.handlePaymentWebhook(
      provider,
      raw,
      provider === 'cashfree' ? cashfreeSig : razorpaySig,
      body,
    );
  }

  @ApiBearerAuth()
  @Post('promotions/listings/:listingId')
  promoteListing(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('listingId') listingId: string,
    @Body(new ZodValidationPipe(promoteListingSchema)) body: ReturnType<typeof promoteListingSchema.parse>,
  ) {
    return this.commercial.promoteListing(user, listingId, body.days);
  }

  @ApiBearerAuth()
  @Post('advertising/campaigns')
  createCampaign(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(createCampaignSchema)) body: ReturnType<typeof createCampaignSchema.parse>,
  ) {
    return this.commercial.createCampaign(user, body);
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_REFUND_PROCESS)
  @Post('payments/:paymentId/refund')
  refund(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('paymentId') paymentId: string,
    @Body(new ZodValidationPipe(processRefundSchema)) body: ReturnType<typeof processRefundSchema.parse>,
  ) {
    return this.commercial.processRefund(user.userId, paymentId, body);
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE)
  @Post('subscriptions/plans')
  createPlan(
    @Body(new ZodValidationPipe(createSubscriptionPlanSchema))
    body: ReturnType<typeof createSubscriptionPlanSchema.parse>,
  ) {
    return this.commercial.createPlan({
      ...body,
      tier: body.tier as SubscriptionPlanTier,
    });
  }
}

@Module({
  imports: [IntegrationsModule],
  controllers: [CommercialController],
  providers: [CommercialService],
  exports: [CommercialService],
})
export class CommercialModule {}
