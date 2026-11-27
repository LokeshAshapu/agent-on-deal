import { z } from 'zod';
import {
  AgentOnboardingTrack,
  ListingPurpose,
  PropertyCategory,
  PropertyTypeCode,
  TrainingMediaType,
} from '@aod/types';

export const selectOnboardingTrackSchema = z.object({
  track: z.nativeEnum(AgentOnboardingTrack),
  requiresReraRegistration: z.boolean().default(true),
  yearsExperienceDeclared: z.number().int().min(0).max(60).default(0),
  reraRegistrationNumber: z.string().trim().max(80).optional().nullable(),
  reraStateCode: z.string().trim().max(20).optional().nullable(),
  serviceCityIds: z.array(z.string().uuid()).max(20).default([]),
  serviceLocalityIds: z.array(z.string().uuid()).max(50).default([]),
  bio: z.string().trim().max(2000).optional().nullable(),
});

export const submitReraCertificateSchema = z.object({
  reraRegistrationNumber: z.string().trim().min(4, 'Valid RERA registration number required').max(80),
  reraStateCode: z.string().trim().min(2).max(20),
  reraCertificateObjectKey: z.string().trim().min(5).max(400),
  reraCertificateFileName: z.string().trim().min(1).max(200),
});

export const trainingQuestionSchema = z.object({
  id: z.string().trim().min(1).max(40),
  prompt: z.string().trim().min(5).max(500),
  options: z.array(z.string().trim().min(1).max(240)).min(2).max(6),
  correctOptionIndex: z.number().int().min(0).max(5),
});

export const createTrainingModuleSchema = z.object({
  code: z.string().trim().min(3).max(60),
  title: z.string().trim().min(4).max(180),
  description: z.string().trim().min(10).max(1500),
  mediaType: z.nativeEnum(TrainingMediaType).default(TrainingMediaType.AUDIO_PODCAST),
  mediaUrl: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .refine((u) => /^https?:\/\//i.test(u) || u.startsWith('/'), 'Use http(s) or relative media URL'),
  studyNotes: z.string().trim().min(10).max(10000),
  durationMinutes: z.number().int().min(1).max(240).default(15),
  applicableTracks: z
    .array(z.nativeEnum(AgentOnboardingTrack))
    .min(1)
    .default([
      AgentOnboardingTrack.NEW_NO_RERA,
      AgentOnboardingTrack.EXPERIENCED_NO_RERA,
      AgentOnboardingTrack.EXPERIENCED_RERA,
    ]),
  sortOrder: z.number().int().min(0).max(1000).default(0),
  isRequired: z.boolean().default(true),
  passingScorePct: z.number().int().min(40).max(100).default(70),
  questions: z.array(trainingQuestionSchema).min(1).max(30),
});

export const submitAssessmentSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().trim().min(1),
        selectedOptionIndex: z.number().int().min(0).max(10),
      }),
    )
    .min(1)
    .max(50),
});

export const assignMentorSchema = z.object({
  menteeUserId: z.string().uuid(),
  mentorUserId: z.string().uuid(),
  notes: z.string().trim().max(1000).optional(),
});

export const reviewAgentReraSchema = z.object({
  status: z.enum(['VERIFIED', 'REJECTED']),
  reviewNotes: z.string().trim().min(2).max(2000),
  requiresReraRegistration: z.boolean().optional(),
  legalExemptReason: z.string().trim().max(500).optional(),
});

export const toggleSeniorMentorSchema = z.object({
  isApprovedSeniorMentor: z.boolean(),
  maxMenteeCapacity: z.number().int().min(1).max(25).default(5),
});

export const submitAssistedDealSchema = z.object({
  summary: z.string().trim().min(10, 'Provide concise summary of mentored deal assistance').max(1500),
  dealCollaborationId: z.string().uuid().optional(),
  propertyListingId: z.string().uuid().optional(),
  buyerRequirementId: z.string().uuid().optional(),
});

export const reviewAssistedDealSchema = z.object({
  approved: z.boolean(),
  notes: z.string().trim().max(1000).optional(),
});

