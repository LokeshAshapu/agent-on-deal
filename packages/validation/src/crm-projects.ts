import { z } from 'zod';
import { LeadPriority, LeadStatus, SiteVisitStatus, UnitStatus } from '@aod/types';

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
