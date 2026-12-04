import {
  FacingDirection,
  FurnishingStatus,
  ListingPurpose,
  PropertyCategory,
  PropertyTypeCode,
} from '@aod/types';
import { z } from 'zod';

const safeCoreMediaUrl = z
  .string()
  .trim()
  .max(1000)
  .refine(
    (val) =>
      val.startsWith('/api/v1/integrations/storage/') ||
      val.startsWith('http://localhost:') ||
      val.startsWith('https://'),
    { message: 'URL must use a safe internal storage or HTTPS URL' },
  );

const safeCoreObjectKey = (prefix: string) =>
  z
    .string()
    .trim()
    .min(5)
    .max(300)
    .refine(
      (k) => k.startsWith(prefix) && !k.includes('..') && !k.includes('\\'),
      { message: `Object key must reside under ${prefix} without traversal segments` },
    );

export const registerUnifiedAgentSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120),
    email: z.string().trim().toLowerCase().email().max(180),
    phone: z.string().trim().min(8).max(20).optional(),
    password: z
      .string()
      .min(8)
      .max(128)
      .regex(/[A-Za-z]/, 'Password must include a letter')
      .regex(/[0-9]/, 'Password must include a digit'),
    primaryCityId: z.string().uuid().optional(),
    reraRegistrationNumber: z.string().trim().min(3).max(80).optional(),
    reraStateCode: z.string().trim().min(2).max(20).optional(),
    licenseNumber: z.string().trim().min(2).max(80).optional(),
    experienceYears: z.coerce.number().int().min(0).max(80).default(0),
    specialisations: z.array(z.string().trim().min(2).max(60)).max(15).default([]),
    languages: z.array(z.string().trim().min(2).max(40)).max(10).default([]),
  })
  .strict();

export const agentServiceAreaItemSchema = z
  .object({
    cityId: z.string().uuid(),
    localityId: z.string().uuid().optional(),
    isPrimary: z.boolean().default(false),
  })
  .strict();

export const updateCoreAgentProfileSchema = z
  .object({
    displayName: z.string().trim().min(2).max(120).optional(),
    bio: z.string().trim().max(2000).optional(),
    avatarUrl: safeCoreMediaUrl.optional(),
    primaryCityId: z.string().uuid().optional(),
    licenseNumber: z.string().trim().min(2).max(80).optional(),
    reraRegistrationNumber: z.string().trim().min(3).max(80).optional(),
    reraStateCode: z.string().trim().min(2).max(20).optional(),
    experienceYears: z.coerce.number().int().min(0).max(80).optional(),
    specialisations: z.array(z.string().trim().min(2).max(60)).max(15).optional(),
    languages: z.array(z.string().trim().min(2).max(40)).max(10).optional(),
    isNetworkDirectoryVisible: z.boolean().optional(),
    showCompanyNamePublicly: z.boolean().optional(),
    preferredContactChannel: z.enum(['IN_APP', 'EMAIL', 'PHONE']).optional(),
    serviceAreas: z.array(agentServiceAreaItemSchema).max(25).optional(),
  })
  .strict();

export const agentVerificationPresignSchema = z
  .object({
    documentType: z.enum(['RERA_CERTIFICATE', 'GOVERNMENT_ID', 'AVATAR']),
    fileName: z.string().trim().min(3).max(180),
    contentType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
    sizeBytes: z.coerce.number().int().positive().max(25 * 1024 * 1024),
  })
  .strict();

