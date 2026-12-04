import { z } from 'zod';
import {
  ConstructionStatus,
  LeadPriority,
  LeadStatus,
  PropertyCategory,
  PropertyTypeCode,
  SiteVisitStatus,
  UnitStatus,
} from '@aod/types';

export const createEnquirySchema = z.object({
  propertyListingId: z.string().uuid().optional().nullable(),
  projectId: z.string().uuid().optional().nullable(),
  unitId: z.string().uuid().optional().nullable(),
  targetOrganisationId: z.string().uuid().optional().nullable(),
  targetAgentUserId: z.string().uuid().optional().nullable(),
  enquiryType: z.enum(['ENQUIRY', 'CALLBACK', 'SITE_VISIT', 'WHATSAPP', 'BROCHURE']).default('ENQUIRY'),
  contactName: z.string().trim().min(2).max(120),
  contactEmail: z.string().trim().email(),
  contactPhone: z.string().trim().regex(/^\+?[1-9]\d{7,14}$/, 'Valid phone number required'),
  message: z.string().trim().min(5).max(2000),
  preferredVisitAt: z.string().datetime().optional().nullable(),
  consentAccepted: z.literal(true, {
    errorMap: () => ({ message: 'Consent is required before sharing contact details' }),
  }),
});

export const updateLeadSchema = z.object({
  status: z.nativeEnum(LeadStatus).optional(),
  priority: z.nativeEnum(LeadPriority).optional(),
  budgetMin: z.number().nonnegative().optional().nullable(),
  budgetMax: z.number().positive().optional().nullable(),
  preferredLocationsText: z.string().trim().max(300).optional().nullable(),
  requirementsSummary: z.string().trim().max(1500).optional().nullable(),
  nextFollowUpAt: z.string().datetime().optional().nullable(),
});

export const assignLeadSchema = z.object({
  assignedToUserId: z.string().uuid(),
  reason: z.string().trim().max(300).optional(),
});

export const createLeadNoteSchema = z.object({
  body: z.string().trim().min(1).max(3000),
  isPrivate: z.boolean().default(true),
});

export const createLeadTaskSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(1000).optional(),
  dueAt: z.string().datetime(),
});

export const updateSiteVisitSchema = z.object({
  status: z.nativeEnum(SiteVisitStatus),
  scheduledAt: z.string().datetime().optional(),
  notes: z.string().trim().max(1000).optional(),
});

export const createUnitReservationSchema = z.object({
  unitId: z.string().uuid(),
  buyerName: z.string().trim().min(2).max(120),
  buyerEmail: z.string().trim().email(),
  buyerPhone: z.string().trim().regex(/^\+?[1-9]\d{7,14}$/),
  tokenAmount: z.number().nonnegative().default(0),
  notes: z.string().trim().max(1000).optional(),
});

export const transitionUnitStatusSchema = z.object({
  toStatus: z.nativeEnum(UnitStatus),
  reason: z.string().trim().min(3).max(500),
});

export const createReportSchema = z.object({
  targetType: z.enum(['PROPERTY', 'PROJECT', 'AGENT', 'AGENCY', 'REVIEW']),
  targetId: z.string().uuid(),
  reasonCategory: z.enum([
    'INCORRECT_PRICE',
    'SOLD_OR_UNAVAILABLE',
    'DUPLICATE_LISTING',
    'MISLEADING_PHOTOS',
    'FRAUD_OR_SCAM',
    'ABUSIVE_CONTENT',
    'OTHER',
  ]),
  details: z.string().trim().min(10).max(2000),
});

export type CreateEnquiryInput = z.infer<typeof createEnquirySchema>;
export type UpdateLeadInput = z.infer<typeof updateLeadSchema>;
export type CreateUnitReservationInput = z.infer<typeof createUnitReservationSchema>;
export type TransitionUnitStatusInput = z.infer<typeof transitionUnitStatusSchema>;

export const sendMessageSchema = z.object({
  body: z.string().trim().min(1, 'Message cannot be empty').max(4000),
});

