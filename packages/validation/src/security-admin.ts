import { z } from 'zod';
import {
  BillingInterval,
  CmsPublishStatus,
  ListingStatus,
  OrganisationType,
  PERMISSIONS,
  SubscriptionPlanTier,
  VerificationStatus,
} from '@aod/types';

export const ORG_ALLOWED_MEMBER_ROLES = [
  'AGENCY_OWNER',
  'AGENCY_MANAGER',
  'AGENCY_AGENT',
  'INDEPENDENT_AGENT',
  'DEVELOPER',
  'DEVELOPER_SALES_REP',
  'PROPERTY_MANAGER_ORG',
  'PROPERTY_MANAGER_STAFF',
] as const;

export const PLATFORM_ONLY_PERMISSION_PREFIXES = ['admin:', 'verification:'] as const;
export const PLATFORM_ONLY_PERMISSIONS_LIST = [
  PERMISSIONS.LISTING_MODERATE_PLATFORM,
  PERMISSIONS.VERIFICATION_REVIEW,
  PERMISSIONS.ADMIN_USERS_MANAGE,
  PERMISSIONS.ADMIN_CMS_MANAGE,
  PERMISSIONS.ADMIN_AUDIT_VIEW,
  PERMISSIONS.ADMIN_ENQUIRY_OVERSIGHT,
  PERMISSIONS.ADMIN_REFUND_PROCESS,
  PERMISSIONS.ADMIN_SETTINGS_MANAGE,
] as const;

export const ORG_ALLOWED_PERMISSIONS = Object.values(PERMISSIONS).filter(
  (p) => !PLATFORM_ONLY_PERMISSIONS_LIST.includes(p as (typeof PLATFORM_ONLY_PERMISSIONS_LIST)[number]),
);

const orgPermissionSchema = z
  .string()
  .refine((val) => (ORG_ALLOWED_PERMISSIONS as readonly string[]).includes(val), {
    message: 'Permission is not valid for organisation membership',
  });

export const createOrganisationSchema = z.object({
  name: z.string().trim().min(2).max(160),
  type: z.nativeEnum(OrganisationType),
  tagline: z.string().trim().max(240).optional(),
  description: z.string().trim().max(3000).optional(),
  email: z.string().trim().email().optional().or(z.literal('')),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[1-9]\d{7,14}$/, 'Use E.164 phone format')
    .optional()
    .or(z.literal('')),
  reraNumber: z.string().trim().max(80).optional(),
  gstNumber: z.string().trim().max(32).optional(),
  cityId: z.string().uuid().optional(),
});

export const createBranchSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(40),
  cityId: z.string().uuid().optional(),
  addressLine: z.string().trim().max(300).optional(),
  phone: z.string().trim().max(32).optional(),
  isHeadOffice: z.boolean().optional(),
});

export const createTeamSchema = z.object({
  name: z.string().trim().min(2).max(120),
  branchId: z.string().uuid().optional(),
  description: z.string().trim().max(500).optional(),
});

export const inviteOrgMemberSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  memberRole: z.enum(ORG_ALLOWED_MEMBER_ROLES),
  permissions: z.array(orgPermissionSchema).max(30),
  branchId: z.string().uuid().optional(),
});

export const updateOrgMemberSchema = z.object({
  memberRole: z.enum(ORG_ALLOWED_MEMBER_ROLES).optional(),
  permissions: z.array(orgPermissionSchema).max(30).optional(),
  status: z.enum(['INVITED', 'ACTIVE', 'SUSPENDED', 'REMOVED']).optional(),
  branchId: z.string().uuid().nullable().optional(),
});

export const presignMediaSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'video/mp4']),
  sizeBytes: z.number().int().positive().max(25 * 1024 * 1024),
  isPrivate: z.boolean().optional(),
});

export const attachMediaSchema = z.object({
  objectKey: z.string().trim().min(3).max(400),
  url: z.string().trim().min(1).max(1000),
  mediaType: z.enum(['IMAGE', 'VIDEO', 'FLOOR_PLAN', 'BROCHURE']).optional(),
  isCover: z.boolean().optional(),
  altText: z.string().trim().max(240).optional(),
});

export const attachDocumentSchema = z.object({
  objectKey: z.string().trim().min(3).max(400),
  title: z.string().trim().min(2).max(180),
  docType: z.string().trim().min(2).max(80),
  isPrivate: z.boolean().optional(),
  mimeType: z.string().trim().max(120).optional(),
  sizeBytes: z.number().int().positive().max(25 * 1024 * 1024).optional(),
});