// Stage 3: Agent Property Enquiries & Buyer/Tenant Requirements
export const propertyChecklistItemSchema = z.object({
  key: z.string().trim().min(1).max(80),
  label: z.string().trim().min(2).max(200),
  required: z.boolean().default(true),
  completed: z.boolean().default(false),
  docStatus: z.enum(['AVAILABLE', 'MISSING', 'IN_PROGRESS']).default('AVAILABLE'),
  missingDocGuidance: z.string().trim().max(1000).optional().nullable(),
  targetAcquisitionDate: z.string().trim().max(40).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const submitAgentPropertyEnquirySchema = z.object({
  existingListingId: z.string().uuid().optional(),
  title: z.string().trim().min(8).max(180).optional(),
  description: z.string().trim().min(20).max(8000).optional(),
  category: z.nativeEnum(PropertyCategory).default(PropertyCategory.RESIDENTIAL),
  propertyType: z.nativeEnum(PropertyTypeCode).default(PropertyTypeCode.APARTMENT),
  purpose: z.nativeEnum(ListingPurpose).default(ListingPurpose.RESALE),
  stateId: z.string().uuid().optional(),
  cityId: z.string().uuid().optional(),
  localityId: z.string().uuid().optional(),
  addressLine: z.string().trim().min(5).max(300).optional(),
  postalCode: z.string().trim().min(4).max(16).optional(),
  price: z.number().positive().optional(),
  bedrooms: z.number().int().min(0).max(30).optional().nullable(),
  bathrooms: z.number().int().min(0).max(30).optional().nullable(),
  builtUpAreaSqFt: z.number().positive().optional().nullable(),
  sellerName: z.string().trim().min(2, 'Seller contact name required').max(120),
  sellerPhone: z.string().trim().regex(/^\+?[1-9]\d{7,14}$/, 'Valid E.164 seller phone required'),
  sellerWhatsapp: z.string().trim().max(24).optional().nullable(),
  sellerEmail: z.string().trim().email().optional().or(z.literal('')).nullable(),
  sellerOwnershipNote: z.string().trim().max(1000).optional().nullable(),
  checklistTemplateCode: z.string().trim().min(2).max(80).default('GENERAL_RESIDENTIAL'),
  checklistItems: z.array(propertyChecklistItemSchema).min(1).max(30),
  missingDocsAdviceSummary: z.string().trim().max(2000).optional().nullable(),
  expectedDocCompletionDate: z.string().trim().max(40).optional().nullable(),
  commissionMandateAccepted: z.literal(true, {
    errorMap: () => ({ message: 'Seller commission mandate confirmation is required' }),
  }),
  commissionMandateTermsText: z.string().trim().min(10).max(2000),
  commissionMandateDocKey: z.string().trim().max(400).optional().nullable(),
  disclaimerAccepted: z.literal(true, {
    errorMap: () => ({ message: 'Platform disclaimers acknowledgment is required' }),
  }),
});

export const genuinityCheckItemSchema = z.object({
  key: z.string().trim().min(1).max(80),
  label: z.string().trim().min(2).max(200),
  passed: z.boolean(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const submitBuyerRequirementSchema = z.object({
  buyerName: z.string().trim().min(2, 'Buyer/tenant contact name required').max(120),
  buyerPhone: z.string().trim().regex(/^\+?[1-9]\d{7,14}$/, 'Valid E.164 buyer/tenant phone required'),
  buyerWhatsapp: z.string().trim().max(24).optional().nullable(),
  buyerEmail: z.string().trim().email().optional().or(z.literal('')).nullable(),
  purpose: z.nativeEnum(ListingPurpose).default(ListingPurpose.BUY),
  propertyCategory: z.nativeEnum(PropertyCategory).default(PropertyCategory.RESIDENTIAL),
  preferredPropertyTypes: z.array(z.nativeEnum(PropertyTypeCode)).min(1).max(10),
  cityId: z.string().uuid(),
  preferredLocalityIds: z.array(z.string().uuid()).min(1, 'Select at least one preferred locality').max(20),
  budgetMin: z.number().nonnegative(),
  budgetMax: z.number().positive('Maximum budget must be positive'),
  currency: z.string().trim().length(3).default('INR'),
  minAreaSqFt: z.number().positive().optional().nullable(),
  maxAreaSqFt: z.number().positive().optional().nullable(),
  minBedrooms: z.number().int().min(0).max(20).optional().nullable(),
  requirementsSummary: z.string().trim().min(15, 'Summarize buyer/tenant preferences').max(3000),
  urgencyLevel: z.enum(['IMMEDIATE', 'STANDARD', 'FLEXIBLE']).default('STANDARD'),
  genuinityValidated: z.literal(true, {
    errorMap: () => ({ message: 'Buyer genuinity validation must be completed' }),
  }),
  genuinityChecklist: z.array(genuinityCheckItemSchema).min(1).max(15),
  genuinityNotes: z.string().trim().min(5).max(1500),
  commissionMandateAccepted: z.literal(true, {
    errorMap: () => ({ message: 'Buyer-side commission mandate confirmation is required' }),
  }),
  commissionMandateTermsText: z.string().trim().min(10).max(2000),
  commissionMandateDocKey: z.string().trim().max(400).optional().nullable(),
  disclaimerAccepted: z.literal(true, {
    errorMap: () => ({ message: 'Platform disclaimers acknowledgment is required' }),
  }),
});

export const reviewB2BIntakeSchema = z.object({
  status: z.enum(['VERIFIED', 'REJECTED']),
  verificationNotes: z.string().trim().min(2).max(2000),
});

// Stage 4: Matching Engine (10%-20% Admin Configurable Tolerance & Advisory Split Guidance)
export const updateMatchingConfigSchema = z
  .object({
    priceTolerancePct: z
      .number()
      .min(10, 'Price tolerance cannot be below 10%')
      .max(20, 'Price tolerance cannot exceed 20%'),
    areaTolerancePct: z.number().min(5).max(30).default(20),
    minCompatibilityScore: z.number().int().min(20).max(95).default(50),
    suggestedPropertyAgentPct: z.number().min(0).max(100).nullable().optional(),
    suggestedRequirementAgentPct: z.number().min(0).max(100).nullable().optional(),
    suggestedPlatformFeePct: z.number().min(0).max(100).nullable().optional(),
    splitGuidanceNotes: z.string().trim().max(1000).nullable().optional(),
  })
  .refine(
    (d) => {
      const hasAny =
        d.suggestedPropertyAgentPct != null ||
        d.suggestedRequirementAgentPct != null ||
        d.suggestedPlatformFeePct != null;
      if (!hasAny) return true;
      const sum =
        (d.suggestedPropertyAgentPct ?? 0) +
        (d.suggestedRequirementAgentPct ?? 0) +
        (d.suggestedPlatformFeePct ?? 0);
      return Math.abs(sum - 100) < 0.01;
    },
    { message: 'Optional advisory suggested percentages must total 100% when configured.' },
  );

export const respondMatchSchema = z.object({
  action: z.enum(['REQUEST_COLLABORATION', 'ACCEPT', 'REJECT']),
  rejectionReason: z.string().trim().max(1000).optional(),
});

// Stage 5: Deal Collaboration Room & Explicit Agent-Negotiated Commission Split
export const postDealMessageSchema = z.object({
  content: z.string().trim().min(1, 'Message cannot be empty').max(4000),
});

export const postDealActivitySchema = z.object({
  entryType: z.enum(['NEGOTIATION', 'CLIENT_COORDINATION', 'TERMS_PROPOSAL', 'GENERAL_NOTE']),
  title: z.string().trim().min(2).max(200),
  details: z.string().trim().min(2).max(3000),
  proposedPrice: z.number().positive().optional(),
  proposedTermsSummary: z.string().trim().max(2000).optional(),
});

export const lockAgreedTermsSchema = z.object({
  agreedPrice: z.number().positive('Agreed price must be positive'),
  agreedTermsSummary: z.string().trim().min(10, 'Summarize key buyer/seller agreed terms').max(4000),
});

export const proposeCommissionSplitSchema = z
  .object({
    propertyAgentSharePct: z.number().min(0).max(100),
    requirementAgentSharePct: z.number().min(0).max(100),
    platformFeePct: z.number().min(0).max(100).default(0),
    totalExpectedCommission: z.number().positive().optional().nullable(),
    splitNotes: z.string().trim().max(2000).optional().nullable(),
  })
  .refine(
    (d) => Math.abs(d.propertyAgentSharePct + d.requirementAgentSharePct + d.platformFeePct - 100) < 0.01,
    { message: 'Agreed commission split percentages (Property Agent + Requirement Agent + Platform Share) must equal 100%.' },
  );

export const respondCommissionSplitSchema = z
  .object({
    action: z.enum(['AGREE', 'COUNTER']),
    propertyAgentSharePct: z.number().min(0).max(100).optional(),
    requirementAgentSharePct: z.number().min(0).max(100).optional(),
    platformFeePct: z.number().min(0).max(100).optional(),
    totalExpectedCommission: z.number().positive().optional().nullable(),
    splitNotes: z.string().trim().max(2000).optional().nullable(),
  })
  .refine(
    (d) => {
      if (d.action !== 'COUNTER') return true;
      const p = d.propertyAgentSharePct ?? -1;
      const r = d.requirementAgentSharePct ?? -1;
      const fee = d.platformFeePct ?? 0;
      return p >= 0 && r >= 0 && Math.abs(p + r + fee - 100) < 0.01;
    },
    { message: 'Counter-proposal percentages must sum to 100%.' },
  );

// Stage 6: Advance Payments, Registration, Verified Settlement, Failures & Inter-Agent Complaints
export const presignDealProofSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  proofCategory: z
    .enum([
      'ADVANCE_PAYMENT',
      'REGISTRATION_PROOF',
      'SELLER_COMMISSION_PROOF',
      'BUYER_COMMISSION_PROOF',
      'COMPLAINT_EVIDENCE',
    ])
    .default('ADVANCE_PAYMENT'),
});

export const submitAdvancePaymentSchema = z.object({
  amount: z.number().positive('Advance payment amount must be positive'),
  currency: z.string().trim().length(3).default('INR'),
  paymentMode: z.enum(['NEFT', 'RTGS', 'IMPS', 'ESCROW', 'DD', 'CHEQUE', 'UPI']),
  transactionReference: z.string().trim().min(3, 'Enter transaction / UTR / instrument reference').max(120),
  paymentDate: z.coerce.date(),
  proofObjectKey: z.string().trim().min(5).max(400),
  proofFileName: z.string().trim().min(1).max(200),
  proposedRegistrationDate: z.coerce.date().optional().nullable(),
});

export const reviewDealPaymentSchema = z.object({
  status: z.enum(['VERIFIED', 'REJECTED']),
  verificationNotes: z.string().trim().min(2).max(1500),
});

export const scheduleRegistrationSchema = z.object({
  proposedDate: z.coerce.date(),
  registrarOffice: z.string().trim().min(2).max(200).optional(),
});

export const delayRegistrationSchema = z.object({
  reason: z.string().trim().min(5, 'Record clear delay reason').max(1500),
  newProposedDate: z.coerce.date().optional(),
});

export const completeRegistrationSchema = z.object({
  actualRegistrationDate: z.coerce.date(),
  registrarOffice: z.string().trim().max(200).optional(),
  completionProofObjectKey: z.string().trim().min(5).max(400),
  completionProofFileName: z.string().trim().min(1).max(200),
  propertyAgentPresent: z.boolean(),
  requirementAgentPresent: z.boolean(),
});

export const uploadCommissionBankProofSchema = z.object({
  party: z.enum(['SELLER_SIDE', 'BUYER_SIDE']),
  commissionAmount: z.number().nonnegative(),
  bankTransferRef: z.string().trim().min(3).max(120),
  proofObjectKey: z.string().trim().min(5).max(400),
});

export const verifyCommissionSettlementSchema = z.object({
  verifySellerPayment: z.boolean(),
  verifyBuyerPayment: z.boolean(),
  finalizeSettlement: z.boolean(),
  settlementNotes: z.string().trim().min(2).max(2000),
});

export const failDealSchema = z.object({
  failureCategory: z.enum([
    'PRICE_DISAGREEMENT',
    'BUYER_BACKED_OUT',
    'SELLER_BACKED_OUT',
    'DOCUMENTATION_ISSUE',
    'FINANCING_FAILED',
    'AGENT_UNRESPONSIVE',
    'COMPLIANCE_HOLD',
    'OTHER',
  ]),
  reasonDetails: z.string().trim().min(10, 'Provide detailed failure reason for audit & rematching').max(2000),
  reopenProperty: z.boolean().default(true),
  reopenRequirement: z.boolean().default(true),
  replacementRequestedFor: z.enum(['NONE', 'PROPERTY_AGENT', 'REQUIREMENT_AGENT']).default('NONE'),
  replacementReason: z.string().trim().min(5).max(1500).optional(),
});

export const assignReplacementAgentSchema = z.object({
  side: z.enum(['PROPERTY_AGENT', 'REQUIREMENT_AGENT']),
  newAgentUserId: z.string().uuid(),
  reason: z.string().trim().min(5).max(1500),
});

export const createAgentComplaintSchema = z.object({
  respondentUserId: z.string().uuid().optional().nullable(),
  dealId: z.string().uuid().optional().nullable(),
  matchId: z.string().uuid().optional().nullable(),
  category: z.enum([
    'UNPROFESSIONAL_CONDUCT',
    'CIRCUMVENTION_ATTEMPT',
    'FALSE_INFORMATION',
    'PAYMENT_DISPUTE',
    'DELAY_NEGLIGENCE',
    'OTHER',
  ]),
  subject: z.string().trim().min(5).max(200),
  description: z.string().trim().min(15).max(3000),
  evidenceKeys: z.array(z.string().trim().min(3).max(400)).max(10).default([]),
});

export const resolveAgentComplaintSchema = z.object({
  status: z.enum(['UNDER_REVIEW', 'RESOLVED', 'DISMISSED']),
  resolutionNotes: z.string().trim().min(5).max(2000),
  rankingImpactApplied: z.number().min(-25).max(10).optional().nullable(),
});