export const createReviewSchema = z.object({
  agentUserId: z.string().uuid().optional().nullable(),
  organisationId: z.string().uuid().optional().nullable(),
  rating: z.coerce.number().int().min(1).max(5),
  title: z.string().trim().min(2).max(160),
  body: z.string().trim().min(5).max(3000),
});

export const createProjectSchema = z.object({
  name: z.string().trim().min(2).max(160),
  category: z.nativeEnum(PropertyCategory),
  cityId: z.string().uuid(),
  localityId: z.string().uuid(),
  addressLine: z.string().trim().min(4).max(300),
  description: z.string().trim().min(10).max(8000),
  reraNumber: z.string().trim().max(80).optional(),
  constructionStatus: z.nativeEnum(ConstructionStatus).optional(),
  minPrice: z.number().nonnegative().optional(),
  maxPrice: z.number().positive().optional(),
  highlights: z.array(z.string().trim().max(200)).max(25).optional(),
  amenities: z.array(z.string().trim().max(100)).max(50).optional(),
});

export const createProjectPhaseSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phaseCode: z.string().trim().min(1).max(40),
  reraNumber: z.string().trim().max(80).optional(),
});

export const createProjectBuildingSchema = z.object({
  name: z.string().trim().min(1).max(120),
  code: z.string().trim().min(1).max(40),
  totalFloors: z.number().int().min(1).max(200),
});

export const createFloorAndUnitsSchema = z.object({
  floorNumber: z.number().int().min(-5).max(200),
  label: z.string().trim().min(1).max(60),
  unitType: z.object({
    name: z.string().trim().min(1).max(120),
    bhkConfig: z.string().trim().min(1).max(40),
    bedrooms: z.number().int().min(0).max(30),
    bathrooms: z.number().int().min(0).max(30),
    carpetAreaSqFt: z.number().positive(),
    builtUpAreaSqFt: z.number().positive(),
    basePrice: z.number().positive(),
  }),
  unitNumbers: z.array(z.string().trim().min(1).max(30)).min(1).max(100),
});

export const registerChannelPartnerSchema = z.object({
  agencyOrganisationId: z.string().uuid(),
  commissionPct: z.number().min(0).max(25),
  approvalStatus: z.enum(['PENDING', 'APPROVED', 'SUSPENDED']).optional(),
});

export const addManagedPropertySchema = z.object({
  propertyId: z.string().uuid().optional(),
  ownerName: z.string().trim().min(2).max(120),
  ownerEmail: z.string().trim().email(),
  managementFeePct: z.number().min(0).max(50).optional(),
  addressLine: z.string().trim().min(4).max(300).optional(),
  postalCode: z.string().trim().min(4).max(16).optional(),
  stateId: z.string().uuid().optional(),
  cityId: z.string().uuid().optional(),
  localityId: z.string().uuid().optional(),
  propertyType: z.nativeEnum(PropertyTypeCode).optional(),
  category: z.nativeEnum(PropertyCategory).optional(),
});

export const createRentalAgreementSchema = z.object({
  tenantName: z.string().trim().min(2).max(120),
  tenantEmail: z.string().trim().email(),
  tenantPhone: z.string().trim().regex(/^\+?[1-9]\d{7,14}$/, 'Valid E.164 phone number required'),
  startDate: z.string().min(8).max(40),
  endDate: z.string().min(8).max(40),
  monthlyRent: z.number().positive(),
  securityDeposit: z.number().nonnegative(),
});

export const recordRentPaymentSchema = z.object({
  paidAmount: z.number().positive(),
  paymentMethod: z.string().trim().min(2).max(60),
  referenceNumber: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const createMaintenanceSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().min(5).max(2000),
  reportedByName: z.string().trim().min(2).max(120),
});

export const updateMaintenanceStatusSchema = z.object({
  status: z.enum(['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']),
});

export const createServiceEnquirySchema = z.object({
  contactName: z.string().trim().min(2).max(120),
  contactPhone: z.string().trim().regex(/^\+?[1-9]\d{7,14}$/, 'Valid E.164 phone number required'),
  notes: z.string().trim().min(3).max(2000),
});