export const submitAgentVerificationSchema = z
  .object({
    reraRegistrationNumber: z.string().trim().min(3).max(80).optional(),
    reraStateCode: z.string().trim().min(2).max(20).optional(),
    licenseNumber: z.string().trim().min(2).max(80).optional(),
    reraCertificateObjectKey: safeCoreObjectKey('verification/').optional(),
    reraCertificateFileName: z.string().trim().min(3).max(180).optional(),
    governmentIdObjectKey: safeCoreObjectKey('verification/').optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine(
    (v) =>
      Boolean(v.reraRegistrationNumber || v.licenseNumber || v.reraCertificateObjectKey || v.governmentIdObjectKey),
    { message: 'Provide RERA/license details or at least one verification document' },
  );

export const agentDirectoryQuerySchema = z
  .object({
    stateId: z.string().uuid().optional(),
    cityId: z.string().uuid().optional(),
    search: z.string().trim().max(100).optional(),
    verifiedOnly: z.coerce.boolean().default(true),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const updateCoreNotificationPrefsSchema = z
  .object({
    inAppEnabled: z.boolean().optional(),
    emailEnabled: z.boolean().optional(),
    smsEnabled: z.boolean().optional(),
    whatsappEnabled: z.boolean().optional(),
  })
  .strict();

export const createCoreInventorySchema = z
  .object({
    title: z.string().trim().min(5).max(180),
    summary: z.string().trim().min(15).max(4000),
    category: z.nativeEnum(PropertyCategory),
    propertyType: z.nativeEnum(PropertyTypeCode),
    purpose: z.nativeEnum(ListingPurpose),
    stateId: z.string().uuid(),
    cityId: z.string().uuid(),
    localityId: z.string().uuid(),
    askingPrice: z.coerce.number().positive().max(10_000_000_000),
    currency: z.string().trim().min(3).max(5).default('INR'),
    bedrooms: z.coerce.number().int().min(0).max(50).optional(),
    bathrooms: z.coerce.number().int().min(0).max(50).optional(),
    builtUpAreaSqFt: z.coerce.number().positive().max(10_000_000).optional(),
    carpetAreaSqFt: z.coerce.number().positive().max(10_000_000).optional(),
    plotAreaSqFt: z.coerce.number().positive().max(50_000_000).optional(),
    facing: z.nativeEnum(FacingDirection).optional(),
    furnishing: z.nativeEnum(FurnishingStatus).optional(),
    possessionTimeline: z.string().trim().max(120).optional(),
    commissionExpectationPct: z.coerce.number().min(0).max(25).optional(),
    connectivityHighlights: z.array(z.string().trim().min(2).max(120)).max(12).default([]),
    exactAddressLine: z.string().trim().min(5).max(300),
    landmark: z.string().trim().max(150).optional(),
    postalCode: z.string().trim().max(20).optional(),
    unitNumberOrPlotCode: z.string().trim().max(60).optional(),
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    nearbyConnectivityJson: z
      .array(
        z
          .object({
            name: z.string().trim().min(2).max(120),
            category: z.string().trim().min(2).max(50),
            distanceKm: z.coerce.number().min(0).max(100),
          })
          .strict(),
      )
      .max(15)
      .optional(),
    sellerReferenceLabel: z.string().trim().max(100).optional(),
    sellerClientName: z.string().trim().max(120).optional(),
    sellerClientPhone: z.string().trim().max(25).optional(),
    sellerClientEmail: z.string().trim().email().max(180).optional(),
    ownerAuthorizationNote: z.string().trim().max(1000).optional(),
  })
  .strict();

export const updateCoreInventorySchema = createCoreInventorySchema.partial().strict();

export const updateCoreInventoryStatusSchema = z
  .object({
    status: z.enum([
      'DRAFT',
      'PENDING_REVIEW',
      'OPEN_FOR_MATCHING',
      'PAUSED',
      'SOLD',
      'UNAVAILABLE',
      'INACTIVE',
      'ARCHIVED',
    ]),
    reason: z.string().trim().max(400).optional(),
  })
  .strict();

export const coreInventoryPresignSchema = z
  .object({
    kind: z.enum(['MEDIA', 'DOCUMENT']),
    fileName: z.string().trim().min(3).max(180),
    contentType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'application/pdf']),
    sizeBytes: z.coerce.number().int().positive().max(25 * 1024 * 1024),
  })
  .strict();

export const attachCoreInventoryMediaSchema = z
  .object({
    mediaType: z.enum(['IMAGE', 'VIDEO', 'FLOOR_PLAN']).default('IMAGE'),
    objectKey: safeCoreObjectKey('core-inventory/'),
    url: safeCoreMediaUrl,
    caption: z.string().trim().max(200).optional(),
    isRedactedForStage1: z.boolean().default(true),
    sortOrder: z.coerce.number().int().min(0).max(100).default(0),
  })
  .strict();

export const attachCoreInventoryDocSchema = z
  .object({
    documentType: z.enum(['OWNERSHIP_PROOF', 'RERA_DOC', 'FLOOR_PLAN_PDF', 'TAX_RECEIPT', 'OTHER']),
    fileName: z.string().trim().min(3).max(180),
    objectKey: safeCoreObjectKey('core-inventory/'),
    contentType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
    sizeBytes: z.coerce.number().int().positive().max(25 * 1024 * 1024),
  })
  .strict();

export const createCoreRequirementSchema = z
  .object({
    title: z.string().trim().min(5).max(180),
    summary: z.string().trim().min(15).max(4000),
    category: z.nativeEnum(PropertyCategory),
    propertyType: z.nativeEnum(PropertyTypeCode),
    purpose: z.nativeEnum(ListingPurpose),
    cityId: z.string().uuid(),
    preferredLocalityIds: z.array(z.string().uuid()).min(1).max(15),
    budgetMin: z.coerce.number().positive().max(10_000_000_000),
    budgetMax: z.coerce.number().positive().max(10_000_000_000),
    currency: z.string().trim().min(3).max(5).default('INR'),
    minAreaSqFt: z.coerce.number().positive().max(10_000_000).optional(),
    maxAreaSqFt: z.coerce.number().positive().max(10_000_000).optional(),
    minBedrooms: z.coerce.number().int().min(0).max(50).optional(),
    preferredFacing: z.nativeEnum(FacingDirection).optional(),
    furnishingPreference: z.nativeEnum(FurnishingStatus).optional(),
    urgencyLabel: z.string().trim().max(80).optional(),
    additionalPreferences: z.string().trim().max(2000).optional(),
    buyerClientName: z.string().trim().max(120).optional(),
    buyerClientPhone: z.string().trim().max(25).optional(),
    buyerClientEmail: z.string().trim().email().max(180).optional(),
    buyerFundingNote: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine((v) => v.budgetMax >= v.budgetMin, {
    message: 'budgetMax must be greater than or equal to budgetMin',
  });

export const updateCoreRequirementSchema = z
  .object({
    title: z.string().trim().min(5).max(180).optional(),
    summary: z.string().trim().min(15).max(4000).optional(),
    category: z.nativeEnum(PropertyCategory).optional(),
    propertyType: z.nativeEnum(PropertyTypeCode).optional(),
    purpose: z.nativeEnum(ListingPurpose).optional(),
    cityId: z.string().uuid().optional(),
    preferredLocalityIds: z.array(z.string().uuid()).min(1).max(15).optional(),
    budgetMin: z.coerce.number().positive().max(10_000_000_000).optional(),
    budgetMax: z.coerce.number().positive().max(10_000_000_000).optional(),
    minAreaSqFt: z.coerce.number().positive().max(10_000_000).optional(),
    maxAreaSqFt: z.coerce.number().positive().max(10_000_000).optional(),
    minBedrooms: z.coerce.number().int().min(0).max(50).optional(),
    preferredFacing: z.nativeEnum(FacingDirection).optional(),
    furnishingPreference: z.nativeEnum(FurnishingStatus).optional(),
    urgencyLabel: z.string().trim().max(80).optional(),
    additionalPreferences: z.string().trim().max(2000).optional(),
    buyerClientName: z.string().trim().max(120).optional(),
    buyerClientPhone: z.string().trim().max(25).optional(),
    buyerClientEmail: z.string().trim().email().max(180).optional(),
    buyerFundingNote: z.string().trim().max(1000).optional(),
  })
  .strict();

export const updateCoreRequirementStatusSchema = z
  .object({
    status: z.enum(['DRAFT', 'OPEN_FOR_MATCHING', 'PAUSED', 'FULFILLED', 'CLOSED', 'INACTIVE', 'ARCHIVED']),
    reason: z.string().trim().max(400).optional(),
  })
  .strict();

export const requestCoreCollaborationSchema = z
  .object({
    inventoryId: z.string().uuid(),
    requirementId: z.string().uuid(),
    note: z.string().trim().max(600).optional(),
  })
  .strict();

export const respondCoreCollaborationSchema = z
  .object({
    decision: z.enum(['ACCEPT', 'DECLINE']),
    note: z.string().trim().max(600).optional(),
  })
  .strict();

export const sendCoreMessageSchema = z
  .object({
    body: z.string().trim().min(1).max(2000),
  })
  .strict();

export const adminReviewCoreAgentSchema = z
  .object({
    decision: z.enum(['APPROVE', 'REJECT', 'REQUEST_CHANGES', 'UNDER_REVIEW']),
    verificationStatus: z.enum(['VERIFIED', 'REJECTED', 'UNDER_REVIEW', 'PENDING']).optional(),
    notes: z.string().trim().min(3).max(1000),
  })
  .strict();

export const adminCoreAccountStatusSchema = z
  .object({
    accountStatus: z.enum(['ACTIVE', 'SUSPENDED', 'PENDING']),
    reason: z.string().trim().min(3).max(600),
  })
  .strict();

export const adminVerifyCoreInventorySchema = z
  .object({
    decision: z.enum(['VERIFY_AND_OPEN', 'PAUSE', 'REJECT', 'ARCHIVE']),
    notes: z.string().trim().min(3).max(600),
  })
  .strict();

export const requestStage3UnlockSchema = z
  .object({
    confirmationNote: z.string().trim().max(500).optional(),
  })
  .strict();

export const cancelCoreMatchSchema = z
  .object({
    reason: z.string().trim().max(400).optional(),
  })
  .strict();

export const decideStage3AccessRequestSchema = z
  .object({
    decision: z.enum(['APPROVE', 'REJECT']),
    decisionNote: z.string().trim().min(3).max(600),
  })
  .strict();