export const createSubscriptionPlanSchema = z.object({
  code: z.string().trim().min(2).max(60),
  name: z.string().trim().min(2).max(120),
  tier: z.nativeEnum(SubscriptionPlanTier),
  description: z.string().trim().min(4).max(1000),
  monthlyPrice: z.number().nonnegative(),
  annualPrice: z.number().nonnegative(),
  maxActiveListings: z.number().int().min(0),
  monthlyLeadCredits: z.number().int().min(0),
  featuredCredits: z.number().int().min(0),
});

export const checkoutSubscriptionSchema = z.object({
  planId: z.string().uuid(),
  interval: z.nativeEnum(BillingInterval),
  couponCode: z.string().trim().max(60).optional(),
  gstin: z.string().trim().max(32).optional(),
});

export const verifyRazorpayPaymentSchema = z.object({
  razorpayOrderId: z.string().trim().min(4).max(160),
  razorpayPaymentId: z.string().trim().min(4).max(160),
  razorpaySignature: z.string().trim().min(8).max(300),
});

export const paymentFailedSchema = z.object({
  providerOrderId: z.string().trim().min(4).max(160),
  reason: z.string().trim().max(500).optional(),
});

export const promoteListingSchema = z.object({
  days: z.number().int().min(1).max(180).optional(),
});

export const createCampaignSchema = z.object({
  name: z.string().trim().min(2).max(160),
  placementType: z.string().trim().min(2).max(80),
  budget: z.number().positive(),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  targetUrl: z
    .string()
    .trim()
    .url()
    .refine((u) => /^https?:\/\//i.test(u), 'Target URL must use http or https'),
});

export const processRefundSchema = z.object({
  amount: z.number().positive(),
  reason: z.string().trim().min(3).max(500),
});

export const presignVerificationUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  sizeBytes: z.number().int().positive().max(25 * 1024 * 1024),
});

export const submitVerificationCaseSchema = z.object({
  subjectType: z.enum(['AGENT', 'ORGANISATION', 'LISTING', 'RERA']),
  organisationId: z.string().uuid().optional(),
  propertyListingId: z.string().uuid().optional(),
  docType: z.string().trim().min(2).max(80),
  objectKey: z.string().trim().min(3).max(400),
  fileName: z.string().trim().min(1).max(200),
});

export const reviewVerificationCaseSchema = z.object({
  status: z.nativeEnum(VerificationStatus),
  reviewNotes: z.string().trim().min(2).max(2000),
});

export const updateUserStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'PENDING_VERIFICATION', 'SUSPENDED', 'DEACTIVATED']),
  reason: z.string().trim().min(2).max(1000),
});

export const moderateEntitySchema = z.object({
  action: z.nativeEnum(ListingStatus),
  reason: z.string().trim().min(2).max(2000),
  isFeatured: z.boolean().optional(),
});

export const resolveReportSchema = z.object({
  status: z.string().trim().min(2).max(60),
  resolutionNote: z.string().trim().min(2).max(2000),
});

export const upsertBlogSchema = z.object({
  slug: z.string().trim().min(2).max(160),
  title: z.string().trim().min(3).max(200),
  excerpt: z.string().trim().min(10).max(500),
  body: z.string().trim().min(20).max(50000),
  category: z.string().trim().min(2).max(80),
  status: z.nativeEnum(CmsPublishStatus),
});

export const upsertCmsSectionSchema = z.object({
  title: z.string().trim().min(2).max(200),
  subtitle: z.string().trim().max(500).optional(),
  status: z.nativeEnum(CmsPublishStatus),
  payloadJson: z.record(z.unknown()),
});

export const createSupportTicketSchema = z.object({
  category: z.string().trim().min(2).max(80),
  subject: z.string().trim().min(3).max(200),
  description: z.string().trim().min(5).max(5000),
});

export const updateSupportTicketSchema = z.object({
  status: z.enum(['OPEN', 'IN_PROGRESS', 'ESCALATED', 'RESOLVED', 'CLOSED']),
  resolution: z.string().trim().max(3000).optional(),
});

export const createSiteVisitSchema = z.object({
  leadId: z.string().uuid().optional(),
  propertyListingId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  scheduledAt: z.string().datetime(),
  notes: z.string().trim().max(1000).optional(),
});

export const updateIntegrationSettingSchema = z.object({
  category: z.string().trim().min(2).max(60),
  provider: z.string().trim().min(2).max(60),
  isEnabled: z.boolean(),
});
